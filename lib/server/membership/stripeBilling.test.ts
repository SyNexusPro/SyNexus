import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createStripeCheckoutSession,
  createStripePortalSession,
  processStripeWebhookEvent,
  signStripeWebhookPayload,
  stripeReadiness,
  verifyStripeWebhookSignature,
} from "./stripeBilling.js";
import { createMemoryWebhookLedger, storeStatusGrantsAccess, type MembershipRecord } from "./store.js";
import { productTier, socialNetworkAllowed, developerAccessAllowed } from "./policy.js";
import {
  handleStripeCheckout,
  handleStripePortal,
  handleStripeStatus,
  handleStripeWebhook,
} from "../../../api/_routes/membership/stripe.js";

const MOCK_SK_TEST = ["sk", "test", "synexus_unit_placeholder"].join("_");
const MOCK_SK_LIVE = ["sk", "live", "synexus_unit_placeholder"].join("_");
const MOCK_PK_TEST = ["pk", "test", "synexus_unit_placeholder"].join("_");
const MOCK_WHSEC = ["whsec", "synexus_unit_placeholder"].join("_");

const TEST_ENV = {
  STRIPE_SECRET_KEY: MOCK_SK_TEST,
  VITE_STRIPE_PUBLISHABLE_KEY: MOCK_PK_TEST,
  STRIPE_NEXT_LEVEL_PRICE_ID: "price_test_next_level_10",
  STRIPE_PANTHEON_PRICE_ID: "price_test_pantheon_20",
  STRIPE_WEBHOOK_SECRET: MOCK_WHSEC,
  VITE_APP_ORIGIN: "https://www.synexus.pro",
};

function mockRes() {
  const state = { statusCode: 0, headers: {} as Record<string, string>, body: "" };
  const res = {
    get statusCode() {
      return state.statusCode;
    },
    set statusCode(v: number) {
      state.statusCode = v;
    },
    setHeader(k: string, v: string) {
      state.headers[k.toLowerCase()] = v;
    },
    end(chunk?: string) {
      state.body = chunk ?? "";
    },
  } as unknown as ServerResponse;
  return { res, state };
}

function mockReq(method: string, url: string, body = "", headers: Record<string, string> = {}): IncomingMessage {
  const stream = Readable.from(body ? [Buffer.from(body, "utf8")] : []);
  return Object.assign(stream, { method, url, headers }) as unknown as IncomingMessage;
}

