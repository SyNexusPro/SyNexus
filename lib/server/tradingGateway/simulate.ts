/**
 * Default paper / simulated executor for the Titan AI Trading Gateway.
 */
import { createHash, randomUUID } from "node:crypto";
import type { SimulateRequest, SimulateResult } from "./types.js";

export function simulateFill(req: SimulateRequest, feeDisclosure: string): SimulateResult {
  const seed = createHash("sha256")
    .update(`${req.userId}:${req.adapterId}:${req.inputMint}:${req.outputMint}:${req.amount}`)
    .digest();
  const ratio = 0.92 + (seed[0]! / 255) * 0.12;
  const inAmount = Number(req.amount);
  const estimatedOut =
    Number.isFinite(inAmount) && inAmount > 0 ? String(Number((inAmount * ratio).toFixed(6))) : null;

  return {
    ok: true,
    simulated: true,
    fillId: randomUUID(),
    adapterId: req.adapterId,
    estimatedOut,
    feeDisclosure,
    note: "Simulated fill only. No wallet signature, no custody, and no live venue order.",
    blockedReason: null,
  };
}
