import { authHeaders } from "../authSession";
import { monitorStreamLevel } from "./audioAnalysis";
import { calibrateNoise } from "./endpointing";
import { matchWakePhrase } from "./wakeWord";

type SpeechRecognitionCtor = new () => WakeSpeechRecognition;

type WakeSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives?: number;
  grammars?: unknown;
  onresult: ((event: WakeSpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  onnomatch?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type WakeSpeechRecognitionResultEvent = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean; length: number }>;
};

function getCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function getGrammarListCtor(): (new () => { addFromString: (src: string, weight?: number) => void }) | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechGrammarList?: new () => { addFromString: (src: string, weight?: number) => void };
    webkitSpeechGrammarList?: new () => { addFromString: (src: string, weight?: number) => void };
  };
  return w.SpeechGrammarList ?? w.webkitSpeechGrammarList ?? null;
}

function recorderSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/aac", "audio/ogg"];
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function transcribeWakeClip(blob: Blob, mimeType: string): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  const res = await fetch("/api/hera/stt", {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ audioBase64, mimeType }),
  });
  const json = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (res.status === 401) {
    throw new Error("Sign in to listen for Hera in this browser.");
  }
  if (!res.ok) {
    throw new Error(json.error || "Wake-word transcription failed.");
  }
  return typeof json.text === "string" ? json.text.trim() : "";
}

export function isWebWakeWordSupported(): boolean {
  return Boolean(getCtor()) || recorderSupported();
}

export type WebWakeWordHandle = {
  stop: () => void;
};

function transcriptsFromEvent(event: WakeSpeechRecognitionResultEvent): string[] {
  const out: string[] = [];
  for (let i = 0; i < event.results.length; i += 1) {
    const result = event.results[i];
    if (!result) continue;
    for (let a = 0; a < result.length; a += 1) {
      const piece = result[a]?.transcript?.trim();
      if (piece) out.push(piece);
    }
  }
  return out;
}

function heraListenLog(event: string, detail?: unknown): void {
  if (detail !== undefined) console.info(`[Hera listen] ${event}`, detail);
  else console.info(`[Hera listen] ${event}`);
}

function browserEngineDead(code: string): boolean {
  return code === "network" || code === "language-not-supported" || code === "service-not-allowed";
}

/**
 * Foreground-only wake-word loop.
 * Prefers the browser speech engine so transcripts stay on the device.
 * If that engine cannot run, short clips are transcribed only to detect “Hera” / “Titan”.
 */
