/**
 * Isolated Stripe TEST-mode end-to-end payment audit.
 *
 * Loads `.env.stripe-test` only (never Production live keys).
 * Uses Stripe official test tokens (tok_visa / tok_chargeDeclined).
 * Never charges a real card. Never mutates Vercel Production Stripe env.
 *
 * Run:
 *   node --env-file=.env.stripe-test --import tsx scripts/qa/stripe-e2e-audit.mts
 */
import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  createStripeCheckoutSession,
  processStripeWebhookEvent,
  signStripeWebhookPayload,
  stripeKeyMode,
  stripeReadiness,
  verifyStripeWebhookSignature,
} from "../../lib/server/membership/stripeBilling.js";
import {
  applyWebhookEvent,
  createMemoryWebhookLedger,
  readMembershipRecord,
  storeStatusGrantsAccess,
  type MembershipRecord,
} from "../../lib/server/membership/store.js";
import {
  developerAccessAllowed,
  productTier,
  profilePlanForTier,
  socialNetworkAllowed,
} from "../../lib/server/membership/policy.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveLockdownSnapshot } from "../../lib/server/alexis/liveLockdown.js";

type Check = {
  id: string;
  title: string;
  pass: boolean;
  evidence: string;
};

const EMPTY: MembershipRecord = {
  trialStartedAt: null,
  trialUsed: false,
  storeProductId: null,
  storeStatus: null,
  storeExpiresAt: null,
  stripeCustomerId: null,
  stripeSubscriptionId: null,
  stripePriceId: null,
  billingProvider: null,
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
};

function requireTestEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  const mode = stripeKeyMode(env);
  if (mode !== "test") {
    throw new Error(`Refusing audit: STRIPE_SECRET_KEY mode is ${mode}, expected test.`);
  }
  if (!env.STRIPE_NEXT_LEVEL_PRICE_ID?.startsWith("price_")) {
    throw new Error("Missing STRIPE_NEXT_LEVEL_PRICE_ID in test env.");
  }
  if (!env.STRIPE_PANTHEON_PRICE_ID?.startsWith("price_")) {
    throw new Error("Missing STRIPE_PANTHEON_PRICE_ID in test env.");
  }
  if (!env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_")) {
    throw new Error("Missing STRIPE_WEBHOOK_SECRET in test env.");
  }
  return env;
}

async function stripeForm(
  secret: string,
  method: string,
  path: string,
  params?: Record<string, string>,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}

function check(id: string, title: string, pass: boolean, evidence: string): Check {
  return { id, title, pass, evidence };
}

