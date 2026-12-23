/**
 * SyNexus Stripe Billing integration (server-only).
 *
 * Env vars:
 * - STRIPE_SECRET_KEY (server-only; sk_test_* required unless STRIPE_ALLOW_LIVE_PAYMENTS=true)
 * - VITE_STRIPE_PUBLISHABLE_KEY (client-safe pk_*; preferred) or STRIPE_PUBLISHABLE_KEY
 * - STRIPE_NEXT_LEVEL_PRICE_ID ($10/month Next Level recurring price)
 * - STRIPE_PANTHEON_PRICE_ID ($20/month Pantheon recurring price)
 * - STRIPE_WEBHOOK_SECRET (whsec_* for HMAC-SHA256 webhook verification)
 *
 * Safety invariants:
 * - Live payments are fail-closed by default (sk_live_* blocked unless STRIPE_ALLOW_LIVE_PAYMENTS=true).
 * - Never grants paid access from a frontend redirect; only verified webhooks update Supabase.
 * - Native iOS billing stays strictly on Apple StoreKit / IAP (Guideline 3.1.1).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { COMPLIMENTARY_TRIAL_DAYS } from "./policy.js";
import {
  applyWebhookEvent,
  findUserIdByStripeCustomerId,
  saveStripeCustomerId,
  storeStatusGrantsAccess,
  type ApplyWebhookInput,
  type ApplyWebhookResult,
  type MembershipRecord,
} from "./store.js";

export type StripeTier = "next_level" | "pantheon";
export type StripeKeyMode = "test" | "live" | "unconfigured" | "invalid";

type Env = Record<string, string | undefined>;

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const DEFAULT_WEBHOOK_TOLERANCE_SEC = 300;
const STRIPE_TRIAL_DAYS = COMPLIMENTARY_TRIAL_DAYS; // 30 days for both Next Level & Pantheon

function clean(value: string | undefined): string {
  const s = (value || "").trim().replace(/^["']|["']$/g, "");
  return s === "[SENSITIVE]" ? "" : s;
}

export function stripeKeyMode(env: Env = process.env): StripeKeyMode {
  const key = clean(env.STRIPE_SECRET_KEY);
  if (!key) return "unconfigured";
  // sk_test_ / rk_test_ / rkcs_test_ (claimable sandbox) are all Stripe test-mode secrets.
  if (
    key.startsWith("sk_test_") ||
    key.startsWith("rk_test_") ||
    key.startsWith("rkcs_test_")
  ) {
    return "test";
  }
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_") || key.startsWith("rkcs_live_")) return "live";
  return "invalid";
}

/** Live payments stay hard-locked unless explicitly authorized by owner env flag. */
export function stripeLivePaymentsAllowed(env: Env = process.env): boolean {
  return clean(env.STRIPE_ALLOW_LIVE_PAYMENTS).toLowerCase() === "true";
}

export function stripeSecretKeyForRuntime(env: Env = process.env): {
  ok: boolean;
  key: string | null;
  mode: StripeKeyMode;
  reason?: string;
} {
  const mode = stripeKeyMode(env);
  const key = clean(env.STRIPE_SECRET_KEY);
  if (mode === "unconfigured") {
    return { ok: false, key: null, mode, reason: "STRIPE_SECRET_KEY is not configured." };
  }
  if (mode === "invalid") {
    return { ok: false, key: null, mode, reason: "STRIPE_SECRET_KEY format is invalid." };
  }
  if (mode === "live" && !stripeLivePaymentsAllowed(env)) {
    return {
      ok: false,
      key: null,
      mode,
      reason: "Live Stripe keys are blocked until STRIPE_ALLOW_LIVE_PAYMENTS=true is explicitly authorized.",
    };
  }
  return { ok: true, key, mode };
}

export function stripePriceIdForTier(tier: StripeTier, env: Env = process.env): string {
  return tier === "pantheon"
    ? clean(env.STRIPE_PANTHEON_PRICE_ID)
    : clean(env.STRIPE_NEXT_LEVEL_PRICE_ID);
}

