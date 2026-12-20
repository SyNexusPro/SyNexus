package com.titanai.hera;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Log;

import java.util.ArrayList;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * On-device wake-word engine restored from the verified SyNexus Android implementation.
 * Listens for “Hera” / “Titan” (and common STT mishearings). Mic audio stays on-device.
 *
 * Restart backoff reduces OS recognizer beep storms. A short pulse-mute around
 * startListening suppresses the start chirp without leaving notification streams muted.
 */
public final class HeraWakeEngine {
    public interface Listener {
        void onWake(String phrase, String remainder);
        void onError(String message);
    }

    private static final String TAG = "HeraWakeEngine";
    private static final long RESTART_BASE_MS = 1200L;
    private static final long RESTART_MAX_MS = 6000L;
    /** Brief window only — never leave STREAM_NOTIFICATION muted for the session. */
    private static final long BEEP_PULSE_MUTE_MS = 480L;
    private static final Pattern WAKE = Pattern.compile(
        "(?:(?:hey|hi|ok|okay|yo)\\s+)?(?:hera|hara|heera|heira|hira|haira|titan|tighten|tyton|titen|tytan)\\b[,.!?]?",
        Pattern.CASE_INSENSITIVE
    );

    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Listener listener;
    private final Runnable unmutePulse = this::forceUnmuteNotifications;
    private SpeechRecognizer recognizer;
    private boolean running;
    private boolean restarting;
    private int consecutiveErrors;
    private int muteDepth;
    private String phrase = "hera";

    public HeraWakeEngine(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    public boolean isAvailable() {
        return SpeechRecognizer.isRecognitionAvailable(context);
    }

    public void start(String nextPhrase) {
        if (nextPhrase != null && !nextPhrase.isEmpty()) phrase = nextPhrase;
        running = true;
        consecutiveErrors = 0;
        main.post(this::ensureRecognizer);
    }

    public void stop() {
        running = false;
        consecutiveErrors = 0;
        main.post(() -> {
            destroyRecognizer();
            cancelPulseMute();
            forceUnmuteNotifications();
        });
    }

    private void ensureRecognizer() {
        if (!running) return;
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            listener.onError("On-device speech recognizer is not available");
            return;
        }
        if (recognizer == null) {
            try {
                recognizer = SpeechRecognizer.createSpeechRecognizer(context);
                recognizer.setRecognitionListener(recognitionListener);
            } catch (Throwable error) {
                Log.w(TAG, "createSpeechRecognizer failed", error);
                listener.onError("On-device speech recognizer is not available");
                running = false;
                return;
            }
        }
        startListeningLocked();
    }

    private void startListeningLocked() {
        if (!running || recognizer == null) return;
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.US.toString());
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.getPackageName());
        try {
            pulseMuteRecognizerBeep();
            recognizer.startListening(intent);
        } catch (Exception error) {
            Log.w(TAG, "startListening failed", error);
            cancelPulseMute();
            forceUnmuteNotifications();
            noteErrorAndRestart();
        }
    }

    private void scheduleRestart(long delayMs) {
        if (!running || restarting) return;
        restarting = true;
        main.postDelayed(() -> {
            restarting = false;
            if (running) startListeningLocked();
        }, delayMs);
    }

    private void noteErrorAndRestart() {
        consecutiveErrors = Math.min(consecutiveErrors + 1, 6);
        long delay = Math.min(RESTART_MAX_MS, RESTART_BASE_MS * (1L << Math.min(consecutiveErrors - 1, 3)));
        scheduleRestart(delay);
    }

    private void noteHealthyCycle() {
        consecutiveErrors = 0;
    }

    private void destroyRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.cancel();
                recognizer.destroy();
            } catch (Exception ignored) {
            }
            recognizer = null;
        }
    }

    /** Mute only for a short pulse around recognizer start; always schedule unmute. */
    private void pulseMuteRecognizerBeep() {
        cancelPulseMute();
        applyNotificationMute(true);
        main.postDelayed(unmutePulse, BEEP_PULSE_MUTE_MS);
    }

    private void cancelPulseMute() {
        main.removeCallbacks(unmutePulse);
    }

    private void forceUnmuteNotifications() {
        cancelPulseMute();
        while (muteDepth > 0) {
            applyNotificationMute(false);
        }
        // Belt-and-suspenders: always send an unmute even if depth was already 0.
        applyNotificationMute(false);
        muteDepth = 0;
    }

    private void applyNotificationMute(boolean mute) {
        try {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            if (mute) {
                muteDepth++;
            } else if (muteDepth > 0) {
                muteDepth--;
            }
            // Only touch notification/system streams for the pulse; restore promptly.
            // OS SpeechRecognizer start chirp rides notification/system (and sometimes DTMF).
            if (Build.VERSION.SDK_INT >= 23) {
                int adj = mute ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE;
                am.adjustStreamVolume(AudioManager.STREAM_NOTIFICATION, adj, 0);
                am.adjustStreamVolume(AudioManager.STREAM_SYSTEM, adj, 0);
                am.adjustStreamVolume(AudioManager.STREAM_DTMF, adj, 0);
            } else {
                am.setStreamMute(AudioManager.STREAM_NOTIFICATION, mute);
                am.setStreamMute(AudioManager.STREAM_SYSTEM, mute);
                am.setStreamMute(AudioManager.STREAM_DTMF, mute);
            }
        } catch (Exception error) {
            Log.w(TAG, "recognizer beep mute failed", error);
        }
    }

    private void handleHypothesis(String text) {
        Matcher match = WAKE.matcher(text);
        if (!match.find()) return;
        String remainder = text.substring(match.end()).replaceFirst("^[,.!?\\s]+", "").trim();
        running = false;
        cancelPulseMute();
        forceUnmuteNotifications();
        destroyRecognizer();
        listener.onWake(phrase, remainder);
    }

    private final RecognitionListener recognitionListener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) {
            // Listening is active — notifications must already be (or soon be) unmuted via pulse.
            noteHealthyCycle();
        }

        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {
            // Suppress OS end-of-speech recognition chirp with a brief pulse mute.
            if (running) pulseMuteRecognizerBeep();
        }

        @Override
        public void onError(int error) {
            if (!running) return;
            cancelPulseMute();
            forceUnmuteNotifications();
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                listener.onError("Microphone permission denied");
                running = false;
                return;
            }
            // No-match / timeout are normal in continuous wake — soft restart, not error ramp.
            if (error == SpeechRecognizer.ERROR_NO_MATCH
                || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                noteHealthyCycle();
                scheduleRestart(RESTART_BASE_MS);
                return;
            }
            noteErrorAndRestart();
        }

        @Override
        public void onResults(Bundle results) {
            cancelPulseMute();
            forceUnmuteNotifications();
            consume(results);
            if (running) {
                noteHealthyCycle();
                scheduleRestart(RESTART_BASE_MS);
            }
        }

        @Override
        public void onPartialResults(Bundle partialResults) {
            consume(partialResults);
        }

        @Override
        public void onEvent(int eventType, Bundle params) {}

        private void consume(Bundle bundle) {
            if (!running || bundle == null) return;
            ArrayList<String> texts = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (texts == null) return;
            for (String text : texts) {
                if (text != null) handleHypothesis(text);
            }
        }
    };
}
