import { useEffect, useMemo, useRef, useState } from "react";
import { createPost } from "../services/communityFeed";
import { uploadCommunityMedia } from "../services/communityMedia";

type CoinShape = "circle" | "hex" | "scallop";
type Metal = "chrome" | "gold" | "obsidian" | "plasma";

const METALS: Record<Metal, [string, string, string]> = {
  chrome: ["#d7e7ff", "#6eb6ff", "#1a3a66"],
  gold: ["#fff1c2", "#e0a106", "#6a4a00"],
  obsidian: ["#8b9bb8", "#1a1f33", "#05070f"],
  plasma: ["#e9d5ff", "#a855f7", "#22d3ee"],
};

function drawCoin(
  ctx: CanvasRenderingContext2D,
  size: number,
  opts: {
    shape: CoinShape;
    metal: Metal;
    primary: string;
    secondary: string;
    symbol: string;
    texture: number;
  },
) {
  const c = size / 2;
  const r = size * 0.42;
  const [hi, mid, lo] = METALS[opts.metal];
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  if (opts.shape === "hex") {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const x = c + Math.cos(a) * r;
      const y = c + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (opts.shape === "scallop") {
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16;
      const rr = r * (i % 2 === 0 ? 1 : 0.9);
      const x = c + Math.cos(a) * rr;
      const y = c + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else {
    ctx.arc(c, c, r, 0, Math.PI * 2);
  }

  const g = ctx.createLinearGradient(c - r, c - r, c + r, c + r);
  g.addColorStop(0, opts.primary || hi);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, opts.secondary || lo);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = hi;
  ctx.stroke();

  if (opts.texture > 0) {
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.12 + opts.texture * 0.15;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      ctx.arc(
        c + Math.cos(i) * r * 0.7,
        c + Math.sin(i * 1.7) * r * 0.7,
        4 + (i % 5),
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = i % 2 ? hi : lo;
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.fillStyle = "#02040a";
  ctx.font = `bold ${Math.floor(size * 0.18)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText((opts.symbol || "Σ").slice(0, 4).toUpperCase(), c, c);
  ctx.restore();
}

export function ForgeStudio({
  canPublish,
  onPublished,
  onError,
}: {
  canPublish: boolean;
  onPublished: () => void;
  onError?: (message: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [shape, setShape] = useState<CoinShape>("circle");
  const [metal, setMetal] = useState<Metal>("plasma");
  const [primary, setPrimary] = useState("#38bdf8");
  const [secondary, setSecondary] = useState("#a855f7");
  const [symbol, setSymbol] = useState("TN");
  const [texture, setTexture] = useState(0.4);
  const [busy, setBusy] = useState(false);
  const [contestNote, setContestNote] = useState<string | null>(null);

  const opts = useMemo(
    () => ({ shape, metal, primary, secondary, symbol, texture }),
    [shape, metal, primary, secondary, symbol, texture],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawCoin(ctx, canvas.width, opts);
  }, [opts]);

  const toBlob = (): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const canvas = canvasRef.current;
      if (!canvas) return reject(new Error("Preview missing."));
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not export coin."))), "image/png");
    });

  const download = async () => {
    try {
      const blob = await toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `forge-coin-${symbol || "design"}.png`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Download failed.");
    }
  };

  const publish = async (contest = false) => {
    if (!canPublish) {
      onError?.("Accept guidelines before publishing to The Wire.");
      return;
    }
    setBusy(true);
    try {
      const blob = await toBlob();
      const file = new File([blob], `forge-${Date.now()}.png`, { type: "image/png" });
      const uploaded = await uploadCommunityMedia(file);
      const caption = contest
        ? `Forge contest entry · $${symbol || "COIN"} design (artwork only — not a live token). #Forge #CoinDesign`
        : `Designed in The Forge · $${symbol || "COIN"} (artwork only — designing does not mint or deploy a cryptocurrency). #Forge`;
      await createPost(caption, null, { url: uploaded.url, kind: "image" });
      if (contest) setContestNote("Entered the community design competition on The Wire.");
      onPublished();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not publish design.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cx-forge">
      <p className="cx-muted">
        Coin Design Studio — artwork and branding only. Designing a coin does <strong>not</strong> create, mint, or
        deploy a cryptocurrency.
      </p>
      <div className="cx-forge__stage">
        <div className="cx-forge__preview" aria-hidden>
          <canvas ref={canvasRef} width={512} height={512} className="cx-forge__coin" />
        </div>
        <div className="cx-forge__controls">
          <label>
            Symbol
            <input value={symbol} maxLength={4} onChange={(e) => setSymbol(e.target.value)} />
          </label>
          <label>
            Shape
            <select value={shape} onChange={(e) => setShape(e.target.value as CoinShape)}>
              <option value="circle">Circle</option>
              <option value="hex">Hex</option>
              <option value="scallop">Scallop</option>
            </select>
          </label>
          <label>
            Metal
            <select value={metal} onChange={(e) => setMetal(e.target.value as Metal)}>
              <option value="plasma">Plasma</option>
              <option value="chrome">Chrome</option>
              <option value="gold">Gold</option>
              <option value="obsidian">Obsidian</option>
            </select>
          </label>
          <label>
            Primary
            <input type="color" value={primary} onChange={(e) => setPrimary(e.target.value)} />
          </label>
          <label>
            Accent
            <input type="color" value={secondary} onChange={(e) => setSecondary(e.target.value)} />
          </label>
          <label>
            Texture {Math.round(texture * 100)}%
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={texture}
              onChange={(e) => setTexture(Number(e.target.value))}
            />
          </label>
          <div className="cx-forge__actions">
            <button type="button" className="cx-btn cx-btn--ghost" onClick={() => void download()}>
              Download PNG
            </button>
            <button type="button" className="cx-btn" disabled={busy} onClick={() => void publish(false)}>
              {busy ? "Publishing…" : "Publish to The Wire"}
            </button>
            <button type="button" className="cx-btn cx-btn--ghost" disabled={busy} onClick={() => void publish(true)}>
              Enter competition
            </button>
          </div>
          {contestNote ? <p className="cx-muted">{contestNote}</p> : null}
        </div>
      </div>
    </section>
  );
}
