/** Refuse installation or deployment of a build older than the verified minimum. */
export function acceptsInstall(input: { versionCode: number; minimumVersionCode: number }): boolean {
  return Number.isFinite(input.versionCode) && input.versionCode >= input.minimumVersionCode;
}

export function acceptsPackageVersion(current: string, minimum: string): boolean {
  const parse = (value: string) => value.split(".").map((part) => Number(part) || 0);
  const a = parse(current);
  const b = parse(minimum);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return true;
}
