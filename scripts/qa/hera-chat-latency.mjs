// Asks Hera real questions through the local backend. Prints status, first-word time and the answer.
const BASE = process.env.BASE || "http://127.0.0.1:5173";
for (const message of ["What is the current price of BONK, and what is its mint address?", "In one sentence, what does SynScan check?", "What is the price of Bitcoin right now?"]) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}/api/titan/chat`, { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ message, history: [] }), signal: AbortSignal.timeout(60_000) });
  let raw = "", first = null;
  const dec = new TextDecoder();
  for await (const chunk of res.body) { raw += dec.decode(chunk, { stream: true }); if (first === null && /"(delta|text|token|content)"/.test(raw)) first = performance.now() - t0; }
  const text = [...raw.matchAll(/^data: (.*)$/gm)].map((m) => { try { const j = JSON.parse(m[1]); return j.delta ?? j.token ?? j.text ?? j.content ?? ""; } catch { return ""; } }).join("");
  console.log(`\nQ: ${message}\nHTTP ${res.status} first text ${first?.toFixed(0)} ms, total ${(performance.now() - t0).toFixed(0)} ms\nA: ${(text || raw).slice(0, 900)}`);
}