const EMPTY_RECORD: MembershipRecord = {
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

test("claimable sandbox rkcs_test_ secrets are treated as Stripe test mode", () => {
  const readiness = stripeReadiness({
    ...TEST_ENV,
    STRIPE_SECRET_KEY: ["rkcs", "test", "synexus_unit_placeholder"].join("_"),
  });
  assert.equal(readiness.mode, "test");
  assert.equal(readiness.configured, true);
});

test("live Stripe keys are hard-locked unless STRIPE_ALLOW_LIVE_PAYMENTS=true", async () => {
  const liveEnv = { ...TEST_ENV, STRIPE_SECRET_KEY: MOCK_SK_LIVE };
  const readiness = stripeReadiness(liveEnv);
  assert.equal(readiness.mode, "live_locked");
  assert.equal(readiness.configured, false);

  const checkout = await createStripeCheckoutSession({
    userId: "user-1",
    tier: "next_level",
    record: EMPTY_RECORD,
    env: liveEnv,
  });
  assert.equal(checkout.ok, false);
  if (!checkout.ok) {
    assert.equal(checkout.code, "live_payments_locked");
    assert.equal(checkout.status, 503);
  }
});

test("Next Level ($10) and Pantheon ($20) both attach 30-day free trials for eligible users", async () => {
  const captured: Array<{ body: string; idem: string | null }> = [];
  const fakeFetch: typeof fetch = (async (_url, init) => {
    const hdrs = init?.headers as Record<string, string>;
    captured.push({ body: String(init?.body || ""), idem: hdrs?.["Idempotency-Key"] ?? null });
    return new Response(
      JSON.stringify({ id: "cs_test_123", url: "https://checkout.stripe.com/c/pay/cs_test_123" }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  const nl = await createStripeCheckoutSession({
    userId: "user-nl",
    email: "nl@synexus.pro",
    tier: "next_level",
    record: EMPTY_RECORD,
    env: TEST_ENV,
    fetchImpl: fakeFetch,
  });
  assert.equal(nl.ok, true);
  if (nl.ok) {
    assert.equal(nl.trialApplied, true);
    assert.equal(nl.mode, "test");
  }
  assert.match(captured[0]!.body, /price_test_next_level_10/);
  assert.match(captured[0]!.body, /trial_period_days%5D=30/);
  assert.match(captured[0]!.body, /payment_method_collection=always/);
  assert.ok(captured[0]!.idem?.startsWith("synexus-checkout-user-nl-next_level-"));

  const pan = await createStripeCheckoutSession({
    userId: "user-pan",
    email: "pan@synexus.pro",
    tier: "pantheon",
    record: EMPTY_RECORD,
    env: TEST_ENV,
    fetchImpl: fakeFetch,
  });
  assert.equal(pan.ok, true);
  if (pan.ok) assert.equal(pan.trialApplied, true);
  assert.match(captured[1]!.body, /price_test_pantheon_20/);
  assert.match(captured[1]!.body, /trial_period_days%5D=30/);
});

test("prevents duplicate active subscriptions and prevents duplicate free trial abuse", async () => {
  const future = new Date(Date.now() + 15 * 86_400_000).toISOString();
  const activeRec: MembershipRecord = {
    ...EMPTY_RECORD,
    trialUsed: true,
    storeProductId: "next_level_monthly",
    storeStatus: "active",
    storeExpiresAt: future,
    stripeCustomerId: "cus_test_existing",
    stripeSubscriptionId: "sub_test_existing",
    billingProvider: "stripe",
  };
  const dup = await createStripeCheckoutSession({
    userId: "user-dup",
    tier: "pantheon",
    record: activeRec,
    env: TEST_ENV,
  });
  assert.equal(dup.ok, false);
  if (!dup.ok) {
    assert.equal(dup.status, 409);
    assert.equal(dup.code, "subscription_already_active");
    assert.equal(dup.usePortal, true);
  }

  // Expired prior trial user may re-subscribe, but NEVER gets a second 30-day free trial.
  let postedBody = "";
  const fakeFetch: typeof fetch = (async (_u, init) => {
    postedBody = String(init?.body || "");
    return new Response(
      JSON.stringify({ id: "cs_test_notrial", url: "https://checkout.stripe.com/c/pay/cs_test_notrial" }),
      { status: 200 },
    );
  }) as typeof fetch;
  const expiredTrialRec: MembershipRecord = {
    ...EMPTY_RECORD,
    trialUsed: true,
    storeProductId: "next_level_monthly",
    storeStatus: "canceled",
    storeExpiresAt: new Date(Date.now() - 86_400_000).toISOString(),
    stripeCustomerId: "cus_test_returning",
  };
  const resub = await createStripeCheckoutSession({
    userId: "user-return",
    tier: "pantheon",
    record: expiredTrialRec,
    env: TEST_ENV,
    fetchImpl: fakeFetch,
  });
  assert.equal(resub.ok, true);
  if (resub.ok) assert.equal(resub.trialApplied, false);
  assert.doesNotMatch(postedBody, /trial_period_days/);
  assert.match(postedBody, /customer=cus_test_returning/);
});

test("Customer Portal opens for existing Stripe customer and rejects missing customer", async () => {
  const missing = await createStripePortalSession({ stripeCustomerId: null, env: TEST_ENV });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 404);

  const fakeFetch: typeof fetch = (async () =>
    new Response(JSON.stringify({ url: "https://billing.stripe.com/p/session/test_123" }), { status: 200 })) as typeof fetch;
  const ok = await createStripePortalSession({
    stripeCustomerId: "cus_test_123",
    origin: "https://www.synexus.pro",
    env: TEST_ENV,
    fetchImpl: fakeFetch,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.match(ok.url, /^https:\/\/billing\.stripe\.com/);
});

test("Stripe webhook HMAC-SHA256 signature verification fails closed on tampering, wrong secret, or replay", () => {
  const payload = JSON.stringify({ id: "evt_1", type: "invoice.paid" });
  const nowSec = 1_797_600_000;
  const validSig = signStripeWebhookPayload(payload, TEST_ENV.STRIPE_WEBHOOK_SECRET, nowSec);

  assert.equal(verifyStripeWebhookSignature(payload, validSig, TEST_ENV.STRIPE_WEBHOOK_SECRET, { nowSec }).valid, true);
  assert.equal(verifyStripeWebhookSignature(payload + " ", validSig, TEST_ENV.STRIPE_WEBHOOK_SECRET, { nowSec }).valid, false);
  assert.equal(verifyStripeWebhookSignature(payload, validSig, "whsec_wrong", { nowSec }).valid, false);
  assert.equal(verifyStripeWebhookSignature(payload, undefined, TEST_ENV.STRIPE_WEBHOOK_SECRET, { nowSec }).valid, false);
  assert.equal(
    verifyStripeWebhookSignature(payload, validSig, TEST_ENV.STRIPE_WEBHOOK_SECRET, { nowSec: nowSec + 400 }).valid,
    false,
  );
});

test("Full subscription lifecycle: trial -> renewal -> upgrade -> downgrade -> failed payment -> cancel -> expired -> idempotency", async () => {
  const ledger = createMemoryWebhookLedger();
  const customers = new Map<string, string>();
  const deps = {
    apply: async (_env: Record<string, string | undefined>, input: Parameters<typeof ledger.apply>[0]) => {
      if (input.stripeCustomerId) customers.set(input.stripeCustomerId, input.userId);
      return ledger.apply(input);
    },
    findUserByCustomer: async (_env: Record<string, string | undefined>, cid: string) => customers.get(cid) ?? null,
    saveCustomer: async (_env: Record<string, string | undefined>, uid: string, cid: string) => {
      customers.set(cid, uid);
    },
  };

  const now = Date.now();
  const futureUnix = Math.floor((now + 30 * 86_400_000) / 1000);
  const userId = "user-lifecycle-1";

  // 1. Unpaid checkout must NOT grant access
  const unpaid = await processStripeWebhookEvent(
    {
      id: "evt_unpaid",
      type: "checkout.session.completed",
      data: { object: { client_reference_id: userId, customer: "cus_lc", payment_status: "unpaid", metadata: { synexus_tier: "next_level" } } },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(unpaid.action, "ignored");
  assert.equal(ledger.getAccount(userId), null);

  // 2. Successful 30-day trial checkout for Next Level
  const trialEv = await processStripeWebhookEvent(
    {
      id: "evt_trial_nl",
      type: "checkout.session.completed",
      data: {
        object: {
          client_reference_id: userId,
          customer: "cus_lc",
          subscription: "sub_lc",
          payment_status: "no_payment_required",
          metadata: { supabase_user_id: userId, synexus_tier: "next_level" },
        },
      },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(trialEv.action, "applied");
  let acc = ledger.getAccount(userId)!;
  assert.equal(acc.storeStatus, "trialing");
  assert.equal(acc.trialUsed, true);
  assert.equal(productTier(acc.storeProductId), "next_level");
  assert.equal(socialNetworkAllowed("next_level", false), false);
  assert.equal(developerAccessAllowed(false), false);

  // 3. Idempotent duplicate delivery returns "duplicate"
  const dupEv = await processStripeWebhookEvent(
    {
      id: "evt_trial_nl",
      type: "checkout.session.completed",
      data: { object: { client_reference_id: userId, customer: "cus_lc", payment_status: "no_payment_required" } },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(dupEv.action, "duplicate");

  // 4. Renewal via invoice.paid (resolved by stripe_customer_id alone!)
  const renew = await processStripeWebhookEvent(
    {
      id: "evt_renew_1",
      type: "invoice.paid",
      data: {
        object: {
          customer: "cus_lc",
          subscription: "sub_lc",
          amount_paid: 1000,
          period_end: futureUnix,
          lines: { data: [{ price: { id: TEST_ENV.STRIPE_NEXT_LEVEL_PRICE_ID }, period: { end: futureUnix } }] },
        },
      },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(renew.action, "applied");
  acc = ledger.getAccount(userId)!;
  assert.equal(acc.storeStatus, "active");
  assert.equal(storeStatusGrantsAccess(acc.storeStatus, acc.storeExpiresAt, now), true);

  // 5. Upgrade Next Level -> Pantheon
  const upgrade = await processStripeWebhookEvent(
    {
      id: "evt_upgrade_pan",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_lc",
          customer: "cus_lc",
          status: "active",
          current_period_end: futureUnix,
          items: { data: [{ price: { id: TEST_ENV.STRIPE_PANTHEON_PRICE_ID } }] },
        },
      },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(upgrade.action, "applied");
  acc = ledger.getAccount(userId)!;
  assert.equal(productTier(acc.storeProductId), "pantheon");
  assert.equal(socialNetworkAllowed("pantheon", false), true);

  // 6. Downgrade Pantheon -> Next Level
  const downgrade = await processStripeWebhookEvent(
    {
      id: "evt_downgrade_nl",
      type: "customer.subscription.updated",
      data: {
        object: {
          id: "sub_lc",
          customer: "cus_lc",
          status: "active",
          current_period_end: futureUnix,
          items: { data: [{ price: { id: TEST_ENV.STRIPE_NEXT_LEVEL_PRICE_ID } }] },
        },
      },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(downgrade.action, "applied");
  acc = ledger.getAccount(userId)!;
  assert.equal(productTier(acc.storeProductId), "next_level");
  assert.equal(socialNetworkAllowed("next_level", false), false);

  // 7. Failed payment -> billing_issue
  const failed = await processStripeWebhookEvent(
    {
      id: "evt_fail_1",
      type: "invoice.payment_failed",
      data: {
        object: {
          customer: "cus_lc",
          subscription: "sub_lc",
          period_end: futureUnix,
          lines: { data: [{ price: { id: TEST_ENV.STRIPE_NEXT_LEVEL_PRICE_ID } }] },
        },
      },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(failed.action, "applied");
  assert.equal(ledger.getAccount(userId)!.storeStatus, "billing_issue");

  // 8. Cancellation -> access revoked immediately
  const canceled = await processStripeWebhookEvent(
    {
      id: "evt_cancel_1",
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_lc",
          customer: "cus_lc",
          status: "canceled",
          items: { data: [{ price: { id: TEST_ENV.STRIPE_NEXT_LEVEL_PRICE_ID } }] },
        },
      },
    },
    TEST_ENV,
    deps,
  );
  assert.equal(canceled.action, "applied");
  acc = ledger.getAccount(userId)!;
  assert.equal(acc.storeStatus, "canceled");
  assert.equal(storeStatusGrantsAccess(acc.storeStatus, acc.storeExpiresAt, now), false);

  // 9. Expired timestamp revokes access even if status were still active
  assert.equal(storeStatusGrantsAccess("active", new Date(now - 60_000).toISOString(), now), false);
});

test("HTTP route security: blocks native iOS checkout (403), unauthenticated checkout/portal (401), bad webhook sig (401)", async () => {
  // Status endpoint returns non-secret readiness
  const st = mockRes();
  await handleStripeStatus(mockReq("GET", "/api/membership/stripe/status"), st.res, TEST_ENV);
  assert.equal(st.state.statusCode, 200);
  assert.doesNotMatch(st.state.body, /sk_test_|whsec_/);

  // Native iOS rejected from Stripe web checkout (Apple Guideline 3.1.1)
  const ios = mockRes();
  await handleStripeCheckout(
    mockReq("POST", "/api/membership/stripe/checkout", JSON.stringify({ tier: "pantheon" }), {
      "x-synexus-platform": "ios",
    }),
    ios.res,
    TEST_ENV,
  );
  assert.equal(ios.state.statusCode, 403);
  assert.match(ios.state.body, /ios_requires_apple_iap/);

  // Unauthenticated checkout rejected 401
  const unauthCo = mockRes();
  await handleStripeCheckout(
    mockReq("POST", "/api/membership/stripe/checkout", JSON.stringify({ tier: "next_level" })),
    unauthCo.res,
    TEST_ENV,
  );
  assert.equal(unauthCo.state.statusCode, 401);

  // Unauthenticated portal rejected 401
  const unauthPo = mockRes();
  await handleStripePortal(mockReq("POST", "/api/membership/stripe/portal", "{}"), unauthPo.res, TEST_ENV);
  assert.equal(unauthPo.state.statusCode, 401);

  // Bad Stripe webhook signature rejected 401
  const badWh = mockRes();
  await handleStripeWebhook(
    mockReq("POST", "/api/membership/stripe/webhook", JSON.stringify({ id: "evt_bad", type: "invoice.paid" }), {
      "stripe-signature": "t=1700000000,v1=" + "0".repeat(64),
    }),
    badWh.res,
    TEST_ENV,
  );
  assert.equal(badWh.state.statusCode, 401);
});
