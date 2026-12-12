import crypto from "node:crypto";

/**
 * Verify Alchemy webhook HMAC-SHA256 signature.
 * Body must be the raw UTF-8 request string (not re-serialized JSON).
 * Docs: https://www.alchemy.com/docs/reference/notify-api-quickstart
 */
export function isValidAlchemyWebhookSignature(
  rawBody: string,
  signatureHeader: string | string[] | undefined,
  signingKey: string,
): boolean {
  const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
  if (!signingKey || !signature || typeof signature !== "string") return false;
  const presented = signature.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(presented)) return false;

  const hmac = crypto.createHmac("sha256", signingKey);
  hmac.update(rawBody, "utf8");
  const digest = hmac.digest("hex");

  try {
    const a = Buffer.from(digest, "utf8");
    const b = Buffer.from(presented, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