export function stripeTierForPriceId(priceId: string | null | undefined, env: Env = process.env): StripeTier | null {
  const id = (priceId || "").trim();
  if (!id) return null;
  const pantheon = clean(env.STRIPE_PANTHEON_PRICE_ID);
  const nextLevel = clean(env.STRIPE_NEXT_LEVEL_PRICE_ID);
  if (pantheon && id === pantheon) return "pantheon";
  if (nextLevel && id === nextLevel) return "next_level";
  return null;
}

export function canonicalProductForStripeTier(tier: StripeTier): "next_level_monthly" | "the_pantheon_monthly" {
  return tier === "pantheon" ? "the_pantheon_monthly" : "next_level_monthly";
}

export function stripeReadiness(env: Env = process.env): {
  configured: boolean;
  mode: "test" | "live" | "live_locked" | "unconfigured" | "invalid";
  publishableKeyConfigured: boolean;
  publishableKeyMode: "test" | "live" | "unconfigured" | "invalid";
  nextLevelPriceConfigured: boolean;
  pantheonPriceConfigured: boolean;
  webhookSecretConfigured: boolean;
  missingCredentials: string[];
} {
  const sec = stripeSecretKeyForRuntime(env);
  // Prefer the Vite public name; accept STRIPE_PUBLISHABLE_KEY when that is what was provisioned.
  const pub = clean(env.VITE_STRIPE_PUBLISHABLE_KEY) || clean(env.STRIPE_PUBLISHABLE_KEY);
  const publishableKeyMode: "test" | "live" | "unconfigured" | "invalid" = !pub
    ? "unconfigured"
    : pub.startsWith("pk_test_")
      ? "test"
      : pub.startsWith("pk_live_")
        ? "live"
        : "invalid";
  const nextLevelPriceConfigured = clean(env.STRIPE_NEXT_LEVEL_PRICE_ID).startsWith("price_");
  const pantheonPriceConfigured = clean(env.STRIPE_PANTHEON_PRICE_ID).startsWith("price_");
  const webhookSecretConfigured = clean(env.STRIPE_WEBHOOK_SECRET).startsWith("whsec_");

  const missing: string[] = [];
  if (sec.mode === "unconfigured") missing.push("STRIPE_SECRET_KEY");
  if (!pub) missing.push("VITE_STRIPE_PUBLISHABLE_KEY (or STRIPE_PUBLISHABLE_KEY)");
  if (!nextLevelPriceConfigured) missing.push("STRIPE_NEXT_LEVEL_PRICE_ID");
  if (!pantheonPriceConfigured) missing.push("STRIPE_PANTHEON_PRICE_ID");
  if (!webhookSecretConfigured) missing.push("STRIPE_WEBHOOK_SECRET");

  const mode =
    sec.mode === "live" && !stripeLivePaymentsAllowed(env)
      ? "live_locked"
      : sec.mode;

  return {
    configured: sec.ok && nextLevelPriceConfigured && pantheonPriceConfigured,
    mode,
    publishableKeyConfigured: Boolean(pub),
    publishableKeyMode,
    nextLevelPriceConfigured,
    pantheonPriceConfigured,
    webhookSecretConfigured,
    missingCredentials: missing,
  };
}

export function mapStripeSubscriptionStatus(
  stripeStatus: string | null | undefined,
): "active" | "trialing" | "billing_issue" | "canceled" | "expired" {
  const s = (stripeStatus || "").trim().toLowerCase();
  if (s === "active") return "active";
  if (s === "trialing") return "trialing";
  if (s === "past_due") return "billing_issue";
  if (s === "canceled" || s === "cancelled") return "canceled";
  return "expired";
}

function unixToIso(sec: unknown): string | null {
  const n = typeof sec === "number" ? sec : Number(sec);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString();
}

/**
 * Official Stripe webhook HMAC-SHA256 signature verification with replay tolerance.
 * Never parses JSON before verifying the raw request body bytes.
 */
