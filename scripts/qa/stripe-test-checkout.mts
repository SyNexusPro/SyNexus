/**
 * Creates one unpaid Stripe TEST-mode checkout session per tier through the app's own code,
 * reads back the amount and trial, then expires it. Never pays, so no subscription or webhook follows.
 * Run: node --env-file=.env.local --import tsx scripts/qa/stripe-test-checkout.mts
 */
import { createStripeCheckoutSession } from "../../lib/server/membership/stripeBilling";

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!key.startsWith("sk_test_")) throw new Error("Refusing to run without a Stripe test key.");
const stripe = async (path: string, method = "GET") =>
  (await fetch(`https://api.stripe.com/v1${path}`, { method, headers: { authorization: `Bearer ${key}` } })).json() as Promise<any>;

for (const [tier, cents] of [["next_level", 1000], ["pantheon", 2000]] as const) {
  const made = await createStripeCheckoutSession({ userId: `qa-${Date.now()}`, tier, record: null });
  if (!made.ok) {
    console.log("FAIL", tier, made.code, made.error);
    process.exitCode = 1;
    continue;
  }
  const s = await stripe(`/checkout/sessions/${made.sessionId}?expand[]=line_items`);
  const item = s.line_items?.data?.[0];
  const page = await fetch(made.url);
  const pass = s.livemode === false && item?.price?.unit_amount === cents && item?.price?.recurring?.interval === "month" &&
    made.trialApplied && s.amount_total === 0 && s.payment_method_collection === "always" && page.ok;
  const expired = await stripe(`/checkout/sessions/${made.sessionId}/expire`, "POST");
  console.log(pass ? "PASS" : "FAIL", tier, `renews ${item?.price?.unit_amount} ${item?.price?.currency}/${item?.price?.recurring?.interval}`,
    `due today ${s.amount_total}`, `trial ${made.trialApplied}`, `page ${page.status}`, `cleanup ${expired.status}`);
  if (!pass) process.exitCode = 1;
}
