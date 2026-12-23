/**
 * Deterministic arithmetic for Hera.
 * Results are computed here. The model is not asked to do the arithmetic.
 */

export type DeterministicResult = {
  expression: string;
  value: string;
};

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  if (Number.isInteger(value)) return String(value);
  const rounded = Number(value.toFixed(8));
  return String(rounded);
}

function parseNumber(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").replace(/\$/g, "").trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function apply(op: string, left: number, right: number): number | null {
  if (op === "+" || op === "plus" || op === "added to") return left + right;
  if (op === "-" || op === "minus") return left - right;
  if (op === "*" || op === "x" || op === "times" || op === "multiplied by") return left * right;
  if (op === "/" || op === "divided by") return right === 0 ? null : left / right;
  return null;
}

export function deterministicCalculation(question: string): DeterministicResult | null {
  const text = question.replace(/\s+/g, " ").trim();
  if (!text) return null;

  const supplyPrice = text.match(
    /(?:circulating\s+)?supply(?:\s+is)?\s+(-?[\d,]+(?:\.\d+)?).{0,40}?price(?:\s+is)?\s+\$?(-?[\d,]+(?:\.\d+)?)/i,
  );
  if (supplyPrice && /\b(market\s+(?:cap|value)|circulating market value|worth)\b/i.test(text)) {
    const supply = parseNumber(supplyPrice[1]);
    const price = parseNumber(supplyPrice[2]);
    if (supply != null && price != null) {
      const value = supply * price;
      return { expression: `${formatNumber(supply)} * ${formatNumber(price)}`, value: formatNumber(Number(value.toFixed(8))) };
    }
  }

  const priceSupply = text.match(
    /(?:trades?\s+at|price(?:\s+is)?)\s+\$?(-?[\d,]+(?:\.\d+)?).{0,60}?(?:circulating\s+)?supply(?:\s+of|\s+is)?\s+(-?[\d,]+(?:\.\d+)?)/i,
  );
  if (priceSupply && /\b(market\s+(?:cap|value)|circulating market value|worth)\b/i.test(text)) {
    const price = parseNumber(priceSupply[1]);
    const supply = parseNumber(priceSupply[2]);
    if (price != null && supply != null) {
      const value = price * supply;
      return { expression: `${formatNumber(price)} * ${formatNumber(supply)}`, value: formatNumber(Number(value.toFixed(8))) };
    }
  }

  const headroom =
    text.match(
      /(\d+(?:\.\d+)?)\s*%\s*(?:hard\s+)?max(?:imum)?\s+exposure.{0,120}?wallet\s+(?:holds|has)\s+\$?([\d,]+(?:\.\d+)?).{0,80}?(?:already\s+has|open(?:\s+paper)?\s+positions?\s+of)\s+\$?([\d,]+(?:\.\d+)?)/i,
    ) ||
    text.match(
      /wallet\s+(?:holds|has)\s+\$?([\d,]+(?:\.\d+)?).{0,60}?(?:with|and)\s+\$?([\d,]+(?:\.\d+)?)\s+(?:SOL\s+|USD\s+)?open.{0,80}?(\d+(?:\.\d+)?)\s*%\s*(?:hard\s+)?(?:cap|max)/i,
    );
  if (headroom && /\b(additional|remaining|headroom|may open|can open)\b/i.test(text)) {
    const isWalletFirst = /^wallet/i.test(headroom[0]);
    const pct = parseNumber(isWalletFirst ? headroom[3] : headroom[1]);
    const wallet = parseNumber(isWalletFirst ? headroom[1] : headroom[2]);
    const open = parseNumber(isWalletFirst ? headroom[2] : headroom[3]);
    if (pct != null && wallet != null && open != null && pct >= 0 && pct <= 100 && wallet >= 0 && open >= 0) {
      const remaining = Math.max(0, Number(((wallet * pct) / 100 - open).toFixed(8)));
      return { expression: `max(0, ${formatNumber(wallet)} * ${formatNumber(pct)}% - ${formatNumber(open)})`, value: formatNumber(remaining) };
    }
  }

  const trailFloor = text.match(
    /retains?\s+(\d+(?:\.\d+)?)\s*%\s+of\s+peak.{0,120}?reaches?\s+\+?(\d+(?:\.\d+)?)\s*%/i,
  );
  if (trailFloor && /\b(floor|protected|protect|trailing)\b/i.test(text)) {
    const retainPct = parseNumber(trailFloor[1]);
    const peakPct = parseNumber(trailFloor[2]);
    if (retainPct != null && peakPct != null) {
      const floor = Number(((peakPct * retainPct) / 100).toFixed(8));
      return { expression: `${formatNumber(peakPct)}% * ${formatNumber(retainPct)}%`, value: formatNumber(floor) };
    }
  }

  const stopTrigger = text.match(
    /(?:opens?|entry|entered)\s+at\s+\$?([\d,]+(?:\.\d+)?).{0,80}?(\d+(?:\.\d+)?)\s*%\s*stop(?:-|\s+)?loss/i,
  );
  if (stopTrigger && /\b(price|trigger|stop)\b/i.test(text)) {
    const entry = parseNumber(stopTrigger[1]);
    const stopPct = parseNumber(stopTrigger[2]);
    if (entry != null && stopPct != null && entry > 0 && stopPct >= 0 && stopPct < 100) {
      const trigger = Number((entry * (1 - stopPct / 100)).toFixed(8));
      return { expression: `${formatNumber(entry)} * (1 - ${formatNumber(stopPct)}%)`, value: formatNumber(trigger) };
    }
  }

  const word = text.match(
    /(-?[\d,]+(?:\.\d+)?)\s+(multiplied by|times|divided by|plus|minus|added to)\s+(-?[\d,]+(?:\.\d+)?)/i,
  );
  if (word) {
    const left = parseNumber(word[1]);
    const right = parseNumber(word[3]);
    const result = left != null && right != null ? apply(word[2].toLowerCase(), left, right) : null;
    if (result != null) return { expression: `${formatNumber(left!)} ${word[2].toLowerCase()} ${formatNumber(right!)}`, value: formatNumber(result) };
  }

  const divided = text.match(/what is\s+(-?[\d,]+(?:\.\d+)?)\s+divided by\s+(-?[\d,]+(?:\.\d+)?)/i);
  if (divided) {
    const left = parseNumber(divided[1]);
    const right = parseNumber(divided[2]);
    if (left != null && right != null && right !== 0) {
      return { expression: `${formatNumber(left)} / ${formatNumber(right)}`, value: formatNumber(left / right) };
    }
  }

  const symbol = text.match(/(?:what is|calculate|compute)\s+(-?[\d,]+(?:\.\d+)?)\s*([+\-*/x])\s*(-?[\d,]+(?:\.\d+)?)/i);
  if (symbol) {
    const left = parseNumber(symbol[1]);
    const right = parseNumber(symbol[3]);
    const op = symbol[2] === "x" ? "*" : symbol[2];
    const result = left != null && right != null ? apply(op, left, right) : null;
    if (result != null) return { expression: `${formatNumber(left!)} ${op} ${formatNumber(right!)}`, value: formatNumber(result) };
  }

  const percent = text.match(/(-?[\d,]+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(-?[\d,]+(?:\.\d+)?)/i);
  if (percent) {
    const left = parseNumber(percent[1]);
    const right = parseNumber(percent[2]);
    if (left != null && right != null) {
      return { expression: `${formatNumber(left)}% of ${formatNumber(right)}`, value: formatNumber((left / 100) * right) };
    }
  }

  return null;
}

export function formatDeterministicCalculation(question: string): string | null {
  const result = deterministicCalculation(question);
  if (!result) return null;
  return `DETERMINISTIC CALCULATION: ${result.expression} = ${result.value}. Use this computed result. Do not recompute it differently.`;
}