export function verifyStripeWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string | undefined,
  options: { nowSec?: number; toleranceSec?: number } = {},
): { valid: boolean; reason?: string; timestamp?: number } {
  const secret = clean(webhookSecret);
  if (!secret) return { valid: false, reason: "webhook_secret_missing" };
  const header = (signatureHeader || "").trim();
  if (!header) return { valid: false, reason: "signature_header_missing" };

  let timestamp = NaN;
  const v1Signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t") timestamp = Number(v);
    if (k === "v1" && /^[a-f0-9]{64}$/i.test(v)) v1Signatures.push(v.toLowerCase());
  }

  if (!Number.isFinite(timestamp) || timestamp <= 0 || v1Signatures.length === 0) {
    return { valid: false, reason: "signature_header_malformed" };
  }

  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const tolerance = options.toleranceSec ?? DEFAULT_WEBHOOK_TOLERANCE_SEC;
  if (Math.abs(nowSec - timestamp) > tolerance) {
    return { valid: false, reason: "signature_timestamp_outside_tolerance", timestamp };
  }

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const expectedHex = createHmac("sha256", secret).update(`${timestamp}.${bodyStr}`, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  for (const candidate of v1Signatures) {
    const candBuf = Buffer.from(candidate, "hex");
    if (candBuf.length === expectedBuf.length && timingSafeEqual(candBuf, expectedBuf)) {
      return { valid: true, timestamp };
    }
  }
  return { valid: false, reason: "signature_mismatch", timestamp };
}

/** Helper to generate a valid Stripe-Signature header for automated tests. */
export function signStripeWebhookPayload(
  rawBody: string,
  webhookSecret: string,
  timestampSec = Math.floor(Date.now() / 1000),
): string {
  const sig = createHmac("sha256", webhookSecret).update(`${timestampSec}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestampSec},v1=${sig}`;
}

async function stripeFormPost(
  path: string,
  params: Record<string, string>,
  secretKey: string,
  options: { idempotencyKey?: string; fetchImpl?: typeof fetch } = {},
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const body = new URLSearchParams(params).toString();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  const res = await fetchImpl(`${STRIPE_API_BASE}${path}`, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, data };
}

function safeOrigin(origin: string | undefined, env: Env): string {
  const candidate = (origin || env.VITE_APP_ORIGIN || "https://www.synexus.pro").trim().replace(/\/+$/, "");
  if (/^https:\/\/(www\.)?synexus\.pro$/i.test(candidate)) return candidate;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(candidate)) return candidate;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(candidate)) return candidate;
  return "https://www.synexus.pro";
}

export type CheckoutResult =
  | { ok: true; sessionId: string; url: string; trialApplied: boolean; mode: "test" | "live" }
  | { ok: false; status: number; code: string; error: string; usePortal?: boolean };

