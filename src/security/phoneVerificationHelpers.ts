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

export function maskPhoneNumber(phone: string | null | undefined): string {
  const digits = phoneDigits(phone);
  const last = digits.slice(-4);
  return last ? `••• ••• ${last}` : "your phone";
}
