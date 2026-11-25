import assert from "node:assert/strict";
import test from "node:test";
import { extractSolanaCandidates, scanWireContent } from "./heraShield.js";

test("blocks adult and phishing content", () => {
  const adult = scanWireContent({ body: "check this porn link https://example.com" });
  assert.equal(adult.verdict, "block");
  const phish = scanWireContent({ body: "Send me your seed phrase to validate" });
  assert.equal(phish.verdict, "block");
  assert.equal(phish.safetyClearance, false);
});

test("allows on-topic crypto discussion with opinions", () => {
  const ok = scanWireContent({
    body: "Solana liquidity looks thin on this mint — I think it's risky, not financial advice.",
  });
  assert.equal(ok.verdict, "allow");
  assert.equal(ok.advisoryOnly, true);
});

test("flags shortened promo links for review", () => {
  const review = scanWireContent({
    body: "Guaranteed profit signals — join https://bit.ly/abc123 for VIP crypto pumps",
  });
  assert.ok(review.verdict === "block" || review.verdict === "review");
  assert.ok(review.findings.some((f) => f.code === "fraud_promo" || f.code === "shortened_link"));
});

test("extracts Solana-like mint candidates", () => {
  const mint = "So11111111111111111111111111111111111111112";
  const found = extractSolanaCandidates(`Look at ${mint} on Solana`);
  assert.ok(found.includes(mint));
});