export async function createStripeCheckoutSession(input: {
  userId: string;
  email?: string | null;
  tier: StripeTier;
  origin?: string;
  record: MembershipRecord | null;
  env?: Env;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}): Promise<CheckoutResult> {
  const env = input.env ?? process.env;
  const nowMs = input.nowMs ?? Date.now();
  const keyCheck = stripeSecretKeyForRuntime(env);
  if (!keyCheck.ok || !keyCheck.key) {
    return {
      ok: false,
      status: 503,
      code: keyCheck.mode === "live" ? "live_payments_locked" : "stripe_not_configured",
      error: keyCheck.reason || "Stripe billing is not configured.",
    };
  }

  const priceId = stripePriceIdForTier(input.tier, env);
  if (!priceId) {
    return {
      ok: false,
      status: 503,
      code: "stripe_price_missing",
      error: `Price ID for ${input.tier} is not configured.`,
    };
  }

  // Prevent duplicate active or trialing subscriptions — direct existing subscribers to Portal for upgrades/downgrades.
  const hasActiveSub = storeStatusGrantsAccess(
    input.record?.storeStatus,
    input.record?.storeExpiresAt ?? input.record?.currentPeriodEnd,
    nowMs,
  );
  if (hasActiveSub) {
    return {
      ok: false,
      status: 409,
      code: "subscription_already_active",
      error:
        input.record?.stripeCustomerId
          ? "An active subscription already exists on this account. Use Manage Subscription to upgrade, downgrade, or cancel."
          : "An active subscription already exists on this account.",
      usePortal: Boolean(input.record?.stripeCustomerId),
    };
  }

  // Prevent duplicate trial abuse: one 30-day free trial per Supabase account across all plans/providers.
  const trialEligible = !input.record?.trialUsed;
  const appOrigin = safeOrigin(input.origin, env);

  const params: Record<string, string> = {
    mode: "subscription",
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": "1",
    client_reference_id: input.userId,
    success_url: `${appOrigin}/pricing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appOrigin}/pricing?checkout=canceled`,
    allow_promotion_codes: "false",
    "metadata[supabase_user_id]": input.userId,
    "metadata[synexus_tier]": input.tier,
    "subscription_data[metadata][supabase_user_id]": input.userId,
    "subscription_data[metadata][synexus_tier]": input.tier,
  };

  // Card verification is required to start checkout (trial included). Explicit so it cannot
  // silently change with Stripe defaults; the trial converts to a paid renewal at day 30.
  params.payment_method_collection = "always";
  // SyNexus products are digital memberships without Stripe Managed Payments tax codes yet.
  // Keep classic Checkout until product tax_code is set in the Stripe Dashboard.
  params["managed_payments[enabled]"] = "false";

  if (trialEligible) {
    params["subscription_data[trial_period_days]"] = String(STRIPE_TRIAL_DAYS);
    params["subscription_data[trial_settings][end_behavior][missing_payment_method]"] = "cancel";
  }

  if (input.record?.stripeCustomerId) {
    params.customer = input.record.stripeCustomerId;
  } else if (input.email) {
    params.customer_email = input.email;
  }

  // 2-minute bucket idempotency key prevents accidental double-click duplicate checkout sessions.
  const bucket = Math.floor(nowMs / 120_000);
  const idempotencyKey = `synexus-checkout-${input.userId}-${input.tier}-${bucket}`;

  const res = await stripeFormPost("/checkout/sessions", params, keyCheck.key, {
    idempotencyKey,
    fetchImpl: input.fetchImpl,
  });

  const url = typeof res.data.url === "string" ? res.data.url : "";
  const sessionId = typeof res.data.id === "string" ? res.data.id : "";
  if (!res.ok || !url || !sessionId) {
    const errObj = res.data.error as { message?: string } | undefined;
    return {
      ok: false,
      status: 502,
      code: "stripe_checkout_failed",
      error: errObj?.message || "Could not create Stripe Checkout session.",
    };
  }

  return {
    ok: true,
    sessionId,
    url,
    trialApplied: trialEligible,
    mode: keyCheck.mode === "live" ? "live" : "test",
  };
}

export type PortalResult =
  | { ok: true; url: string }
  | { ok: false; status: number; code: string; error: string };

export async function createStripePortalSession(input: {
  stripeCustomerId: string | null | undefined;
  origin?: string;
  env?: Env;
  fetchImpl?: typeof fetch;
}): Promise<PortalResult> {
  const env = input.env ?? process.env;
  const keyCheck = stripeSecretKeyForRuntime(env);
  if (!keyCheck.ok || !keyCheck.key) {
    return {
      ok: false,
      status: 503,
      code: keyCheck.mode === "live" ? "live_payments_locked" : "stripe_not_configured",
      error: keyCheck.reason || "Stripe billing is not configured.",
    };
  }
  const customer = (input.stripeCustomerId || "").trim();
  if (!customer) {
    return {
      ok: false,
      status: 404,
      code: "no_stripe_customer",
      error: "No Stripe billing profile was found for this account.",
    };
  }

  const appOrigin = safeOrigin(input.origin, env);
  const res = await stripeFormPost(
    "/billing_portal/sessions",
    {
      customer,
      return_url: `${appOrigin}/pricing?portal=returned`,
    },
    keyCheck.key,
    { fetchImpl: input.fetchImpl },
  );

  const url = typeof res.data.url === "string" ? res.data.url : "";
  if (!res.ok || !url) {
    const errObj = res.data.error as { message?: string } | undefined;
    return {
      ok: false,
      status: 502,
      code: "stripe_portal_failed",
      error: errObj?.message || "Could not open Stripe Customer Portal.",
    };
  }
  return { ok: true, url };
}

