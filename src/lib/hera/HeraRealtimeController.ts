import type { ConversationTurn } from "../oracleSupremeConversation";
import type { HeraConversationState, HeraResponse } from "./types";
import { heraFaceController } from "./HeraFaceController";
import { rmsFromTimeDomain } from "./audioAnalysis";
import { fetchHeraLaunchWatch, fetchHeraLiveToken } from "./liveIntel";
import { hostTimeZone } from "./formatLiveStamp";
import { SYN_MINT, SYN_SYMBOL } from "../../config/synToken";
import { authHeaders } from "../authSession";
import { HERA_VOICE_INSTRUCTIONS } from "./heraPrompt";
import { getHeraVoicePreference } from "./heraVoicePreference";
import { liveQuietForTranscript, vadEagernessForPatience } from "./endpointing";
import { getHeraPatience } from "./heraPatiencePreference";
import { ICE_CAP_MS, ICE_EARLY_MS, MOUTH_FOLLOW, turnLatencyMs } from "./turnTiming";
import { voiceLookupForTranscript } from "./voiceLookup";

function heraLog(message: string, extra?: unknown): void {
  if (extra !== undefined) console.info(`[HERA] ${message}`, extra);
  else console.info(`[HERA] ${message}`);
}

function heraError(message: string, extra?: unknown): void {
  if (extra !== undefined) console.error(`[HERA] ${message}`, extra);
  else console.error(`[HERA] ${message}`);
}

export type HeraRealtimeEvents = {
  onState?: (state: HeraConversationState) => void;
  onMouthOpen?: (amount: number) => void;
  onUserTurn?: (text: string) => void;
  onAssistantTurn?: (response: HeraResponse) => void;
  onError?: (message: string) => void;
  onUnavailable?: () => void;
  onUserSpeaking?: (speaking: boolean) => void;
  onTranscript?: (text: string) => void;
};

type TokenPayload = {
  mode?: string;
  value?: string;
  client_secret?: { value?: string };
  model?: string;
  voice?: string;
  error?: string;
  session?: { id?: string };
  transport?: { type?: string; sdp?: string };
};

type RealtimeEvent = {
  type?: string;
  event_id?: string;
  response_id?: string;
  delta?: string;
  transcript?: string;
  text?: string;
  content?: string;
  session?: { id?: string };
  response?: {
    id?: string;
    output?: Array<{ content?: Array<{ transcript?: string; text?: string }> }>;
  };
  error?: { message?: string } | string;
  name?: string;
  call_id?: string;
  arguments?: string;
  item?: { type?: string; name?: string; call_id?: string; arguments?: string };
  delegation?: { id?: string; target?: string };
};

type StartOpts = {
  history?: ConversationTurn[];
  seedText?: string;
  contextNote?: string;
};

function isFatalSessionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /not configured|501|401|sign in|sign_in_required|unauthorized|incorrect api key|invalid_api_key/i.test(
    message,
  );
}

function isMicPermissionError(err: unknown): boolean {
  const name = err && typeof err === "object" && "name" in err ? String((err as { name: string }).name) : "";
  const message = err instanceof Error ? err.message : String(err);
  return name === "NotAllowedError" || name === "NotFoundError" || /permission|not allowed|denied/i.test(message);
}

function eventText(data: RealtimeEvent): string {
  return (data.transcript || data.text || data.delta || "").trim();
}

