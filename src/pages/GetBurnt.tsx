import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useConnectedWallet } from "../context/ConnectedWalletContext";
import { isAppKitConfigured } from "../lib/reown/appkitConfig";
import {
  burnAndCloseSelected,
  isDustCandidate,
  isProtectedMint,
  summarizeBurnSelection,
} from "../lib/getBurnt";
import {
  fetchBurnCandidates,
  type WalletTokenBalance,
} from "../lib/solanaWallet";

function shortMint(mint: string): string {
  return `${mint.slice(0, 4)}…${mint.slice(-4)}`;
}

export function GetBurnt() {
  const wallet = useConnectedWallet();
  const wcReady = isAppKitConfigured() || wallet.available;
  const [rows, setRows] = useState<WalletTokenBalance[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    if (!wallet.address) {
      setRows([]);
      setSelected(new Set());
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchBurnCandidates(wallet.address);
      setRows(list);
      setSelected(new Set(list.filter(isDustCandidate).map((row) => row.tokenAccount || row.mint)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load token accounts.");
    } finally {
      setLoading(false);
    }
  }, [wallet.address]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedRows = useMemo(
    () => rows.filter((row) => selected.has(row.tokenAccount || row.mint)),
    [rows, selected],
  );
  const summary = summarizeBurnSelection(selectedRows);

  function toggle(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectDust() {
    setSelected(new Set(rows.filter(isDustCandidate).map((row) => row.tokenAccount || row.mint)));
  }

  function clearSelection() {
    setSelected(new Set());
  }

  async function runBurn() {
    if (!wallet.address || !wallet.provider || !selectedRows.length) return;
    setBusy(true);
    setError(null);
    setNote(null);
    setConfirmOpen(false);
    try {
      const signatures = await burnAndCloseSelected({
        ownerAddress: wallet.address,
        provider: wallet.provider,
        rows: selectedRows,
        onProgress: (done, total) => {
          setNote(`Signed ${done} of ${total}…`);
        },
      });
      setNote(
        signatures.length === 1
          ? `Burned. Signature ${signatures[0]}`
          : `Burned across ${signatures.length} transactions.`,
      );
      await load();
      await wallet.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Burn failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page get-burnt">
      <section className="page__intro">
        <p className="syn-brand-subtitle">Get Burnt</p>
        <h1 className="page__headline">Clear forgotten tokens.</h1>
        <p className="page__lede">
          Scan your Solana wallet for dust and empty token accounts, burn the junk, and reclaim rent.
          You sign every transaction. SyNexus never holds keys.
        </p>
      </section>

      <section className="get-burnt__panel">
        {!wallet.address ? (
          <div className="get-burnt__connect">
            <p>Connect a wallet to see burnable accounts.</p>
            {wcReady ? (
              <button
                type="button"
                className="syn-button"
                disabled={wallet.busy || !wcReady}
                onClick={() => void wallet.connect()}
              >
                Connect Wallet
              </button>
            ) : (
              <p role="status">WalletConnect is not configured yet.</p>
            )}
            <p>
              Or open <Link to="/wallet">Wallet</Link> first.
            </p>
          </div>
        ) : (
          <>
            <div className="get-burnt__toolbar">
              <p>
                {wallet.kind} · {wallet.address.slice(0, 4)}…{wallet.address.slice(-4)}
                {wallet.snapshot ? ` · ${wallet.snapshot.sol.toFixed(4)} SOL` : ""}
              </p>
              <div className="get-burnt__actions">
                <button type="button" className="syn-button" disabled={loading || busy} onClick={() => void load()}>
                  Refresh
                </button>
                <button type="button" className="syn-button" disabled={loading || busy} onClick={selectDust}>
                  Select dust
                </button>
                <button type="button" className="syn-button" disabled={loading || busy} onClick={clearSelection}>
                  Clear
                </button>
              </div>
            </div>

            {loading ? <p role="status">Scanning token accounts…</p> : null}
            {!loading && !rows.length ? (
              <p role="status">No SPL token accounts found on this wallet.</p>
            ) : null}

            {rows.length ? (
              <ul className="get-burnt__list">
                {rows.map((row) => {
                  const key = row.tokenAccount || row.mint;
                  const protectedMint = isProtectedMint(row.mint);
                  return (
                    <li key={key} className={protectedMint ? "is-protected" : undefined}>
                      <label className="get-burnt__row">
                        <input
                          type="checkbox"
                          checked={selected.has(key)}
                          onChange={() => toggle(key)}
                          disabled={busy}
                        />
                        <span className="get-burnt__meta">
                          <strong>{row.symbol}</strong>
                          <small>{shortMint(row.mint)}</small>
                        </span>
                        <span className="get-burnt__amount">
                          {row.uiAmount > 0 ? row.uiAmount.toPrecision(4) : "Empty · reclaim rent"}
                        </span>
                        {protectedMint ? <span className="get-burnt__warn">Protected</span> : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            <div className="get-burnt__footer">
              <p>
                Selected {selectedRows.length}
                {summary.burnCount ? ` · burn ${summary.burnCount}` : ""}
                {summary.closeOnlyCount ? ` · close ${summary.closeOnlyCount}` : ""}
                {summary.protectedCount ? ` · includes ${summary.protectedCount} protected` : ""}
              </p>
              <button
                type="button"
                className="syn-button get-burnt__burn"
                disabled={busy || !selectedRows.length}
                onClick={() => setConfirmOpen(true)}
              >
                {busy ? "Burning…" : "Get Burnt"}
              </button>
            </div>
          </>
        )}
        {wallet.error ? <p role="alert">{wallet.error}</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {note ? <p role="status">{note}</p> : null}
      </section>

      {confirmOpen ? (
        <div className="get-burnt__modal" role="dialog" aria-modal="true" aria-labelledby="get-burnt-confirm">
          <div className="get-burnt__modal-card">
            <h2 id="get-burnt-confirm">Confirm burn</h2>
            <p>
              This burns selected balances and closes the accounts. Burning is permanent. Your wallet will ask you to
              sign{selectedRows.length > 4 ? " multiple transactions" : ""}.
            </p>
            {summary.protectedCount ? (
              <p role="alert">
                You included {summary.protectedCount} protected mint(s) (USDC/USDT/SYN). Double-check before signing.
              </p>
            ) : null}
            <div className="get-burnt__modal-actions">
              <button type="button" className="syn-button" disabled={busy} onClick={() => setConfirmOpen(false)}>
                Cancel
              </button>
              <button type="button" className="syn-button get-burnt__burn" disabled={busy} onClick={() => void runBurn()}>
                Burn now
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <p className="get-burnt__disclaimer">
        Not financial advice. Get Burnt only submits burn and close-account instructions you approve in your own
        wallet.
      </p>
      <Link to="/" className="detail-back">
        Back to feed
      </Link>
    </div>
  );
}