export type StripeWebhookEvent = {
  id: string;
  type: string;
  data?: { object?: Record<string, unknown> };
};

export type StripeWebhookDeps = {
  apply?: (env: Env, input: ApplyWebhookInput) => Promise<ApplyWebhookResult>;
  findUserByCustomer?: (env: Env, customerId: string) => Promise<string | null>;
  saveCustomer?: (env: Env, userId: string, customerId: string) => Promise<void>;
};

function extractPriceId(obj: Record<string, unknown>): string | null {
  const items = obj.items as { data?: Array<{ price?: { id?: string } }> } | undefined;
  const fromItems = items?.data?.[0]?.price?.id;
  if (typeof fromItems === "string" && fromItems.trim()) return fromItems.trim();
  const lines = obj.lines as { data?: Array<{ price?: { id?: string }; pricing?: { price_details?: { price?: string } } }> } | undefined;
  const fromLines = lines?.data?.[0]?.price?.id || lines?.data?.[0]?.pricing?.price_details?.price;
  if (typeof fromLines === "string" && fromLines.trim()) return fromLines.trim();
  return null;
}

function extractTierFromMetadata(obj: Record<string, unknown>): StripeTier | null {
  const md = obj.metadata as Record<string, unknown> | undefined;
  const raw = typeof md?.synexus_tier === "string" ? md.synexus_tier.trim().toLowerCase() : "";
  if (raw === "pantheon") return "pantheon";
  if (raw === "next_level") return "next_level";
  return null;
}

function extractUserIdFromObject(obj: Record<string, unknown>): string | null {
  const md = obj.metadata as Record<string, unknown> | undefined;
  const subDetails = obj.subscription_details as { metadata?: Record<string, unknown> } | undefined;
  const parentSub = obj.parent as { subscription_details?: { metadata?: Record<string, unknown> } } | undefined;
  const candidate =
    md?.supabase_user_id ||
    subDetails?.metadata?.supabase_user_id ||
    parentSub?.subscription_details?.metadata?.supabase_user_id ||
    obj.client_reference_id;
  return typeof candidate === "string" && candidate.trim() ? candidate.trim() : null;
}

