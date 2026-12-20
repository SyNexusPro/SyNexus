import { useRef, useState, type ChangeEvent } from "react";
import { createPost } from "../services/communityFeed";
import { uploadCommunityMedia } from "../services/communityMedia";

type LensFilter =
  | "none"
  | "holo"
  | "cyber"
  | "uv"
  | "titan"
  | "crypto";

const FILTERS: { id: LensFilter; label: string; css: string }[] = [
  { id: "none", label: "Clean", css: "none" },
  { id: "holo", label: "Holographic", css: "contrast(1.15) saturate(1.35) hue-rotate(18deg)" },
  { id: "cyber", label: "Cyberpunk", css: "contrast(1.25) saturate(1.6) hue-rotate(-20deg) brightness(0.95)" },
  { id: "uv", label: "Ultraviolet", css: "contrast(1.2) saturate(1.4) hue-rotate(260deg)" },
  { id: "titan", label: "Titan", css: "contrast(1.18) sepia(0.15) saturate(1.3) hue-rotate(190deg)" },
  { id: "crypto", label: "Crypto overlay", css: "contrast(1.1) saturate(1.25) brightness(1.05)" },
];

function applyFilter(
  source: HTMLImageElement | HTMLVideoElement,
  filter: LensFilter,
  overlay: boolean,
): Promise<Blob> {
  const w = "videoWidth" in source ? source.videoWidth || 720 : source.naturalWidth;
  const h = "videoHeight" in source ? source.videoHeight || 720 : source.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(1280, w || 720);
  canvas.height = Math.round((canvas.width / (w || 720)) * (h || 720));
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas unavailable."));
  const preset = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
  ctx.filter = preset.css;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (overlay || filter === "crypto" || filter === "holo") {
    ctx.filter = "none";
    ctx.fillStyle = "rgba(139, 0, 255, 0.28)";
    ctx.fillRect(0, canvas.height * 0.78, canvas.width, canvas.height * 0.22);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `bold ${Math.max(16, Math.floor(canvas.width * 0.035))}px system-ui`;
    ctx.fillText("TITAN LENS · SYNEXUS", 16, canvas.height - 18);
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Export failed."))), "image/jpeg", 0.92);
  });
}

export function TitanLens({
  canPublish,
  onPublished,
  onError,
}: {
  canPublish: boolean;
  onPublished: () => void;
  onError?: (message: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [filter, setFilter] = useState<LensFilter>("holo");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [busy, setBusy] = useState(false);

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraOn(true);
      }
    } catch {
      onError?.("Camera permission denied or unavailable. You can still upload a photo.");
    }
  };

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    stopCamera();
  };

  const publish = async () => {
    if (!canPublish) {
      onError?.("Accept guidelines before sharing.");
      return;
    }
    setBusy(true);
    try {
      let blob: Blob;
      if (cameraOn && videoRef.current) {
        blob = await applyFilter(videoRef.current, filter, true);
      } else if (imgRef.current && previewUrl) {
        blob = await applyFilter(imgRef.current, filter, true);
      } else {
        throw new Error("Capture or upload a frame first.");
      }
      const file = new File([blob], `lens-${Date.now()}.jpg`, { type: "image/jpeg" });
      const uploaded = await uploadCommunityMedia(file);
      await createPost(
        `Shot with Titan Lens · ${FILTERS.find((f) => f.id === filter)?.label ?? "filter"} #TitanLens`,
        null,
        { url: uploaded.url, kind: "image" },
      );
      onPublished();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not share Lens shot.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cx-lens">
      <p className="cx-muted">
        Futuristic filters for The Wire — holographic, cyberpunk, Titan, and crypto overlays. Original visual content
        only.
      </p>
      <div className="cx-lens__stage">
        {previewUrl ? (
          <img
            ref={imgRef}
            src={previewUrl}
            alt=""
            className="cx-lens__frame"
            style={{ filter: FILTERS.find((f) => f.id === filter)?.css }}
          />
        ) : (
          <video ref={videoRef} className="cx-lens__frame" playsInline muted style={{ filter: FILTERS.find((f) => f.id === filter)?.css }} />
        )}
      </div>
      <div className="cx-lens__filters">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={filter === f.id ? "is-on" : undefined}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="cx-forge__actions">
        <button type="button" className="cx-btn cx-btn--ghost" onClick={() => void (cameraOn ? stopCamera() : startCamera())}>
          {cameraOn ? "Stop camera" : "Open camera"}
        </button>
        <label className="cx-btn cx-btn--ghost">
          Upload
          <input type="file" accept="image/*" hidden onChange={onFile} />
        </label>
        <button type="button" className="cx-btn" disabled={busy} onClick={() => void publish()}>
          {busy ? "Sharing…" : "Share to The Wire"}
        </button>
      </div>
    </section>
  );
}