export function startWebWakeWord(opts: {
  onWake: (remainder: string) => void;
  onError?: (message: string) => void;
}): WebWakeWordHandle {
  const Ctor = getCtor();
  if (!Ctor && !recorderSupported()) {
    opts.onError?.("Wake-word listening is not available in this browser.");
    return { stop: () => undefined };
  }

  let stopped = false;
  let recognition: WakeSpeechRecognition | null = null;
  let restartTimer = 0;
  let armed = true;
  let networkFails = 0;
  let usingRecorder = !Ctor;
  let stopRecorder: (() => void) | null = null;

  const fireWake = (remainder: string) => {
    if (!armed || stopped) return;
    armed = false;
    heraListenLog("transcript received", { wake: true, remainder });
    opts.onWake(remainder);
  };

  const stopBrowser = () => {
    window.clearTimeout(restartTimer);
    try {
      recognition?.abort();
    } catch {
      /* ignore */
    }
    recognition = null;
  };

  const startRecorderWake = () => {
    if (stopped || !armed || stopRecorder) return;
    if (!recorderSupported()) {
      opts.onError?.("Wake-word listening is not available in this browser.");
      stopped = true;
      return;
    }
    usingRecorder = true;
    stopBrowser();
    heraListenLog("browser speech unavailable — using clip transcription");

    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    let chunks: Blob[] = [];
    let mimeType = "audio/webm";
    let raf = 0;
    let monitorStop: (() => void) | null = null;
    let recording = false;
    let speechMs = 0;
    let silenceMs = 0;
    let clipMs = 0;
    let last = performance.now();
    let calibratedAt = 0;
    const calibration: number[] = [];
    let thresholds = calibrateNoise([]);
    let busy = false;

    const haltClip = () => {
      recording = false;
      speechMs = 0;
      silenceMs = 0;
      clipMs = 0;
      try {
        if (recorder && recorder.state !== "inactive") recorder.stop();
      } catch {
        /* ignore */
      }
    };

    const finishClip = async () => {
      if (stopped || !armed || busy) return;
      const blob = new Blob(chunks, { type: mimeType });
      chunks = [];
      if (blob.size < 800) return;
      busy = true;
      try {
        const text = await transcribeWakeClip(blob, mimeType);
        if (text) heraListenLog("transcript received", text);
        const match = matchWakePhrase(text);
        if (match.hit) {
          fireWake(match.remainder);
          stopRecorder?.();
          return;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Wake-word transcription failed.";
        heraListenLog("recognition error", { error: message });
        if (/sign in|permission/i.test(message)) {
          opts.onError?.(message);
          stopped = true;
          stopRecorder?.();
          return;
        }
      } finally {
        busy = false;
      }
    };

    const beginClip = () => {
      if (!stream || recording || busy || stopped || !armed) return;
      chunks = [];
      const mime = pickRecorderMime();
      mimeType = mime || "audio/webm";
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 48_000 }) : new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        void finishClip();
      };
      try {
        recorder.start();
        recording = true;
        speechMs = 0;
        silenceMs = 0;
        clipMs = 0;
      } catch {
        recording = false;
      }
    };

    stopRecorder = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      haltClip();
      monitorStop?.();
      monitorStop = null;
      if (stream) {
        for (const track of stream.getTracks()) track.stop();
        stream = null;
      }
      stopRecorder = null;
    };

    void navigator.mediaDevices
      .getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: false,
      })
      .then((next) => {
        if (stopped || !armed) {
          for (const track of next.getTracks()) track.stop();
          return;
        }
        stream = next;
        const monitor = monitorStreamLevel(next);
        monitorStop = monitor.stop;
        const tick = (now: number) => {
          if (stopped || !armed) return;
          const dt = Math.min(80, now - last);
          last = now;
          const level = monitor.getLevel();
          if (calibratedAt < 400) {
            calibratedAt += dt;
            calibration.push(level);
            if (calibratedAt >= 400) thresholds = calibrateNoise(calibration);
            raf = requestAnimationFrame(tick);
            return;
          }
          if (!busy) {
            if (level >= thresholds.speechLevel) {
              speechMs += dt;
              silenceMs = 0;
              if (!recording && speechMs >= 120) beginClip();
            } else if (recording) {
              silenceMs += dt;
            } else {
              speechMs = 0;
            }
            if (recording) {
              clipMs += dt;
              if (silenceMs >= 700 || clipMs >= 2200) haltClip();
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        heraListenLog("microphone started");
      })
      .catch((err: unknown) => {
        const name = err instanceof DOMException ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
          opts.onError?.("Microphone permission is needed to listen for Hera.");
          stopped = true;
          return;
        }
        opts.onError?.("Wake-word listening is not available in this browser.");
        stopped = true;
      });
  };

  const restart = (delay = 180) => {
    if (stopped || !armed || usingRecorder) return;
    window.clearTimeout(restartTimer);
    restartTimer = window.setTimeout(() => {
      if (stopped || !armed || usingRecorder) return;
      heraListenLog("recognition restarted");
      beginBrowser();
    }, delay);
  };

  const beginBrowser = () => {
    if (stopped || !armed || usingRecorder || !Ctor) return;
    try {
      recognition?.abort();
    } catch {
      /* ignore */
    }
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.lang = "en-US";
    const GrammarList = getGrammarListCtor();
    if (GrammarList) {
      try {
        const list = new GrammarList();
        list.addFromString(
          "#JSGF V1.0; grammar wake; public <wake> = hera | nera | titan | hey hera | hey titan | hi hera | hi titan;",
          1,
        );
        rec.grammars = list;
      } catch {
        /* grammar is optional */
      }
    }
    rec.onresult = (event) => {
      if (!armed) return;
      networkFails = 0;
      for (const text of transcriptsFromEvent(event)) {
        if (text) heraListenLog("transcript received", text);
        const match = matchWakePhrase(text);
        if (!match.hit) continue;
        fireWake(match.remainder);
        try {
          rec.stop();
        } catch {
          /* ignore */
        }
        return;
      }
    };
    rec.onerror = (event) => {
      const code = event.error ?? "";
      heraListenLog("recognition error", { error: code });
      if (code === "no-speech" || code === "aborted" || code === "nomatch") {
        restart(code === "no-speech" ? 420 : 240);
        return;
      }
      if (code === "audio-capture") {
        restart(600);
        return;
      }
      if (code === "not-allowed") {
        opts.onError?.("Microphone permission is needed to listen for Hera.");
        stopped = true;
        return;
      }
      if (browserEngineDead(code)) {
        networkFails += 1;
        if (networkFails >= 2 && recorderSupported()) {
          startRecorderWake();
          return;
        }
        restart(900);
        return;
      }
      restart(500);
    };
    rec.onnomatch = () => {
      heraListenLog("recognition error", { error: "nomatch" });
    };
    rec.onend = () => {
      heraListenLog("recognition ended");
      if (!stopped && armed && !usingRecorder) restart();
    };
    recognition = rec;
    try {
      rec.start();
      heraListenLog("microphone started");
    } catch {
      restart(320);
    }
  };

  if (Ctor) beginBrowser();
  else startRecorderWake();

  return {
    stop: () => {
      stopped = true;
      armed = false;
      stopBrowser();
      stopRecorder?.();
    },
  };
}