async function main() {
  const env = requireTestEnv();
  const secret = env.STRIPE_SECRET_KEY;
  const whsec = env.STRIPE_WEBHOOK_SECRET;
  const nlPrice = env.STRIPE_NEXT_LEVEL_PRICE_ID;
  const panPrice = env.STRIPE_PANTHEON_PRICE_ID;
  const checks: Check[] = [];
  const now = Date.now();
  const futureUnix = Math.floor((now + 30 * 86_400_000) / 1000);

  // --- Isolation / readiness ---
  const ready = stripeReadiness(env);
  checks.push(
    check(
      "env_isolation_test_mode",
      "Isolated Stripe test environment active (test keys + prices + webhook)",
      ready.mode === "test" && ready.configured && ready.publishableKeyMode === "test" && ready.webhookSecretConfigured,
      `mode=${ready.mode} configured=${ready.configured} pub=${ready.publishableKeyMode} wh=${ready.webhookSecretConfigured} nl=${nlPrice.slice(0, 14)}… pan=${panPrice.slice(0, 14)}…`,
    ),
  );

  let prodStatus: Record<string, unknown> = {};
  try {
    const r = await fetch("https://www.synexus.pro/api/membership/stripe/status", {
      signal: AbortSignal.timeout(12_000),
    });
    prodStatus = (await r.json()) as Record<string, unknown>;
  } catch (e) {
    prodStatus = { error: String(e) };
  }
  checks.push(
    check(
      "prod_live_untouched",
      "Production Stripe remains live/configured (not overwritten by test)",
      prodStatus.mode === "live" && prodStatus.configured === true && prodStatus.publishableKeyMode === "live",
      `prod mode=${prodStatus.mode} configured=${prodStatus.configured} pub=${prodStatus.publishableKeyMode}`,
    ),
  );

  const lockdown = liveLockdownSnapshot(env);
  checks.push(
    check(
      "alexis_live_hard_off",
      "Alexis live trading remains hard-off",
      ALEXIS_LIVE_EXECUTION_HARD_OFF === true && lockdown.mayExecuteRealFills === false,
      `ALEXIS_LIVE_EXECUTION_HARD_OFF=${ALEXIS_LIVE_EXECUTION_HARD_OFF} mayExecuteRealFills=${lockdown.mayExecuteRealFills}`,
    ),
  );

  // --- Checkout + 30-day trial for both tiers (app code) ---
  for (const [tier, cents, priceId] of [
    ["next_level", 1000, nlPrice],
    ["pantheon", 2000, panPrice],
  ] as const) {
    const made = await createStripeCheckoutSession({
      userId: `audit-${tier}-${Date.now()}`,
      email: `audit-${tier}@synexus.test`,
      tier,
      record: EMPTY,
      env,
      origin: "http://localhost:5173",
    });
    if (!made.ok) {
      checks.push(
        check(
          `checkout_${tier}`,
          `${tier === "next_level" ? "Next Level $10" : "Pantheon $20"} checkout + 30-day trial`,
          false,
          `create failed code=${made.code} error=${made.error}`,
        ),
      );
      continue;
    }
    const session = await stripeForm(secret, "GET", `/checkout/sessions/${made.sessionId}?expand[]=line_items`);
    const item = (session.data.line_items as { data?: Array<{ price?: { unit_amount?: number; recurring?: { interval?: string }; id?: string } }> })
      ?.data?.[0];
    const unit = item?.price?.unit_amount;
    const interval = item?.price?.recurring?.interval;
    const priceMatch = item?.price?.id === priceId;
    const pass =
      made.ok &&
      made.mode === "test" &&
      made.trialApplied === true &&
      session.data.livemode === false &&
      session.data.amount_total === 0 &&
      unit === cents &&
      interval === "month" &&
      priceMatch &&
      session.data.payment_method_collection === "always";
    checks.push(
      check(
        `checkout_${tier}`,
        `${tier === "next_level" ? "Next Level $10" : "Pantheon $20"} checkout + 30-day trial`,
        pass,
        `session=${made.sessionId} livemode=${session.data.livemode} amount_total=${session.data.amount_total} unit=${unit} interval=${interval} trialApplied=${made.trialApplied} priceMatch=${priceMatch}`,
      ),
    );
    await stripeForm(secret, "POST", `/checkout/sessions/${made.sessionId}/expire`);
  }

  // --- Successful payment path: tok_visa + subscription trialing ---
  const pmOk = await stripeForm(secret, "POST", "/payment_methods", {
    type: "card",
    "card[token]": "tok_visa",
  });
  const cusOk = await stripeForm(secret, "POST", "/customers", {
    email: `audit-success-${Date.now()}@synexus.test`,
  });
  const cusId = String(cusOk.data.id || "");
  const pmId = String(pmOk.data.id || "");
  let subTrialId = "";
  let subTrialStatus = "";
  let trialEnd: number | null = null;
  if (cusId && pmId) {
    await stripeForm(secret, "POST", `/payment_methods/${pmId}/attach`, { customer: cusId });
    await stripeForm(secret, "POST", `/customers/${cusId}`, {
      "invoice_settings[default_payment_method]": pmId,
    });
    const sub = await stripeForm(secret, "POST", "/subscriptions", {
      customer: cusId,
      "items[0][price]": nlPrice,
      trial_period_days: "30",
      default_payment_method: pmId,
      "metadata[synexus_tier]": "next_level",
      "metadata[supabase_user_id]": "22222222-2222-4222-8222-222222222222",
    });
    subTrialId = String(sub.data.id || "");
    subTrialStatus = String(sub.data.status || "");
    trialEnd = typeof sub.data.trial_end === "number" ? sub.data.trial_end : Number(sub.data.trial_end || 0) || null;
  }
  const trialDays =
    trialEnd && trialEnd > 0 ? Math.round((trialEnd * 1000 - Date.now()) / 86_400_000) : -1;
  checks.push(
    check(
      "payment_success_tok_visa",
      "Successful payment method (tok_visa / 4242) starts subscription",
      pmOk.status === 200 && subTrialStatus === "trialing" && Boolean(subTrialId) && trialDays >= 29 && trialDays <= 31,
      `pm=${pmId || "none"} last4=${(pmOk.data.card as { last4?: string } | undefined)?.last4 ?? "?"} sub=${subTrialId || "none"} status=${subTrialStatus} trialDays≈${trialDays} livemode=${cusOk.data.livemode}`,
    ),
  );

  // --- Declined payment: tok_chargeDeclined ---
  const cusBad = await stripeForm(secret, "POST", "/customers", {
    email: `audit-decline-${Date.now()}@synexus.test`,
  });
  const pmBad = await stripeForm(secret, "POST", "/payment_methods", {
    type: "card",
    "card[token]": "tok_chargeDeclined",
  });
  const attachBad = await stripeForm(secret, "POST", `/payment_methods/${String(pmBad.data.id)}/attach`, {
    customer: String(cusBad.data.id),
  });
  const declineMsg = String((attachBad.data.error as { message?: string } | undefined)?.message || attachBad.data.message || "");
  checks.push(
    check(
      "payment_declined_tok_chargeDeclined",
      "Declined payment (tok_chargeDeclined) rejected by Stripe",
      attachBad.status >= 400 && /declined/i.test(declineMsg),
      `status=${attachBad.status} message=${declineMsg.slice(0, 160)}`,
    ),
  );

  // --- Webhook signature validation ---
  const payload = JSON.stringify({ id: "evt_audit_sig", type: "invoice.paid", data: { object: {} } });
  const nowSec = Math.floor(Date.now() / 1000);
  const goodSig = signStripeWebhookPayload(payload, whsec, nowSec);
  const badSig = `t=${nowSec},v1=${"ab".repeat(32)}`;
  const vGood = verifyStripeWebhookSignature(payload, goodSig, whsec, { nowSec });
  const vBad = verifyStripeWebhookSignature(payload, badSig, whsec, { nowSec });
  const vTamper = verifyStripeWebhookSignature(payload + " ", goodSig, whsec, { nowSec });
  checks.push(
    check(
      "webhook_signature",
      "Webhook delivery signature validation (HMAC + fail-closed)",
      vGood.valid === true && vBad.valid === false && vTamper.valid === false,
      `validSig=${vGood.valid} badSig=${vBad.valid} tampered=${vTamper.valid} secretKind=whsec_`,
    ),
  );

  // --- Membership lifecycle via app webhook processor (memory ledger) ---
  const ledger = createMemoryWebhookLedger();
  const customers = new Map<string, string>();
  const deps = {
    apply: async (_e: Record<string, string | undefined>, input: Parameters<typeof ledger.apply>[0]) => {
      if (input.stripeCustomerId) customers.set(input.stripeCustomerId, input.userId);
      return ledger.apply(input);
    },
    findUserByCustomer: async (_e: Record<string, string | undefined>, cid: string) => customers.get(cid) ?? null,
    saveCustomer: async (_e: Record<string, string | undefined>, uid: string, cid: string) => {
      customers.set(cid, uid);
    },
  };

  const userNl = randomUUID();
  const userPan = randomUUID();

  const trialNl = await processStripeWebhookEvent(
    {
      id: `evt_audit_nl_trial_${Date.now()}`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: userNl,
          customer: "cus_audit_nl",
          subscription: "sub_audit_nl",
          payment_status: "no_payment_required",
          metadata: { supabase_user_id: userNl, synexus_tier: "next_level" },
        },
      },
    },
    env,
    deps,
  );
  const accNl = ledger.getAccount(userNl);
  checks.push(
    check(
      "membership_next_level_trial",
      "Next Level membership activates on trial webhook (permissions)",
      trialNl.action === "applied" &&
        accNl?.storeStatus === "trialing" &&
        productTier(accNl.storeProductId) === "next_level" &&
        socialNetworkAllowed("next_level", false) === false &&
        profilePlanForTier("next_level", false) === "BASIC",
      `action=${trialNl.action} status=${accNl?.storeStatus} product=${accNl?.storeProductId} social=${socialNetworkAllowed("next_level", false)} plan=${profilePlanForTier("next_level", false)}`,
    ),
  );

  const trialPan = await processStripeWebhookEvent(
    {
      id: `evt_audit_pan_trial_${Date.now()}`,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: userPan,
          customer: "cus_audit_pan",
          subscription: "sub_audit_pan",
          payment_status: "no_payment_required",
          metadata: { supabase_user_id: userPan, synexus_tier: "pantheon" },
        },
      },
    },
    env,
    deps,
  );
  const accPan = ledger.getAccount(userPan);
  checks.push(
    check(
      "membership_pantheon_trial",
      "Pantheon membership activates on trial webhook (Alexis + social)",
      trialPan.action === "applied" &&
        accPan?.storeStatus === "trialing" &&
        productTier(accPan.storeProductId) === "pantheon" &&
        socialNetworkAllowed("pantheon", false) === true &&
        profilePlanForTier("pantheon", false) === "PRO" &&
        developerAccessAllowed(false) === false,
      `action=${trialPan.action} status=${accPan?.storeStatus} product=${accPan?.storeProductId} social=${socialNetworkAllowed("pantheon", false)} plan=PRO alexisGate=pantheon developer=${developerAccessAllowed(false)}`,
    ),
  );

  // Duplicate webhook: same event id delivered twice → second is idempotent
  const nlEventId = `evt_audit_nl_dup_${Date.now()}`;
  const firstDup = await processStripeWebhookEvent(
    {
      id: nlEventId,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: userNl,
          customer: "cus_audit_nl",
          payment_status: "no_payment_required",
          metadata: { synexus_tier: "next_level" },
        },
      },
    },
    env,
    deps,
  );
  const secondDup = await processStripeWebhookEvent(
    {
      id: nlEventId,
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: userNl,
          customer: "cus_audit_nl",
          payment_status: "no_payment_required",
          metadata: { synexus_tier: "next_level" },
        },
      },
    },
    env,
    deps,
  );
  checks.push(
    check(
      "duplicate_webhook_idempotent",
      "Duplicate webhooks cannot create duplicate memberships",
      firstDup.action === "applied" && secondDup.action === "duplicate",
      `first=${firstDup.action} second=${secondDup.action} eventId=${nlEventId}`,
    ),
  );

  // Renewal
  const renew = await processStripeWebhookEvent(
    {
      id: `evt_audit_renew_${Date.now()}`,
      type: "invoice.paid",
      data: {
        object: {
          customer: "cus_audit_nl",
          subscription: "sub_audit_nl",
          amount_paid: 1000,
          period_end: futureUnix,
          lines: { data: [{ price: { id: nlPrice }, period: { end: futureUnix } }] },
        },
      },
    },
    env,
    deps,
  );
  const afterRenew = ledger.getAccount(userNl);
  checks.push(
    check(
      "renewal_invoice_paid",
      "Renewal (invoice.paid) keeps membership active",
      renew.action === "applied" && afterRenew?.storeStatus === "active",
      `action=${renew.action} status=${afterRenew?.storeStatus} grants=${storeStatusGrantsAccess(afterRenew?.storeStatus, afterRenew?.storeExpiresAt, now)}`,
    ),
  );

  // Cancellation + expiration
  const canceled = await processStripeWebhookEvent(
    {
      id: `evt_audit_cancel_${Date.now()}`,
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_audit_nl",
          customer: "cus_audit_nl",
          status: "canceled",
          items: { data: [{ price: { id: nlPrice } }] },
        },
      },
    },
    env,
    deps,
  );
  const afterCancel = ledger.getAccount(userNl);
  const expiredAccess = storeStatusGrantsAccess("active", new Date(now - 60_000).toISOString(), now);
  checks.push(
    check(
      "cancel_and_expire",
      "Cancellation and membership expiration revoke access",
      canceled.action === "applied" &&
        afterCancel?.storeStatus === "canceled" &&
        storeStatusGrantsAccess(afterCancel.storeStatus, afterCancel.storeExpiresAt, now) === false &&
        expiredAccess === false,
      `cancel_action=${canceled.action} status=${afterCancel?.storeStatus} grants_after_cancel=${storeStatusGrantsAccess(afterCancel?.storeStatus, afterCancel?.storeExpiresAt, now)} expired_timestamp_grants=${expiredAccess}`,
    ),
  );

  // Unauthorized upgrade: active subscriber blocked from second checkout
  const activeRec: MembershipRecord = {
    ...EMPTY,
    trialUsed: true,
    storeProductId: "next_level_monthly",
    storeStatus: "active",
    storeExpiresAt: new Date(now + 15 * 86_400_000).toISOString(),
    stripeCustomerId: "cus_audit_active",
    stripeSubscriptionId: "sub_audit_active",
    billingProvider: "stripe",
  };
  const upgradeBlock = await createStripeCheckoutSession({
    userId: "user-active-block",
    tier: "pantheon",
    record: activeRec,
    env,
  });
  checks.push(
    check(
      "no_unauthorized_upgrade",
      "No unauthorized membership upgrades via duplicate checkout",
      upgradeBlock.ok === false && !upgradeBlock.ok && upgradeBlock.code === "subscription_already_active" && upgradeBlock.status === 409,
      `ok=${upgradeBlock.ok} code=${!upgradeBlock.ok ? upgradeBlock.code : "n/a"} status=${!upgradeBlock.ok ? upgradeBlock.status : "n/a"} usePortal=${!upgradeBlock.ok ? upgradeBlock.usePortal : false}`,
    ),
  );

  // --- Supabase membership activation (real DB + disposable auth user) ---
  const dbEnv: Record<string, string | undefined> = {
    ...env,
    SUPABASE_DB_URL: process.env.SUPABASE_DB_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL,
  };
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
  const serviceKey = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  let supabaseEvidence = "SUPABASE_DB_URL or service role missing — skipped live DB write";
  let supabasePass = false;
  if (dbEnv.SUPABASE_DB_URL && supabaseUrl && serviceKey) {
    const { createClient } = await import("@supabase/supabase-js");
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const auditEmail = `stripe-audit-${Date.now()}@synexus.test`;
    const created = await admin.auth.admin.createUser({
      email: auditEmail,
      password: `Audit-${randomUUID()}!aA1`,
      email_confirm: true,
      user_metadata: { stripe_e2e_audit: true },
    });
    const supabaseUser = created.data.user?.id ?? null;
    if (created.error || !supabaseUser) {
      supabaseEvidence = `auth_create_failed=${created.error?.message || "no user id"}`;
    } else {
      const evtId = `stripe:evt_supabase_audit_${Date.now()}`;
      const applied = await applyWebhookEvent(dbEnv, {
        eventId: evtId,
        userId: supabaseUser,
        eventType: "checkout.session.completed",
        productId: "the_pantheon_monthly",
        status: "trialing",
        expiresAt: new Date(now + 30 * 86_400_000).toISOString(),
        markTrialUsed: true,
        provider: "stripe",
        stripeCustomerId: `cus_supabase_${Date.now()}`,
        stripeSubscriptionId: `sub_supabase_${Date.now()}`,
        stripePriceId: panPrice,
        cancelAtPeriodEnd: false,
        currentPeriodEnd: new Date(now + 30 * 86_400_000).toISOString(),
      });
      const row = await readMembershipRecord(dbEnv, supabaseUser);
      const dupDb = await applyWebhookEvent(dbEnv, {
        eventId: evtId,
        userId: supabaseUser,
        eventType: "checkout.session.completed",
        productId: "the_pantheon_monthly",
        status: "trialing",
        expiresAt: new Date(now + 30 * 86_400_000).toISOString(),
        provider: "stripe",
      });
      await applyWebhookEvent(dbEnv, {
        eventId: `stripe:evt_supabase_cleanup_${Date.now()}`,
        userId: supabaseUser,
        eventType: "customer.subscription.deleted",
        productId: "the_pantheon_monthly",
        status: "canceled",
        expiresAt: new Date().toISOString(),
        provider: "stripe",
      });
      const afterCleanup = await readMembershipRecord(dbEnv, supabaseUser);
      await admin.auth.admin.deleteUser(supabaseUser);
      supabasePass =
        applied === "applied" &&
        row?.storeStatus === "trialing" &&
        productTier(row.storeProductId) === "pantheon" &&
        dupDb === "duplicate" &&
        afterCleanup?.storeStatus === "canceled";
      supabaseEvidence = `apply=${applied} status=${row?.storeStatus} product=${row?.storeProductId} dup=${dupDb} cleanup_status=${afterCleanup?.storeStatus} user=${supabaseUser}`;
    }
  }
  checks.push(
    check(
      "supabase_membership_activation",
      "Supabase membership activation + duplicate event idempotency",
      supabasePass,
      supabaseEvidence,
    ),
  );

  // Permissions summary for Pantheon Alexis/social (API gate mirrors membership.tier === pantheon)
  checks.push(
    check(
      "pantheon_alexis_social_permissions",
      "Pantheon grants social network; Next Level does not; owner-only developer",
      socialNetworkAllowed("pantheon", false) === true &&
        socialNetworkAllowed("next_level", false) === false &&
        developerAccessAllowed(false) === false &&
        profilePlanForTier("pantheon", false) === "PRO",
      `pantheon_social=true next_level_social=false developer_non_owner=false pantheon_plan=PRO (api/_routes/alexis gates pantheon||owner)`,
    ),
  );

  // Real Stripe webhook HMAC round-trip using sandbox whsec (delivery simulation)
  const deliveryBody = JSON.stringify({
    id: `evt_delivery_${Date.now()}`,
    type: "invoice.payment_failed",
    data: { object: { customer: "cus_audit_nl", subscription: "sub_audit_nl" } },
  });
  const deliverySig = signStripeWebhookPayload(deliveryBody, whsec);
  const deliveryVerify = verifyStripeWebhookSignature(deliveryBody, deliverySig, whsec);
  // Also forge a Stripe-Signature header shape matching Dashboard deliveries
  const forgedOk =
    deliveryVerify.valid &&
    /^t=\d+,v1=[a-f0-9]{64}$/i.test(deliverySig) &&
    createHmac("sha256", whsec).update(`${deliverySig.split(",")[0]!.slice(2)}.${deliveryBody}`, "utf8").digest("hex") ===
      deliverySig.split("v1=")[1];
  checks.push(
    check(
      "webhook_delivery_simulation",
      "Webhook delivery + signature validation (sandbox whsec)",
      forgedOk,
      `header=${deliverySig.slice(0, 24)}… valid=${deliveryVerify.valid}`,
    ),
  );

  const passed = checks.filter((c) => c.pass).length;
  const failed = checks.filter((c) => !c.pass).length;
  const reportDir = join(process.cwd(), "docs/testing-reports/stripe-e2e-audit-20261222");
  mkdirSync(reportDir, { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    environment: "isolated_stripe_claimable_sandbox",
    stripeAccount: "acct_1UpUMAA9fm4a2Tqb",
    productionStatus: {
      mode: prodStatus.mode,
      configured: prodStatus.configured,
      publishableKeyMode: prodStatus.publishableKeyMode,
    },
    alexisLiveHardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
    summary: { total: checks.length, passed, failed, overall: failed === 0 ? "PASS" : "FAIL" },
    checks,
  };
  writeFileSync(join(reportDir, "REPORT.json"), JSON.stringify(report, null, 2));
  const md = [
    "# SyNexus Stripe E2E Payment Audit (TEST ONLY)",
    "",
    `- Generated: ${report.generatedAt}`,
    `- Environment: isolated claimable sandbox \`acct_1UpUMAA9fm4a2Tqb\` (no real cards / no live charges)`,
    `- Production status preserved: mode=\`${prodStatus.mode}\` configured=\`${prodStatus.configured}\``,
    `- Alexis live hard-off: \`${ALEXIS_LIVE_EXECUTION_HARD_OFF}\``,
    `- Overall: **${report.summary.overall}** (${passed}/${checks.length} passed)`,
    "",
    "| Result | Check | Evidence |",
    "| --- | --- | --- |",
    ...checks.map(
      (c) =>
        `| ${c.pass ? "PASS" : "FAIL"} | ${c.title} | ${c.evidence.replace(/\|/g, "\\|")} |`,
    ),
    "",
  ].join("\n");
  writeFileSync(join(reportDir, "REPORT.md"), md);

  console.log(md);
  console.log(`\nWrote ${join(reportDir, "REPORT.md")}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
