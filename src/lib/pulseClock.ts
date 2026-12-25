/** Home Pulse clock — never imply a live board while the first fetch is still in flight. */
export function formatPulseClock(updatedAt: number | null, loading: boolean): string {
  if (updatedAt) return `Updated ${new Date(updatedAt).toLocaleTimeString()}`;
  if (loading) return "Syncing Pulse…";
  return "Pulse unavailable";
}
