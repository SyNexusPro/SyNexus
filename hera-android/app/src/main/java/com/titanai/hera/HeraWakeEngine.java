package com.titanai.hera;

import android.content.Context;
import android.content.Intent;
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
 */
public final class HeraWakeEngine {
    public interface Listener {
        void onWake(String phrase, String remainder);
        void onError(String message);
    }

    private static final String TAG = "HeraWakeEngine";
    private static final Pattern WAKE = Pattern.compile(
        "(?:(?:hey|hi|ok|okay|yo)\\s+)?(?:hera|hara|heera|heira|hira|haira|titan|tighten|tyton|titen|tytan)\\b[,.!?]?",
        Pattern.CASE_INSENSITIVE
    );

    private final Context context;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Listener listener;
    private SpeechRecognizer recognizer;
    private boolean running;
    private boolean restarting;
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
        main.post(this::ensureRecognizer);
    }

    public void stop() {
        running = false;
        main.post(this::destroyRecognizer);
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
            recognizer.startListening(intent);
        } catch (Exception error) {
            Log.w(TAG, "startListening failed", error);
            scheduleRestart();
        }
    }

    private void scheduleRestart() {
        if (!running || restarting) return;
        restarting = true;
        main.postDelayed(() -> {
            restarting = false;
            if (running) startListeningLocked();
        }, 320);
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

    private void handleHypothesis(String text) {
        Matcher match = WAKE.matcher(text);
        if (!match.find()) return;
        String remainder = text.substring(match.end()).replaceFirst("^[,.!?\\s]+", "").trim();
        running = false;
        destroyRecognizer();
        listener.onWake(phrase, remainder);
    }

    private final RecognitionListener recognitionListener = new RecognitionListener() {
        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rmsdB) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}

        @Override
        public void onError(int error) {
            if (!running) return;
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                listener.onError("Microphone permission denied");
                running = false;
                return;
            }
            scheduleRestart();
        }

        @Override
        public void onResults(Bundle results) {
            consume(results);
            if (running) scheduleRestart();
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
