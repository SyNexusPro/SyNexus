import crypto from "node:crypto";
import type { StoredAlchemyActivity } from "./store.js";

/**
 * Normalize Alchemy ADDRESS_ACTIVITY webhook payloads into storage rows.
 * Payload shapes vary slightly by dashboard version; we stay defensive.
 */
export function eventIdForActivity(parts: {
  webhookId: string | null;
  hash: string | null;
  category: string | null;
  uniqueId: string | null;
  from: string | null;
  to: string | null;
  logIndex?: string | null;
}): string {
  if (parts.uniqueId && parts.uniqueId.trim()) {
    return `alchemy:${parts.webhookId || "wh"}:${parts.uniqueId.trim()}`;
  }
  const raw = [
    parts.webhookId || "",
    parts.hash || "",
    parts.category || "",
    parts.from || "",
    parts.to || "",
    parts.logIndex || "",
  ].join("|");
  return `alchemy:${crypto.createHash("sha256").update(raw).digest("hex").slice(0, 40)}`;
}

export function parseAlchemyAddressActivity(
  payload: unknown,
  receivedAt = new Date().toISOString(),
): StoredAlchemyActivity[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const event = (root.event && typeof root.event === "object" ? root.event : root) as Record<
    string,
    unknown
  >;
  const webhookId =
    (typeof root.webhookId === "string" && root.webhookId) ||
    (typeof root.id === "string" && root.id) ||
    (typeof event.webhookId === "string" && event.webhookId) ||
    null;
  const network =
    (typeof event.network === "string" && event.network) ||
    (typeof root.network === "string" && root.network) ||
    null;

  const activities = Array.isArray(event.activity)
    ? event.activity
    : Array.isArray(root.activity)
      ? root.activity
      : [];

  const rows: StoredAlchemyActivity[] = [];
  for (const item of activities) {
    if (!item || typeof item !== "object") continue;
    const a = item as Record<string, unknown>;
    const hash = typeof a.hash === "string" ? a.hash : null;
    const category = typeof a.category === "string" ? a.category : null;
    const from = typeof a.fromAddress === "string" ? a.fromAddress : typeof a.from === "string" ? a.from : null;
    const to = typeof a.toAddress === "string" ? a.toAddress : typeof a.to === "string" ? a.to : null;
    const uniqueId = typeof a.uniqueId === "string" ? a.uniqueId : null;
    const asset = typeof a.asset === "string" ? a.asset : null;
    const value =
      typeof a.value === "number" || typeof a.value === "string" ? String(a.value) : null;
    const blockNum =
      typeof a.blockNum === "string"
        ? a.blockNum
        : typeof a.blockNumber === "string"
          ? a.blockNumber
          : null;
    const watched =
      typeof event.address === "string"
        ? event.address
        : typeof a.address === "string"
          ? a.address
          : null;

    rows.push({
      eventId: eventIdForActivity({
        webhookId,
        hash,
        category,
        uniqueId,
        from,
        to,
        logIndex: typeof a.log === "object" && a.log && typeof (a.log as { index?: unknown }).index === "number"
          ? String((a.log as { index: number }).index)
          : null,
      }),
      webhookId,
      network,
      category,
      fromAddress: from,
      toAddress: to,
      hash,
      asset,
      value,
      blockNum,
      watchedAddress: watched,
      payload: a as Record<string, unknown>,
      receivedAt,
    });
  }

  // Some payloads deliver a single transfer object
  if (!rows.length && (event.hash || root.hash)) {
    const hash = typeof event.hash === "string" ? event.hash : typeof root.hash === "string" ? root.hash : null;
    rows.push({
      eventId: eventIdForActivity({
        webhookId,
        hash,
        category: typeof event.category === "string" ? event.category : null,
        uniqueId: typeof event.uniqueId === "string" ? event.uniqueId : null,
        from: typeof event.fromAddress === "string" ? event.fromAddress : null,
        to: typeof event.toAddress === "string" ? event.toAddress : null,
      }),
      webhookId,
      network,
      category: typeof event.category === "string" ? event.category : null,
      fromAddress: typeof event.fromAddress === "string" ? event.fromAddress : null,
      toAddress: typeof event.toAddress === "string" ? event.toAddress : null,
      hash,
      asset: typeof event.asset === "string" ? event.asset : null,
      value: typeof event.value === "number" || typeof event.value === "string" ? String(event.value) : null,
      blockNum: typeof event.blockNum === "string" ? event.blockNum : null,
      watchedAddress: typeof event.address === "string" ? event.address : null,
      payload: event,
      receivedAt,
    });
  }

  return rows;
}
