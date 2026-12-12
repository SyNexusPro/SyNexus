/**
 * Unified simulate pipeline: membership → member auth → SyNScan → adapter simulate.
 * Never executes live fills from this module.
 */
import { assertTradingAllowed, getMemberTradingAuth } from "./memberAuth.js";
import { getAdapter } from "./registry.js";
import { screenFailsClosed, screenGatewayMint } from "./synScanGate.js";
import type { SimulateResult } from "./types.js";

export async function runSimulatedTrade(input: {
  userId: string;
  adapterId: string;
  side: "buy" | "sell";
  inputMint: string;
  outputMint: string;
  amount: string;
  /** When true, skip explicit trading auth (paper practice desk). */
  paperPractice?: boolean;
  env: Record<string, string | undefined>;
}): Promise<
  | { ok: true; result: SimulateResult; screening: Awaited<ReturnType<typeof screenGatewayMint>>; auth: ReturnType<typeof getMemberTradingAuth> }
  | { ok: false; error: string; status: number; screening?: Awaited<ReturnType<typeof screenGatewayMint>> }
> {
  const adapter = getAdapter(input.adapterId) || getAdapter("simulate");
  if (!adapter) return { ok: false, error: "Unknown trading adapter.", status: 404 };

  const auth = getMemberTradingAuth(input.userId);
  if (!input.paperPractice) {
    const gate = assertTradingAllowed(input.userId);
    if (!gate.ok) return { ok: false, error: gate.error, status: 403 };
    const amountNum = Number(input.amount);
    if (Number.isFinite(amountNum) && amountNum > gate.auth.preferences.maxTradeSol) {
      return {
        ok: false,
        error: `Amount exceeds your max trade size (${gate.auth.preferences.maxTradeSol}).`,
        status: 422,
      };
    }
  }

  if (auth.emergencyStop) {
    return { ok: false, error: "Emergency stop is active.", status: 403 };
  }

  const screening = await screenGatewayMint(input.outputMint);
  if (screenFailsClosed(screening) && input.side === "buy") {
    return {
      ok: false,
      error: screening.note,
      status: 422,
      screening,
    };
  }

  const result = await adapter.simulate(
    {
      userId: input.userId,
      adapterId: adapter.meta.id,
      side: input.side,
      inputMint: input.inputMint,
      outputMint: input.outputMint,
      amount: input.amount,
    },
    input.env,
  );

  return { ok: true, result, screening, auth };
}
