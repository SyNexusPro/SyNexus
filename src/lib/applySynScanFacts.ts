import { buildTokenFromPartial, type Token } from "../data/tokens";
import type { SynScanProviderFacts } from "./synscanGoPlusFacts";

export function applySynScanFacts(
  token: Token,
  goplus: SynScanProviderFacts | null,
  rugcheck: SynScanProviderFacts | null,
): Token {
  const holders = goplus?.topWalletPct != null || goplus?.top10WalletsPct != null ? goplus : rugcheck;
  const authority =
    goplus?.riskyMintOrFreezeAuthorityActive != null
      ? goplus
      : rugcheck?.riskyMintOrFreezeAuthorityActive != null
        ? rugcheck
        : null;
  return buildTokenFromPartial({
    ...token,
    topWalletPct: holders?.topWalletPct ?? token.topWalletPct,
    top5WalletsPct: holders?.top5WalletsPct ?? token.top5WalletsPct,
    top10WalletsPct: holders?.top10WalletsPct ?? token.top10WalletsPct,
    riskyMintOrFreezeAuthorityActive:
      authority?.riskyMintOrFreezeAuthorityActive ?? token.riskyMintOrFreezeAuthorityActive,
  });
}