export async function processStripeWebhookEvent(
  event: StripeWebhookEvent,
  env: Env = process.env,
  deps: StripeWebhookDeps = {},
): Promise<{ ok: boolean; action: ApplyWebhookResult | "ignored" | "unresolved_user"; eventType: string }> {
  const apply = deps.apply ?? applyWebhookEvent;
  const findUser = deps.findUserByCustomer ?? findUserIdByStripeCustomerId;
  const saveCustomer = deps.saveCustomer ?? saveStripeCustomerId;

  const eventId = (event.id || "").trim();
  const eventType = (event.type || "").trim();
  const obj = event.data?.object ?? {};
  if (!eventId || !eventType) {
    return { ok: false, action: "failed", eventType };
  }

  const customerId = typeof obj.customer === "string" ? obj.customer.trim() : null;
  let userId = extractUserIdFromObject(obj);
  if (!userId && customerId) {
    userId = await findUser(env, customerId);
  }

  // Handled event types
  if (eventType === "checkout.session.completed") {
    if (!userId) return { ok: false, action: "unresolved_user", eventType };
    if (customerId) await saveCustomer(env, userId, customerId);
    const subscriptionId = typeof obj.subscription === "string" ? obj.subscription.trim() : null;
    const tier = extractTierFromMetadata(obj);
    const productId = tier ? canonicalProductForStripeTier(tier) : null;
    const paymentStatus = typeof obj.payment_status === "string" ? obj.payment_status.toLowerCase() : "";
    // Do NOT grant access if checkout wasn't paid or no_payment_required (30-day trial).
    if (paymentStatus !== "paid" && paymentStatus !== "no_payment_required") {
      return { ok: true, action: "ignored", eventType };
    }
    const isTrial = paymentStatus === "no_payment_required";
    const status = isTrial ? "trialing" : "active";
    const expiresAt = isTrial
      ? new Date(Date.now() + STRIPE_TRIAL_DAYS * 86_400_000).toISOString()
      : new Date(Date.now() + 31 * 86_400_000).toISOString();
    const res = await apply(env, {
      eventId: `stripe:${eventId}`,
      userId,
      eventType,
      productId,
      status,
      expiresAt,
      markTrialUsed: isTrial,
      provider: "stripe",
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripePriceId: tier ? stripePriceIdForTier(tier, env) || null : null,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: expiresAt,
    });
    return { ok: res === "applied" || res === "duplicate", action: res, eventType };
  }

  if (
    eventType === "customer.subscription.created" ||
    eventType === "customer.subscription.updated" ||
    eventType === "customer.subscription.deleted"
  ) {
    if (!userId) return { ok: false, action: "unresolved_user", eventType };
    const subscriptionId = typeof obj.id === "string" ? obj.id.trim() : null;
    const priceId = extractPriceId(obj);
    const tier = stripeTierForPriceId(priceId, env) ?? extractTierFromMetadata(obj);
    const productId = tier ? canonicalProductForStripeTier(tier) : null;
    const status =
      eventType === "customer.subscription.deleted"
        ? "canceled"
        : mapStripeSubscriptionStatus(typeof obj.status === "string" ? obj.status : null);
    const trialEnd = unixToIso(obj.trial_end);
    const periodEnd = unixToIso(obj.current_period_end) ?? trialEnd;
    const expiresAt = status === "canceled" || status === "expired" ? new Date().toISOString() : periodEnd;
    const isTrial = status === "trialing" || Boolean(obj.trial_start);
    const res = await apply(env, {
      eventId: `stripe:${eventId}`,
      userId,
      eventType,
      productId,
      status,
      expiresAt,
      markTrialUsed: isTrial,
      provider: "stripe",
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripePriceId: priceId,
      cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
      currentPeriodEnd: periodEnd,
    });
    return { ok: res === "applied" || res === "duplicate", action: res, eventType };
  }

  if (eventType === "invoice.paid" || eventType === "invoice.payment_succeeded") {
    if (!userId) return { ok: false, action: "unresolved_user", eventType };
    const subscriptionId = typeof obj.subscription === "string" ? obj.subscription.trim() : null;
    const priceId = extractPriceId(obj);
    const tier = stripeTierForPriceId(priceId, env) ?? extractTierFromMetadata(obj);
    const productId = tier ? canonicalProductForStripeTier(tier) : null;
    const lines = obj.lines as { data?: Array<{ period?: { end?: number } }> } | undefined;
    const periodEnd = unixToIso(lines?.data?.[0]?.period?.end) ?? unixToIso(obj.period_end);
    const amountPaid = typeof obj.amount_paid === "number" ? obj.amount_paid : Number(obj.amount_paid ?? 0);
    const status = amountPaid === 0 && obj.billing_reason === "subscription_create" ? "trialing" : "active";
    const res = await apply(env, {
      eventId: `stripe:${eventId}`,
      userId,
      eventType,
      productId,
      status,
      expiresAt: periodEnd,
      markTrialUsed: status === "trialing",
      provider: "stripe",
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripePriceId: priceId,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: periodEnd,
    });
    return { ok: res === "applied" || res === "duplicate", action: res, eventType };
  }

  if (eventType === "invoice.payment_failed") {
    if (!userId) return { ok: false, action: "unresolved_user", eventType };
    const subscriptionId = typeof obj.subscription === "string" ? obj.subscription.trim() : null;
    const priceId = extractPriceId(obj);
    const tier = stripeTierForPriceId(priceId, env) ?? extractTierFromMetadata(obj);
    const productId = tier ? canonicalProductForStripeTier(tier) : null;
    const periodEnd = unixToIso(obj.period_end);
    const res = await apply(env, {
      eventId: `stripe:${eventId}`,
      userId,
      eventType,
      productId,
      status: "billing_issue",
      expiresAt: periodEnd,
      provider: "stripe",
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripePriceId: priceId,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: periodEnd,
    });
    return { ok: res === "applied" || res === "duplicate", action: res, eventType };
  }

  return { ok: true, action: "ignored", eventType };
}