function newId(): string {
  return `hera_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Single owner of Hera's live conversation: mic, WebRTC, audio out, state, transcripts.
 * Face rendering stays separate and only reads state + mouth amplitude.
 */
export class HeraRealtimeController {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private mic: MediaStream | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array | null = null;
  private audioCtx: AudioContext | null = null;
  private levelRaf = 0;
  private generation = 0;
  private enabled = false;
  private connecting = false;
  /** Coalesce concurrent start()/armListening() into one openCall while connecting. */
  private openCallPromise: Promise<boolean> | null = null;
  private reconnectTimer = 0;
  private reconnectAttempts = 0;
  private sessionMarkAt = 0;
  private micActiveAt = 0;
  private transportReadyAt = 0;
  private state: HeraConversationState = "idle";
  private mouthOpen = 0;
  private lastUiLevelAt = 0;
  private userPartial = "";
  private lastUserUtterance = "";
  private activeResponse: HeraResponse | null = null;
  private committedResponseIds = new Set<string>();
  private listeners = new Set<HeraRealtimeEvents>();
  private pendingHistory: ConversationTurn[] = [];
  private pendingSeed = "";
  private pendingContext = "";
  private outputLive = false;
  private audioUnlocked = false;
  private muted = false;
  private userSpeaking = false;
  private transcript = "";
  private speakerGain: GainNode | null = null;
  private remoteRoutedToCtx = false;
  private protocol: "live" | "realtime" = "live";
  private livePrimed = false;
  private liveUserTimer = 0;
  private liveOutputTimer = 0;
  private pendingTyped: string[] = [];
  private warmedHeaders: HeadersInit | null = null;
  private speechStoppedAt = 0;
  private loggedThisTurn = false;
  private toolRunning = false;
  private handledCalls = new Set<string>();
  /** Ignore barge-in briefly after she starts/stops so mic echo of her own voice cannot mute her again. */
  private ignoreBargeUntil = 0;
  private onlineHandler: (() => void) | null = null;

  get conversationState(): HeraConversationState {
    return this.state;
  }

  getMouthOpen(): number {
    return this.mouthOpen;
  }

  get connected(): boolean {
    return this.dc?.readyState === "open" && this.pc?.connectionState !== "closed";
  }

  get listening(): boolean {
    return this.enabled && !this.muted && (this.state === "listening" || this.state === "interrupted" || this.state === "thinking");
  }

  isUserSpeaking(): boolean {
    return this.userSpeaking;
  }

  isHeraSpeaking(): boolean {
    return this.outputLive || this.state === "speaking";
  }

  getTranscript(): string {
    return this.transcript;
  }

  isMuted(): boolean {
    return this.muted;
  }

  subscribe(listener: HeraRealtimeEvents): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Start (or keep) the live session. Safe to call from wake-word later. */
  async start(opts?: StartOpts): Promise<boolean> {
    this.enabled = true;
    this.pendingHistory = opts?.history ?? this.pendingHistory;
    this.pendingSeed = opts?.seedText?.trim() || this.pendingSeed;
    this.pendingContext = opts?.contextNote?.trim() || this.pendingContext;
    if (this.dc?.readyState === "open" && this.pc) {
      heraLog("realtime connected (warm reuse)");
      this.applyMute();
      this.notifyLiveVoiceActive(true);
      if (this.state === "idle" || this.state === "connecting" || this.state === "error") {
        this.setState("listening");
      }
      return true;
    }
    if (this.connecting && this.openCallPromise) {
      heraLog("realtime connect coalesced");
      return this.openCallPromise;
    }
    if (this.pc) this.teardownPeer();
    this.openCallPromise = this.openCall().finally(() => {
      this.openCallPromise = null;
    });
    return this.openCallPromise;
  }

  connect(opts?: StartOpts): Promise<boolean> {
    return this.start(opts);
  }

  disconnect(): void {
    this.stop();
  }

  startListening(): void {
    this.setMuted(false);
    this.armListening();
  }

  stopListening(): void {
    this.setMuted(true);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMute();
    if (!muted && this.enabled && this.dc?.readyState === "open" && this.state === "idle") {
      this.setState("listening");
    }
  }

  /** Wake-word / UI activation: enter LISTENING without minting a new session. */
  armListening(): void {
    this.enabled = true;
    if (this.dc?.readyState === "open") {
      this.setState("listening");
      return;
    }
    void this.start();
  }

  stop(): void {
    this.enabled = false;
    this.cleanup("idle");
  }

  /** Voice is fixed when the session starts, so a new voice needs a new session. */
  restartSession(): Promise<boolean> {
    if (!this.enabled) return Promise.resolve(false);
    this.reconnectAttempts = 0;
    this.cleanup("connecting");
    this.enabled = true;
    return this.openCall();
  }

  interrupt(): void {
    if (this.state !== "speaking" && !this.outputLive) return;
    heraLog("assistant interrupted");
    this.clearLiveTimers();
    this.outputLive = false;
    this.finishResponse(true);
    this.muteRemote(true);
    // Echo of her own cut-off audio must not immediately re-trigger barge-in → permanent mute.
    this.ignoreBargeUntil = performance.now() + 750;
    if (this.protocol === "realtime") {
      this.send({ type: "response.cancel" });
      this.send({ type: "output_audio_buffer.clear" });
    } else if (this.protocol === "live" && this.canSend()) {
      // Drop unfinished Live output so the next ask is not a restart of the interrupted sentence.
      this.liveAppend(
        "session.thinking.append",
        "Operator interrupted with real words. Drop the unfinished answer completely. Answer only the new ask. Do not apologize at length or finish the old sentence.",
      );
      this.liveAppend(
        "session.commentary.append",
        "Speak the new answer out loud now. First sentence answers the new ask. No warm-up. Do not restart or finish the interrupted sentence.",
      );
    }
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    this.setState("interrupted");
    this.setMouth(0);
    window.setTimeout(() => {
      if (this.enabled && this.state === "interrupted") this.setState("listening");
    }, 120);
  }

  sendText(text: string): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    heraLog("user typed", trimmed);
    this.emit("onUserTurn", trimmed);
    this.transcript = trimmed;
    this.emit("onTranscript", trimmed);
    this.setState("thinking");
    if (!this.canSend()) {
      this.pendingTyped.push(trimmed);
      return this.enabled;
    }
    return this.dispatchUserText(trimmed);
  }

  private dispatchUserText(trimmed: string): boolean {
    if (this.protocol === "live") {
      this.liveAppend(
        "session.thinking.append",
        `The operator typed this message (their current turn, verbatim): ${trimmed}`,
      );
      this.liveAppend(
        "session.commentary.append",
        "Answer that typed message now in one spoken reply. First sentence is the answer. No warm-up. Do not read this cue or the word typed aloud.",
      );
      return true;
    }
    const created = this.send({
      type: "conversation.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: trimmed }],
      },
    });
    const asked = this.send({ type: "response.create" });
    return created && asked;
  }

  private flushPendingTyped(): void {
    if (!this.canSend() || !this.pendingTyped.length) return;
    const queued = this.pendingTyped.splice(0);
    for (const text of queued) this.dispatchUserText(text);
  }

  private async openCall(): Promise<boolean> {
    const gen = ++this.generation;
    this.connecting = true;
    this.sessionMarkAt = performance.now();
    this.micActiveAt = 0;
    this.transportReadyAt = 0;
    this.setState("connecting");
    heraLog("realtime connecting");
    // Wake recognizer fights the WebRTC mic and chirps on every restart — park it first.
    this.notifyLiveVoiceActive(true);
    // Warm auth + unlock speaker while the mic prompt runs — cuts serial wait on cold open.
    const headersWarm = authHeaders({ "Content-Type": "application/json" })
      .then((headers) => {
        this.warmedHeaders = headers;
        return headers;
      })
      .catch(() => null);
    const unlockWarm = this.unlockAudio();
    try {
      heraLog("microphone requested");
      const micStarted = performance.now();
      // Do NOT gate the mic on speaker unlock / auth warm-up: on Android
      // WebView an AudioContext resume can take >1s, and Promise.all made
      // every connect pay it before capture started (measured 1.8s warm /
      // 3.5s cold vs ~270ms for a raw getUserMedia). Both warm-ups keep
      // running in the background; warmedHeaders is read later if ready.
      void unlockWarm;
      void headersWarm;
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
      if (this.generation !== gen) {
        for (const track of mic.getTracks()) track.stop();
        return false;
      }
      this.mic = mic;
      this.micActiveAt = performance.now();
      this.applyMute();
      const micTrack = mic.getAudioTracks()[0];
      heraLog(
        "microphone active",
        `${micTrack?.label || micTrack?.id || "mic"} · ${Math.round(this.micActiveAt - micStarted)}ms`,
      );
      micTrack?.addEventListener("ended", () => heraError("microphone track ended"));
      micTrack?.addEventListener("mute", () => heraError("microphone track muted"));

      const pc = new RTCPeerConnection();
      this.pc = pc;
      pc.addEventListener("connectionstatechange", () => {
        heraLog("realtime connectionState", pc.connectionState);
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          heraError("WebRTC connection", pc.connectionState);
          this.scheduleReconnect();
        }
      });
      pc.addEventListener("iceconnectionstatechange", () => {
        if (pc.iceConnectionState === "failed") {
          heraError("ICE failed");
          this.scheduleReconnect();
        }
      });
      if (micTrack) pc.addTrack(micTrack, mic);

      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioEl.setAttribute("playsinline", "true");
      audioEl.setAttribute("webkit-playsinline", "true");
      audioEl.style.display = "none";
      document.body.appendChild(audioEl);
      this.audioEl = audioEl;
      pc.addEventListener("track", (event) => {
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        audioEl.srcObject = stream;
        heraLog("audio playback started");
        void audioEl.play().then(() => {
          this.attachOutgoingAnalyser(stream, false);
        }).catch((err) => {
          heraError("audio.play", err);
          this.attachOutgoingAnalyser(stream, true);
        });
      });

      const dc = pc.createDataChannel("oai-events");
      this.dc = dc;
      dc.addEventListener("open", () => {
        heraLog("realtime data channel open");
        if (this.protocol === "realtime") this.onTransportReady();
      });
      dc.addEventListener("close", () => heraError("data channel closed"));
      dc.addEventListener("error", (event) => heraError("data channel", event));
      dc.addEventListener("message", (event) => this.onServerEvent(event.data));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.waitForIce(pc);
      const localSdp = pc.localDescription?.sdp || offer.sdp || "";
      if (!localSdp) throw new Error("Missing local SDP offer");
      const session = await this.createServerSession(localSdp);
      if (this.generation !== gen) return false;
      this.protocol = session.mode;
      const answerSdp = session.sdp.includes("\r\n") ? session.sdp : session.sdp.replace(/\n/g, "\r\n");
      heraLog("answer sdp", `${answerSdp.length} chars`);
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp.endsWith("\n") ? answerSdp : `${answerSdp}\r\n` });
      heraLog(
        "voice session",
        `${this.protocol} · ${session.model ?? "default model"} · voice ${session.voice ?? "default"}`,
      );
      window.setTimeout(() => {
        if (this.generation === gen && this.state === "connecting") {
          heraError("data channel timeout");
          this.scheduleReconnect();
        }
      }, 12000);
      return true;
    } catch (err) {
      const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      heraError("connection failure", detail);
      this.connecting = false;
      if (isMicPermissionError(err) || isFatalSessionError(err)) {
        this.failPermanent();
        return false;
      }
      this.scheduleReconnect();
      return false;
    }
  }

  private async unlockAudio(): Promise<void> {
    if (this.audioUnlocked) return;
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctor();
      if (ctx.state === "suspended") await ctx.resume();
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start();
      await ctx.close();
      this.audioUnlocked = true;
    } catch (err) {
      heraError("audio unlock", err);
    }
  }

  /** Waits for ICE gathering so the server receives a usable offer. Leaves early once a candidate exists. */
  private async waitForIce(pc: RTCPeerConnection): Promise<void> {
    if (pc.iceGatheringState === "complete") return;
    await new Promise<void>((resolve) => {
      let settled = false;
      let sawAny = false;
      let sawReflexive = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        pc.removeEventListener("icegatheringstatechange", onGather);
        pc.removeEventListener("icecandidate", onCandidate);
        window.clearTimeout(early);
        window.clearTimeout(cap);
        resolve();
      };
      const onGather = () => {
        if (pc.iceGatheringState === "complete") finish();
      };
      const onCandidate = (event: RTCPeerConnectionIceEvent) => {
        if (!event.candidate) return;
        sawAny = true;
        const kind = event.candidate.type;
        if (kind === "srflx" || kind === "relay") {
          sawReflexive = true;
          // Reflexive/relay is enough for OpenAI WebRTC — do not wait for every local interface.
          finish();
        }
      };
      const early = window.setTimeout(() => {
        if (sawAny || sawReflexive) finish();
      }, ICE_EARLY_MS);
      const cap = window.setTimeout(finish, ICE_CAP_MS);
      pc.addEventListener("icegatheringstatechange", onGather);
      pc.addEventListener("icecandidate", onCandidate);
      onGather();
    });
  }

  /**
   * Server exchanges our offer for an answer. GPT-Live-1, with Marin, is tried
   * first. The existing Realtime session answers if Live cannot start.
   */
  private async createServerSession(
    offerSdp: string,
  ): Promise<{ mode: "live" | "realtime"; sdp: string; model?: string; voice?: string }> {
    const headers =
      this.warmedHeaders || (await authHeaders({ "Content-Type": "application/json" }));
    this.warmedHeaders = null;
    const body = JSON.stringify({
      sdp: offerSdp,
      voice: getHeraVoicePreference() ?? "marin",
      patience: getHeraPatience(),
    });
    // Both routes share one handler — call once to avoid a serial double-hop on cold open.
    const res = await fetch("/api/hera/session", { method: "POST", headers, body });
    const json = (await res.json()) as TokenPayload;
    if (!res.ok) {
      if (json.error === "sign_in_required") throw new Error("Sign in to talk to Hera.");
      if (json.error === "rate_limited") throw new Error("Hera voice is busy. Try again in a bit.");
      throw new Error(json.error || `session HTTP ${res.status}`);
    }
    const answer = json.transport?.sdp?.trim() || "";
    if (!answer) throw new Error("no SDP answer from voice session");
    return {
      mode: json.mode === "realtime" ? "realtime" : "live",
      sdp: answer,
      model: json.model,
      voice: json.voice,
    };
  }

  /** Transport is usable: Realtime on data-channel open, Live on `session.started`. */
  private onTransportReady(): void {
    this.connecting = false;
    this.reconnectAttempts = 0;
    this.transportReadyAt = performance.now();
    this.emit("onError", "");
    this.setState("listening");
    this.notifyLiveVoiceActive(true);
    const micMs = this.micActiveAt ? Math.round(this.micActiveAt - this.sessionMarkAt) : null;
    const readyMs = Math.round(this.transportReadyAt - this.sessionMarkAt);
    heraLog("realtime connected", `mic=${micMs ?? "n/a"}ms · transport=${readyMs}ms`);
    void this.primeConversation();
  }

  /** Companion bridge: stop Android wake SpeechRecognizer while live WebRTC owns the mic. */
  private notifyLiveVoiceActive(active: boolean): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent(active ? "titan-hera-live-connecting" : "titan-hera-live-idle", {
        detail: { active },
      }),
    );
  }

  /** GPT-Live context injection. `delegation_id: null` is session-wide. */
  private liveAppend(
    type: "session.instructions.append" | "session.thinking.append" | "session.commentary.append",
    content: string,
    delegationId: string | null = null,
  ): void {
    const text = content.trim();
    if (!text && !delegationId) return;
    const companion = typeof document !== "undefined" && document.documentElement.classList.contains("hera-companion");
    const limit = type === "session.commentary.append" ? 1500 : companion ? 900 : 1800;
    this.send({ type, event_id: newId(), delegation_id: delegationId, content: text.slice(0, limit) });
  }

  private async primeConversation(): Promise<void> {
    if (this.livePrimed && this.protocol === "live") return;
    this.livePrimed = true;
    if (this.protocol === "live") {
      this.liveAppend("session.instructions.append", HERA_VOICE_INSTRUCTIONS);
      this.liveAppend(
        "session.instructions.append",
        "Answer-first: first spoken sentence answers their exact ask. No warm-up, filler, context recap, or tool narration. Stay silent while a tool runs, then answer.",
      );
    } else {
      // Do NOT send `instructions` or `tools` here — the server already injected the
      // authoritative persona, owner charter/tools, and synchronized memory when minting
      // the session. Only sync local VAD patience preference.
      this.send({
        type: "session.update",
        session: {
          type: "realtime",
          audio: {
            input: {
              noise_reduction: { type: "near_field" },
              turn_detection: {
                type: "semantic_vad",
                eagerness: vadEagernessForPatience(getHeraPatience()),
                create_response: true,
                interrupt_response: true,
              },
            },
          },
        },
      });
    }
    // Speak / listen first — do not block the first turn on market/brief network fetches.
    const history = this.pendingHistory.filter((item) => item.text.trim()).slice(-16);
    const pendingContext = this.pendingContext.trim();
    if (this.protocol === "live") {
      if (pendingContext) {
        this.liveAppend(
          "session.thinking.append",
          `Silent reference only — never read, summarize, or warm up from this before answering: ${pendingContext}`,
        );
      }
      if (history.length) {
        const recap = history
          .map((turn) => `${turn.role === "oracle" ? "Hera" : "Operator"}: ${turn.text}`)
          .join(" | ");
        this.liveAppend(
          "session.thinking.append",
          `Earlier conversation (silent reference only; answer the latest ask first): ${recap}`,
        );
      }
    } else {
      if (pendingContext) {
        this.send({
          type: "conversation.item.create",
          item: {
            type: "message",
            role: "user",
            content: [{ type: "input_text", text: `Session context (do not read aloud unless asked): ${pendingContext}` }],
          },
        });
      }
      for (const turn of history) {
        this.send({
          type: "conversation.item.create",
          item: {
            type: "message",
            role: turn.role === "oracle" ? "assistant" : "user",
            content: [
              turn.role === "oracle" ? { type: "text", text: turn.text } : { type: "input_text", text: turn.text },
            ],
          },
        });
      }
    }
    const seed = this.pendingSeed;
    this.pendingSeed = "";
    if (seed.length >= 6) {
      this.sendText(seed);
    }
    this.flushPendingTyped();
    void this.enrichSessionContext();
  }

  /** Background SynScan / launch / owner brief — after first listen/seed so turns stay snappy. */
  private async enrichSessionContext(): Promise<void> {
    const [live, launches, ownerBrief] = await Promise.all([
      fetchHeraLiveToken({ mint: SYN_MINT, symbol: SYN_SYMBOL, tz: hostTimeZone() }).catch((err) => {
        heraError("live context skipped", err);
        return null;
      }),
      fetchHeraLaunchWatch({ tz: hostTimeZone() }).catch((err) => {
        heraError("launch watch skipped", err);
        return null;
      }),
      authHeaders()
        .then((headers) => fetch("/api/owner/brief", { headers }))
        .then(async (response) => {
          if (!response.ok) return "";
          const body = (await response.json()) as { spoken?: unknown };
          return typeof body.spoken === "string" ? body.spoken.trim().slice(0, 900) : "";
        })
        .catch(() => ""),
    ]);
    if (!this.enabled || !this.canSend()) return;
    let extra = "";
    if (live?.ok) {
      const bits = [live.symbol || SYN_SYMBOL, live.source, ...(live.live ?? []).slice(0, 6)].filter(Boolean);
      extra = `${extra ? `${extra} ` : ""}Live ${SYN_SYMBOL} snapshot: ${bits.join(" · ")}.`;
    }
    if (launches?.ok && launches.brief) {
      extra = `${extra ? `${extra} ` : ""}LIVE LAUNCH WATCH: ${launches.brief.slice(0, 1800)}`;
    } else if (launches?.leads?.length) {
      const bits = launches.leads
        .slice(0, 6)
        .map((lead) => `${lead.symbol || lead.title} (${lead.source}, ${lead.ageMin}m)`)
        .join("; ");
      extra = `${extra ? `${extra} ` : ""}LIVE LAUNCH WATCH: ${bits}.`;
    }
    if (ownerBrief) {
      extra = `${extra ? `${extra} ` : ""}OWNER BRIEFING (do not read aloud unless asked; if a figure is unavailable, do not invent it): ${ownerBrief}`;
    }
    if (!extra.trim()) return;
    if (this.protocol === "live") {
      this.liveAppend(
        "session.thinking.append",
        `Silent reference only — never read, summarize, or warm up from this before answering: ${extra}`,
      );
    } else {
      this.send({
        type: "conversation.item.create",
        item: {
          type: "message",
          role: "user",
          content: [{ type: "input_text", text: `Session context (do not read aloud unless asked): ${extra}` }],
        },
      });
    }
  }

  private onServerEvent(raw: unknown): void {
    if (typeof raw !== "string") return;
    let data: RealtimeEvent = {};
    try {
      data = JSON.parse(raw) as RealtimeEvent;
    } catch {
      heraError("non-JSON realtime event");
      return;
    }
    const type = data.type ?? "";

    if (type === "error") {
      const message = typeof data.error === "string" ? data.error : data.error?.message || "Realtime error";
      heraError(message, data);
      this.emit("onError", message);
      return;
    }

    // ── GPT-Live-1 lifecycle and transcripts ──
    if (type === "session.started") {
      heraLog("live session started", data.session?.id);
      this.onTransportReady();
      return;
    }

    if (type === "session.closed") {
      heraLog("live session closed");
      this.outputLive = false;
      this.setMouth(0);
      this.commitResponse(false);
      if (this.enabled) this.scheduleReconnect();
      return;
    }

    if (type === "session.delegation.created") {
      const id = data.delegation?.id || "";
      if (id && data.delegation?.target === "client") void this.answerLiveDelegation(id);
      return;
    }

    if (type === "session.input_transcript.delta") {
      const fragment = data.delta || data.text || data.content || "";
      if (!fragment) return;
      this.userPartial = `${this.userPartial}${this.userPartial ? " " : ""}${fragment}`.trim();
      this.transcript = this.userPartial;
      this.lastUserUtterance = this.userPartial;
      this.emit("onTranscript", this.transcript);
      this.noteLiveUserSpeech();
      return;
    }

    if (type === "session.output_transcript.delta") {
      const fragment = data.delta || data.text || data.content || "";
      if (!fragment) return;
      if (!this.activeResponse) this.activeResponse = { id: newId(), text: "", startedAt: Date.now() };
      this.activeResponse.text = `${this.activeResponse.text}${this.activeResponse.text ? " " : ""}${fragment}`.trim();
      this.noteLiveOutput();
      return;
    }

    if (type === "input_audio_buffer.speech_started") {
      // Live turns are timed from transcript fragments. A start event with no
      // matching stop leaves the desk hidden and cuts her off on her own voice.
      if (this.protocol === "live") return;
      heraLog("user speech started");
      this.userSpeaking = true;
      this.emit("onUserSpeaking", true);
      if (this.state === "speaking" || this.outputLive) this.interrupt();
      else this.setState("listening");
      return;
    }

    if (type === "input_audio_buffer.speech_stopped") {
      if (this.protocol === "live") return;
      heraLog("user speech ended");
      this.userSpeaking = false;
      this.emit("onUserSpeaking", false);
      this.speechStoppedAt = performance.now();
      this.loggedThisTurn = false;
      this.setState("thinking");
      return;
    }

    if (type === "response.created") {
      const id = data.response?.id || data.response_id || newId();
      this.activeResponse = { id, text: "", startedAt: Date.now() };
      heraLog("assistant response started", id);
      return;
    }

    if (type === "output_audio_buffer.started" || type === "response.output_audio.delta" || type === "response.audio.delta") {
      if (this.userSpeaking) {
        window.clearTimeout(this.liveUserTimer);
        this.userSpeaking = false;
        this.emit("onUserSpeaking", false);
        if (!this.speechStoppedAt) this.speechStoppedAt = performance.now();
      }
      if (!this.loggedThisTurn && this.speechStoppedAt) {
        const latency = turnLatencyMs(this.speechStoppedAt, performance.now());
        this.loggedThisTurn = true;
        if (latency != null) {
          heraLog("response latency", `${latency}ms`);
          this.recordLatency(latency);
        }
      }
      if (!this.activeResponse) this.activeResponse = { id: newId(), text: "", startedAt: Date.now() };
      this.outputLive = true;
      this.muteRemote(false);
      this.ignoreBargeUntil = Math.max(this.ignoreBargeUntil, performance.now() + 500);
      this.setState("speaking");
      return;
    }

    if (type === "output_audio_buffer.stopped") {
      heraLog("audio playback ended");
      this.outputLive = false;
      this.setMouth(0);
      if (this.state === "speaking") {
        this.setState("listening");
        heraLog("returned to listening");
      }
      this.commitResponse(false);
      return;
    }

    if (type === "response.function_call_arguments.done" || type === "response.output_item.done") {
      const name = data.name || data.item?.name || "";
      const callId = data.call_id || data.item?.call_id || "";
      const args = data.arguments || data.item?.arguments || "{}";
      const isCall = type === "response.function_call_arguments.done" || data.item?.type === "function_call";
      if (isCall && name && callId) void this.finishToolCall(name, callId, args);
      return;
    }

    if (type === "response.done") {
      if (this.toolRunning) return;
      this.outputLive = false;
      const fromOutput = (data.response?.output ?? [])
        .flatMap((item) => item.content ?? [])
        .map((part) => part.transcript || part.text || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (fromOutput && this.activeResponse && !this.activeResponse.text) {
        this.activeResponse.text = fromOutput;
      }
      this.commitResponse(false);
      if (this.state === "speaking" || this.state === "thinking") {
        this.setState("listening");
        heraLog("returned to listening");
      }
      return;
    }

    if (type === "conversation.item.input_audio_transcription.delta") {
      this.userPartial += data.delta || "";
      this.transcript = this.userPartial;
      this.emit("onTranscript", this.transcript);
      return;
    }
    if (type === "conversation.item.input_audio_transcription.completed") {
      const finalText = eventText(data) || this.userPartial.trim();
      this.userPartial = "";
      this.transcript = finalText;
      if (finalText) this.lastUserUtterance = finalText;
      this.emit("onTranscript", this.transcript);
      if (finalText) this.emit("onUserTurn", finalText);
      return;
    }

    if (
      type === "response.output_audio_transcript.delta" ||
      type === "response.audio_transcript.delta" ||
      type === "response.output_text.delta"
    ) {
      if (!this.activeResponse) this.activeResponse = { id: newId(), text: "", startedAt: Date.now() };
      this.activeResponse.text += data.delta || "";
      return;
    }

    if (
      type === "response.output_audio_transcript.done" ||
      type === "response.audio_transcript.done" ||
      type === "response.output_text.done"
    ) {
      if (!this.activeResponse) this.activeResponse = { id: newId(), text: "", startedAt: Date.now() };
      const done = eventText(data);
      if (done) this.activeResponse.text = done;
      this.commitResponse(false);
    }
  }

  /**
   * GPT-Live is full duplex: it has no speech start/stop events, so user and
   * assistant activity are inferred from transcript fragments going quiet.
   */
  private noteLiveUserSpeech(): void {
    const heard = this.userPartial.replace(/\s+/g, " ").trim();
    const compact = heard.replace(/[^a-z]/gi, "");
    // Acknowledgements are not barge-in; real words cancel speaking output on all Live sessions.
    const backchannel =
      /^(m+h*m*|h+m+|u+h+|o+h+|a+h+|mm+|hmm+|uh+|um+|yeah|yep|yup|ok|okay|right|sure)$/i.test(compact);
    const bargeArmed = performance.now() >= this.ignoreBargeUntil;
    if (
      bargeArmed &&
      heard.length >= 3 &&
      !backchannel &&
      (this.state === "speaking" || this.outputLive)
    ) {
      this.interrupt();
    }
    if (!this.userSpeaking) {
      this.userSpeaking = true;
      this.emit("onUserSpeaking", true);
    }
    window.clearTimeout(this.liveUserTimer);
    this.liveUserTimer = window.setTimeout(() => {
      this.userSpeaking = false;
      this.emit("onUserSpeaking", false);
      this.speechStoppedAt = performance.now();
      this.loggedThisTurn = false;
      const finalText = this.userPartial.trim();
      this.userPartial = "";
      if (finalText) this.lastUserUtterance = finalText;
      if (finalText) this.emit("onUserTurn", finalText);
    }, liveQuietForTranscript(this.userPartial, getHeraPatience()));
  }

  private noteLiveOutput(): void {
    window.clearTimeout(this.liveUserTimer);
    if (this.userSpeaking) {
      this.userSpeaking = false;
      this.emit("onUserSpeaking", false);
      if (!this.speechStoppedAt) this.speechStoppedAt = performance.now();
    }
    this.outputLive = true;
    this.muteRemote(false);
    if (!this.loggedThisTurn && this.speechStoppedAt) {
      const gap = turnLatencyMs(this.speechStoppedAt, performance.now());
      if (gap != null) heraLog("first audio after speech", `${gap}ms`);
      this.loggedThisTurn = true;
    }
    // First words often leak into the mic; hold barge-in so she does not mute herself.
    this.ignoreBargeUntil = Math.max(this.ignoreBargeUntil, performance.now() + 420);
    this.setState("speaking");
    window.clearTimeout(this.liveOutputTimer);
    this.liveOutputTimer = window.setTimeout(() => {
      this.outputLive = false;
      this.setMouth(0);
      this.commitResponse(false);
      if (this.state === "speaking") this.setState("listening");
    }, 800);
  }

  private clearLiveTimers(): void {
    window.clearTimeout(this.liveUserTimer);
    window.clearTimeout(this.liveOutputTimer);
    this.liveUserTimer = 0;
    this.liveOutputTimer = 0;
  }

  private finishResponse(interrupted: boolean): void {
    this.commitResponse(interrupted);
  }

  private commitResponse(interrupted: boolean): void {
    const current = this.activeResponse;
    if (!current) return;
    current.text = current.text.replace(/\s+/g, " ").trim();
    if (!interrupted && !current.text) return;
    current.completedAt = Date.now();
    current.interrupted = interrupted;
    this.activeResponse = null;
    if (!current.text || this.committedResponseIds.has(current.id)) return;
    // Do not seed history with a truncated barge-in fragment she will then restart.
    if (interrupted && (current.text.length < 24 || /[,:;]\s*$|\band\s*$|\bor\s*$/i.test(current.text))) {
      this.committedResponseIds.add(current.id);
      return;
    }
    this.committedResponseIds.add(current.id);
    this.emit("onAssistantTurn", current);
  }

  private attachOutgoingAnalyser(stream: MediaStream, playThroughContext: boolean): void {
    this.stopLevelPump();
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.audioCtx = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    if (playThroughContext) {
      const gain = ctx.createGain();
      gain.gain.value = 1;
      source.connect(gain);
      gain.connect(ctx.destination);
      this.speakerGain = gain;
      this.remoteRoutedToCtx = true;
      if (this.audioEl) this.audioEl.muted = true;
    } else {
      this.speakerGain = null;
      this.remoteRoutedToCtx = false;
    }
    this.analyser = analyser;
    this.analyserData = new Uint8Array(analyser.fftSize);
    if (ctx.state === "suspended") void ctx.resume();
    const tick = () => {
      if (!this.analyser || !this.analyserData) return;
      const rms = this.outputLive ? rmsFromTimeDomain(this.analyser, this.analyserData) : 0;
      const current = Math.max(0, Math.min(1, rms * 6.2));
      const gated = current < 0.045 ? 0 : current;
      this.setMouth(this.mouthOpen * (1 - MOUTH_FOLLOW) + gated * MOUTH_FOLLOW);
      this.levelRaf = requestAnimationFrame(tick);
    };
    this.levelRaf = requestAnimationFrame(tick);
  }

  private setMouth(next: number): void {
    this.mouthOpen = Math.max(0, Math.min(1, next));
    heraFaceController.setMouthOpen(this.mouthOpen);
    const now = performance.now();
    if (now - this.lastUiLevelAt > 50) {
      this.lastUiLevelAt = now;
      this.emit("onMouthOpen", this.mouthOpen);
    }
  }

  private stopLevelPump(): void {
    if (this.levelRaf) cancelAnimationFrame(this.levelRaf);
    this.levelRaf = 0;
    this.setMouth(0);
  }

  private muteRemote(mute: boolean): void {
    if (this.audioEl && !this.remoteRoutedToCtx) this.audioEl.muted = mute;
    if (this.speakerGain && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      this.speakerGain.gain.cancelScheduledValues(now);
      this.speakerGain.gain.setValueAtTime(this.speakerGain.gain.value, now);
      this.speakerGain.gain.linearRampToValueAtTime(mute ? 0.0001 : 1, now + 0.04);
    }
  }

  private applyMute(): void {
    const live = !this.muted;
    if (this.mic) {
      for (const track of this.mic.getAudioTracks()) track.enabled = live;
    }
    this.pc?.getSenders().forEach((sender) => {
      if (sender.track?.kind === "audio") sender.track.enabled = live;
    });
  }

  private teardownPeer(): void {
    this.connecting = false;
    this.outputLive = false;
    this.userSpeaking = false;
    this.livePrimed = false;
    this.clearLiveTimers();
    this.stopLevelPump();
    try {
      this.dc?.close();
    } catch {
      /* ignore */
    }
    this.dc = null;
    try {
      this.pc?.getSenders().forEach((sender) => sender.track?.stop());
      this.pc?.close();
    } catch {
      /* ignore */
    }
    this.pc = null;
    if (this.mic) {
      for (const track of this.mic.getTracks()) track.stop();
    }
    this.mic = null;
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.srcObject = null;
      this.audioEl.remove();
      this.audioEl = null;
    }
    this.speakerGain = null;
    this.remoteRoutedToCtx = false;
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    this.analyser = null;
    this.analyserData = null;
  }

  private setState(next: HeraConversationState): void {
    if (this.state === next) return;
    this.state = next;
    heraFaceController.setMode(next === "interrupted" ? "listening" : next === "connecting" ? "thinking" : next === "error" ? "idle" : next);
    this.emit("onState", next);
  }

  private scheduleReconnect(): void {
    if (!this.enabled) return;
    if (this.reconnectTimer) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.setState("connecting");
      this.ensureOnlineRecovery();
      heraLog("offline — waiting for network to reconnect");
      return;
    }
    this.reconnectAttempts += 1;
    if (this.reconnectAttempts > 8) {
      this.failPermanent();
      return;
    }
    this.setState("connecting");
    this.ensureOnlineRecovery();
    const delayMs = Math.min(8000, 350 * Math.pow(1.6, this.reconnectAttempts - 1));
    heraLog("reconnecting", `${this.reconnectAttempts} in ${Math.round(delayMs)}ms`);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = 0;
      if (!this.enabled) return;
      this.cleanup("connecting");
      void this.openCall();
    }, delayMs);
  }

  private ensureOnlineRecovery(): void {
    if (typeof window === "undefined" || this.onlineHandler) return;
    this.onlineHandler = () => {
      if (!this.enabled || this.connected || this.connecting) return;
      this.reconnectAttempts = 0;
      if (this.reconnectTimer) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = 0;
      }
      heraLog("network online — reconnecting immediately");
      this.cleanup("connecting");
      void this.openCall();
    };
    window.addEventListener("online", this.onlineHandler);
  }

  private clearOnlineRecovery(): void {
    if (typeof window !== "undefined" && this.onlineHandler) {
      window.removeEventListener("online", this.onlineHandler);
    }
    this.onlineHandler = null;
  }

  private failPermanent(): void {
    this.enabled = false;
    this.clearOnlineRecovery();
    this.cleanup("idle");
    this.emit("onUnavailable");
  }

  private cleanup(next: HeraConversationState): void {
    const gen = ++this.generation;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = 0;
    }
    if (next === "idle") this.clearOnlineRecovery();
    this.openCallPromise = null;
    this.activeResponse = null;
    this.toolRunning = false;
    this.handledCalls.clear();
    this.teardownPeer();
    if (next === "idle") {
      this.committedResponseIds.clear();
      this.notifyLiveVoiceActive(false);
    }
    this.setState(next);
    void gen;
  }

  private recordLatency(ms: number): void {
    void authHeaders({ "Content-Type": "application/json" })
      .then((headers) =>
        fetch("/api/hera/assist", {
          method: "POST",
          headers,
          body: JSON.stringify({ action: "latency", ms }),
          keepalive: true,
        }),
      )
      .catch(() => undefined);
  }

  private async answerLiveDelegation(id: string): Promise<void> {
    if (this.handledCalls.has(id)) return;
    this.handledCalls.add(id);
    this.liveAppend("session.thinking.append", "", id);
    const said = (this.lastUserUtterance || this.userPartial || this.transcript).trim();
    const lookup = voiceLookupForTranscript(said);
    if (!lookup) {
      this.liveAppend(
        "session.thinking.append",
        "No lookup ran. Answer from the conversation. Do not invent a price, a memory, or a completed action.",
        id,
      );
      return;
    }
    let output = "Tool unavailable. Do not invent a result.";
    try {
      const headers = await authHeaders({ "Content-Type": "application/json" });
      const research = lookup.tool === "research";
      const response = await fetch("/api/hera/assist", {
        method: "POST",
        headers,
        body: JSON.stringify(
          research
            ? { action: "research", query: lookup.arguments.query }
            : { action: "tool", name: lookup.tool, arguments: lookup.arguments },
        ),
      });
      const body = (await response.json().catch(() => null)) as { text?: unknown } | null;
      if (typeof body?.text === "string" && body.text.trim()) output = body.text.slice(0, 1500);
    } catch (err) {
      heraError("live lookup", err);
    }
    this.liveAppend("session.commentary.append", output, id);
  }

  private async finishToolCall(name: string, callId: string, args: string): Promise<void> {
    if (this.handledCalls.has(callId)) return;
    this.handledCalls.add(callId);
    this.toolRunning = true;
    this.setState("thinking");
    let output = "Tool unavailable. Do not invent a result.";
    try {
      const headers = await authHeaders({ "Content-Type": "application/json" });
      const response = await fetch("/api/hera/assist", {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "tool", name, arguments: args }),
      });
      const body = (await response.json().catch(() => null)) as { text?: unknown } | null;
      if (typeof body?.text === "string" && body.text.trim()) output = body.text.slice(0, 4000);
    } catch (err) {
      heraError("voice tool", err);
    }
    const sent = this.send({
      type: "conversation.item.create",
      item: { type: "function_call_output", call_id: callId, output },
    });
    if (sent) this.send({ type: "response.create" });
    this.toolRunning = false;
  }

  private canSend(): boolean {
    return Boolean(this.dc && this.dc.readyState === "open");
  }

  private send(payload: unknown): boolean {
    if (!this.canSend() || !this.dc) return false;
    this.dc.send(JSON.stringify(payload));
    return true;
  }

  private emit<K extends keyof HeraRealtimeEvents>(key: K, ...args: Parameters<NonNullable<HeraRealtimeEvents[K]>>): void {
    for (const listener of this.listeners) {
      const fn = listener[key];
      if (fn) (fn as (...a: typeof args) => void)(...args);
    }
  }
}

export const heraRealtimeController = new HeraRealtimeController();
