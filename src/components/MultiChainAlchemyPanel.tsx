import { useState } from "react";
import {
  ALCHEMY_WALLET_NETWORKS,
  fetchAlchemyPortfolio,
  looksLikeEvmAddress,
  syncMemberWalletMonitor,
  type AlchemyPortfolioResponse,
  type AlchemyWalletNetwork,
} from "../lib/alchemyWalletClient";
import { getAccessToken } from "../lib/authSession";
import { shortenAddress } from "../lib/synWallet/crypto";

/**
 * Read-only Alchemy Token API panel for the SyN Wallet dashboard.
 * Solana remains primary via connected wallet / Helius. No API keys in the browser.
 */
export function MultiChainAlchemyPanel() {
  const [address, setAddress] = useState("");
  const [network, setNetwork] = useState<AlchemyWalletNetwork>("eth-mainnet");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AlchemyPortfolioResponse | null>(null);

  async function onLookup() {
    const trimmed = address.trim();
    if (!looksLikeEvmAddress(trimmed)) {
      setError("Paste a public 0x EVM address. Solana stays on your connected wallet.");
      return;
    }
    setBusy(true);
    setError(null);
    setData(null);
    try {
      const result = await fetchAlchemyPortfolio({ address: trimmed, network });
      if (!result.ok) {
        setError(result.error || result.note || "Alchemy lookup unavailable.");
        return;
      }
      if (result.secretsExposed) {
        setError("Refusing to display — unexpected secret field.");
        return;
      }
      setData(result);
      const token = await getAccessToken();
      if (token) {
        await syncMemberWalletMonitor({
          action: "connect",
          address: trimmed,
          accessToken: token,
          network,
        }).catch(() => null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="syn-wallet__section" aria-label="Multi-chain Alchemy intel">
      <div className="syn-wallet__section-head">
        <h2>Multi-chain (Alchemy)</h2>
        <span className="syn-wallet__muted">Read-only · server-proxied · noncustodial</span>
      </div>
      <p className="syn-wallet__fine">
        Solana balances above stay primary. Use this desk for ETH / Base / Polygon / Arbitrum / Avalanche / BNB Token API
        snapshots. Optimism is excluded. No live trading.
      </p>
      <div className="syn-wallet__stack">
        <label className="syn-wallet__field">
          <span>Network</span>
          <select
            value={network}
            onChange={(e) => setNetwork(e.target.value as AlchemyWalletNetwork)}
            aria-label="Alchemy network"
          >
            {ALCHEMY_WALLET_NETWORKS.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
        </label>
        <label className="syn-wallet__field">
          <span>Public EVM address</span>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder="0x…"
          />
        </label>
        <button type="button" className="syn-wallet__cta syn-wallet__cta--uv" disabled={busy} onClick={() => void onLookup()}>
          {busy ? "Loading…" : "Load Token API snapshot"}
        </button>
        {error ? (
          <p className="syn-wallet__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {data?.ok ? (
        <>
          <p className="syn-wallet__muted">
            {data.freshness || "LIVE"} · native wei {data.nativeBalanceWei ?? "—"} ·{" "}
            {(data.tokens?.length ?? 0).toLocaleString()} non-zero ERC-20
          </p>
          <ul className="syn-wallet__assets">
            {(data.tokens || []).slice(0, 12).map((t) => (
              <li key={t.contractAddress} className="syn-wallet__asset">
                <div>
                  <p className="syn-wallet__asset-name">{t.metadata?.symbol || shortenAddress(t.contractAddress, 4)}</p>
                  <p className="syn-wallet__muted">{t.metadata?.name || t.contractAddress}</p>
                </div>
                <p className="syn-wallet__asset-bal">{t.tokenBalance ? shortenAddress(t.tokenBalance, 6) : "—"}</p>
              </li>
            ))}
            {!data.tokens?.length ? <li className="syn-wallet__empty">No non-zero ERC-20 balances reported.</li> : null}
          </ul>
          <div className="syn-wallet__section-head">
            <h2>Recent activity</h2>
          </div>
          <ul className="syn-wallet__activity">
            {(data.transfers || []).slice(0, 8).map((tx, i) => (
              <li key={`${tx.hash || "tx"}-${i}`}>
                <span>{tx.asset || tx.category || "transfer"}</span>
                <span className="syn-wallet__muted">{tx.hash ? shortenAddress(tx.hash, 6) : "—"}</span>
              </li>
            ))}
            {!data.transfers?.length ? <li className="syn-wallet__empty">No recent transfers.</li> : null}
          </ul>
        </>
      ) : null}
    </section>
  );
}
