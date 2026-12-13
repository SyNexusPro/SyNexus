/**
 * Capital reservations. Duplicate reservations for the same decision are rejected.
 * Totals cannot exceed the already approved ceiling.
 */
const reserved = new Map<string, { userId: string; amountSol: number }>();
const locks = new Set<string>();

export function resetReservationsForTests() {
  reserved.clear();
  locks.clear();
}

export function reservedTotal(userId: string): number {
  let total = 0;
  for (const row of reserved.values()) {
    if (row.userId === userId) total += row.amountSol;
  }
  return total;
}

export function reserveCapital(input: {
  decisionId: string;
  userId: string;
  amountSol: number;
  ceilingSol: number;
  alreadyOpenSol: number;
}): { ok: boolean; reason: string } {
  if (!(input.amountSol > 0) || !Number.isFinite(input.amountSol)) {
    return { ok: false, reason: "Reservation amount is invalid." };
  }
  if (locks.has(input.decisionId) || reserved.has(input.decisionId)) {
    return { ok: false, reason: "Capital is already reserved for this decision." };
  }
  locks.add(input.decisionId);
  try {
    const next = reservedTotal(input.userId) + input.alreadyOpenSol + input.amountSol;
    if (next > input.ceilingSol + 1e-9) {
      return { ok: false, reason: "Reservation would exceed the approved capital ceiling." };
    }
    reserved.set(input.decisionId, { userId: input.userId, amountSol: input.amountSol });
    return { ok: true, reason: "Capital reserved." };
  } finally {
    locks.delete(input.decisionId);
  }
}

export function releaseCapital(decisionId: string) {
  reserved.delete(decisionId);
}

export function reservationCount(): number {
  return reserved.size;
}
