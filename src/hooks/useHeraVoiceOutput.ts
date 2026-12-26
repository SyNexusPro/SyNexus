import { useCallback, useEffect, useState } from "react";
import { heraVoice } from "../lib/hera/HeraVoice";
import type { HeraViseme } from "../lib/hera/types";

export type UseHeraVoiceOutputOptions = {
  /** When true, keep Hera voice output armed. Browser/system TTS is never used. */
  ensureEnabled?: boolean;
};

/**
 * Streaming Hera voice. Visemes come from the shared AudioContext clock, not playback volume.
 */
export function useHeraVoiceOutput(options: UseHeraVoiceOutputOptions = {}) {
  const [speaking, setSpeaking] = useState(() => heraVoice.isSpeaking());
  const [error, setError] = useState<string | null>(null);
  void options.ensureEnabled;

  useEffect(() => {
    const unsubscribe = heraVoice.subscribe({
      onSpeaking: setSpeaking,
      onError: setError,
    });
    return () => {
      unsubscribe();
      heraVoice.stop();
    };
  }, []);

  const stop = useCallback(() => {
    heraVoice.stop();
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setError(null);
      await heraVoice.unlock();
      await heraVoice.speak(trimmed);
    },
    [],
  );

  return {
    speaking,
    audioLevel: 0,
    viseme: null as HeraViseme | null,
    error,
    speak,
    stop,
  };
}
