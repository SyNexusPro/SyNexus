import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  friendlyPhoneAuthError,
  isDuplicatePhoneRegistration,
  normalizePhoneNumber,
  phonesMatch,
} from "./phoneVerificationHelpers.ts";

describe("phone verification helpers", () => {
  test("matches the same mobile number with or without formatting", () => {
    assert.equal(phonesMatch("+1 555 123 4567", "15551234567"), true);
    assert.equal(phonesMatch("+15551234567", "+1 (555) 123-4567"), true);
    assert.equal(phonesMatch("+15551234567", "+15557654321"), false);
  });

  test("normalizes a composed E.164 number", () => {
    assert.equal(normalizePhoneNumber("+1 555 123 4567"), "+15551234567");
    assert.equal(normalizePhoneNumber("5551234567"), null);
  });

  test("detects Supabase duplicate-phone registration errors", () => {
    assert.equal(
      isDuplicatePhoneRegistration("A user with this phone number has already been registered"),
      true,
    );
    assert.equal(isDuplicatePhoneRegistration("Could not send the verification code."), false);
  });

  test("maps Twilio invalid-destination SMS errors without leaking provider text", () => {
    assert.equal(
      friendlyPhoneAuthError(
        "Error sending phone_change OTP to provider: Invalid parameter `To`: +15551234567 More information: https://www.twilio.com/docs/errors/60200",
        "Could not send the verification code.",
        "send",
      ),
      "Enter a valid mobile number, then tap Send Verification Code.",
    );
  });
});
