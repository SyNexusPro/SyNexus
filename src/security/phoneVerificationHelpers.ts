export function normalizePhoneNumber(value: string): string | null {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(compact)) return null;
  return compact;
}

export function phoneDigits(value: string | null | undefined): string {
  return String(value ?? "").replace(/\D/g, "");
}

export function phonesMatch(left: string | null | undefined, right: string | null | undefined): boolean {
  const a = phoneDigits(left);
  const b = phoneDigits(right);
  return Boolean(a) && a === b;
}

export function isDuplicatePhoneRegistration(message: string | null | undefined): boolean {
  return /already been registered|already registered|phone number has already/i.test(String(message ?? ""));
}

/** Map provider/Twilio/Supabase SMS errors to member-safe copy. */
export function friendlyPhoneAuthError(
  message: string | null | undefined,
  fallback: string,
  kind: "send" | "verify",
): string {
  const text = String(message ?? "").trim();
  if (/rate|limit|too many/i.test(text)) {
    return "Too many SMS requests. Please wait before trying again.";
  }
  if (kind === "verify") {
    if (/expired/i.test(text)) return "That code expired. Send a new code and try again.";
    if (/invalid|incorrect|mismatch|token/i.test(text)) {
      return "That verification code is invalid.";
    }
  }
  if (kind === "send" && isDuplicatePhoneRegistration(text)) {
    return "This mobile number is already verified on another SyNexus account. Sign in with that account, or use a different number.";
  }
  if (
    kind === "send" &&
    /invalid parameter\s*`?to`?|60200|not a valid phone|invalid phone|unsupported phone/i.test(text)
  ) {
    return "Enter a valid mobile number, then tap Send Verification Code.";
  }
  if (kind === "send" && /error sending|unable to send|sms provider|phone_change otp|twilio/i.test(text)) {
    return "Could not send the verification code. Check the number and try again.";
  }
  return text || fallback;
}

export function maskPhoneNumber(phone: string | null | undefined): string {
  const digits = phoneDigits(phone);
  const last = digits.slice(-4);
  return last ? `••• ••• ${last}` : "your phone";
}
