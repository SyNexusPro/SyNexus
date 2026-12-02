/**
 * Build a SOL transfer for the connected external wallet to approve.
 * SyNexus never signs — the user's wallet must approve every send.
 */
import {
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { getSolanaConnection, type SolanaWalletProvider, walletSignAndSend } from "../solanaWallet";

function txToBase64(tx: VersionedTransaction): string {
  const bytes = tx.serialize();
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function sendSolViaExternalWallet(options: {
  fromAddress: string;
  toAddress: string;
  solAmount: number;
  provider: SolanaWalletProvider;
}): Promise<string> {
  const { fromAddress, toAddress, solAmount, provider } = options;
  if (!Number.isFinite(solAmount) || solAmount <= 0) {
    throw new Error("Enter a valid SOL amount.");
  }
  const from = new PublicKey(fromAddress.trim());
  const to = new PublicKey(toAddress.trim());
  const lamports = Math.round(solAmount * LAMPORTS_PER_SOL);
  if (lamports <= 0) throw new Error("Amount too small.");

  const connection = getSolanaConnection();
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({
    payerKey: from,
    recentBlockhash: blockhash,
    instructions: [
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports,
      }),
    ],
  }).compileToV0Message();

  const tx = new VersionedTransaction(message);
  return walletSignAndSend(provider, txToBase64(tx));
}
