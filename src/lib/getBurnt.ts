import {
  createBurnCheckedInstruction,
  createCloseAccountInstruction,
} from "@solana/spl-token";
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { SYN_MINT } from "../config/synToken";
import {
  getSolanaConnection,
  type SolanaWalletProvider,
  type WalletTokenBalance,
  walletSignAndSend,
} from "./solanaWallet";
import { JUPITER_SOL_MINT } from "./solanaTradeLinks";

/** Keep-list — never auto-select; warn if user forces burn. */
const PROTECTED_MINTS = new Set(
  [
    JUPITER_SOL_MINT,
    SYN_MINT,
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  ].map((m) => m.trim()),
);

const MAX_ACCOUNTS_PER_TX = 4;

export function isProtectedMint(mint: string): boolean {
  return PROTECTED_MINTS.has(mint);
}

export function isDustCandidate(row: WalletTokenBalance): boolean {
  if (isProtectedMint(row.mint)) return false;
  if (row.uiAmount <= 0) return true;
  return row.uiAmount > 0 && row.uiAmount < 1;
}

export function summarizeBurnSelection(rows: WalletTokenBalance[]): {
  burnCount: number;
  closeOnlyCount: number;
  protectedCount: number;
} {
  let burnCount = 0;
  let closeOnlyCount = 0;
  let protectedCount = 0;
  for (const row of rows) {
    if (isProtectedMint(row.mint)) protectedCount += 1;
    if (row.uiAmount > 0) burnCount += 1;
    else closeOnlyCount += 1;
  }
  return { burnCount, closeOnlyCount, protectedCount };
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function buildBurnAndCloseTransactions(
  ownerAddress: string,
  rows: WalletTokenBalance[],
): Promise<VersionedTransaction[]> {
  if (!rows.length) return [];
  const connection = getSolanaConnection();
  const owner = new PublicKey(ownerAddress);
  const batches = chunk(rows, MAX_ACCOUNTS_PER_TX);
  const txs: VersionedTransaction[] = [];

  for (const batch of batches) {
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const ixs = [];
    for (const row of batch) {
      if (!row.tokenAccount || !row.programId) {
        throw new Error(`Missing token account for ${row.mint}`);
      }
      const account = new PublicKey(row.tokenAccount);
      const mint = new PublicKey(row.mint);
      const programId = new PublicKey(row.programId);
      const raw = BigInt(row.raw || "0");
      if (raw > 0n) {
        ixs.push(
          createBurnCheckedInstruction(
            account,
            mint,
            owner,
            raw,
            row.decimals,
            [],
            programId,
          ),
        );
      }
      ixs.push(createCloseAccountInstruction(account, owner, owner, [], programId));
    }
    const message = new TransactionMessage({
      payerKey: owner,
      recentBlockhash: blockhash,
      instructions: ixs,
    }).compileToV0Message();
    txs.push(new VersionedTransaction(message));
  }
  return txs;
}

function txToBase64(tx: VersionedTransaction): string {
  const bytes = tx.serialize();
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function burnAndCloseSelected(options: {
  ownerAddress: string;
  provider: SolanaWalletProvider;
  rows: WalletTokenBalance[];
  onProgress?: (done: number, total: number, signature: string) => void;
}): Promise<string[]> {
  const txs = await buildBurnAndCloseTransactions(options.ownerAddress, options.rows);
  const signatures: string[] = [];
  for (let i = 0; i < txs.length; i += 1) {
    const sig = await walletSignAndSend(options.provider, txToBase64(txs[i]!));
    signatures.push(sig);
    options.onProgress?.(i + 1, txs.length, sig);
  }
  return signatures;
}
