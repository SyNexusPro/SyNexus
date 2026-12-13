package com.titanai.hera;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private static final int MIC_REQUEST = 41;
    private static final String MIC_GUARD =
        "(function(){if(window.__heraMicGuard)return;window.__heraMicGuard=true;window.__heraMicPaused=false;window.__heraStreams=[];window.__heraRecs=[];"
            + "var media=navigator.mediaDevices;if(media&&media.getUserMedia){var original=media.getUserMedia.bind(media);"
            + "media.getUserMedia=function(constraints){if(window.__heraMicPaused){return Promise.reject(new DOMException('paused','NotAllowedError'));}"
            + "return original(constraints).then(function(stream){window.__heraStreams.push(stream);return stream;});};}"
            + "var Ctor=window.SpeechRecognition||window.webkitSpeechRecognition;if(Ctor&&Ctor.prototype&&Ctor.prototype.start){var start=Ctor.prototype.start;"
            + "Ctor.prototype.start=function(){if(window.__heraMicPaused)return;window.__heraRecs.push(this);return start.apply(this,arguments);};}"
            + "window.__heraStopMic=function(){window.__heraMicPaused=true;(window.__heraStreams||[]).forEach(function(stream){try{stream.getTracks().forEach(function(track){track.stop();});}catch(e){}});"
            + "window.__heraStreams=[];(window.__heraRecs||[]).forEach(function(rec){try{rec.abort();}catch(e){}});window.__heraRecs=[];};})();";
    private WebView webView;
    private boolean companionPaused;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView.setWebContentsDebuggingEnabled(true);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC_REQUEST);
        }
        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        String agent = settings.getUserAgentString();
        if (agent == null) agent = "";
        if (!agent.contains("TitanHeraOwner")) {
            settings.setUserAgentString(agent + " TitanHeraOwner HeraCompanion");
        }
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                view.evaluateJavascript(MIC_GUARD, null);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(MIC_GUARD, null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || !request.isForMainFrame()) return false;
                String url = request.getUrl() == null ? "" : request.getUrl().toString();
                if (url.contains("/hera.html")) return false;
                view.loadUrl("http://127.0.0.1:5173/hera.html");
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });
        setContentView(webView);
        webView.loadUrl("http://127.0.0.1:5173/hera.html");
    }

    private void stopCompanionAudio() {
        if (webView == null) return;
        companionPaused = true;
        final WebView target = webView;
        target.evaluateJavascript(
            "(function(){try{if(window.__heraStopMic){window.__heraStopMic();}window.dispatchEvent(new Event('pagehide'));document.dispatchEvent(new Event('visibilitychange'));if(window.speechSynthesis){window.speechSynthesis.cancel();}}catch(e){}return document.visibilityState;})();",
            value -> {
                if (webView == target) target.onPause();
            }
        );
    }

    @Override
    protected void onPause() {
        stopCompanionAudio();
        super.onPause();
    }

    @Override
    protected void onStop() {
        stopCompanionAudio();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        stopCompanionAudio();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView == null) return;
        webView.onResume();
        if (companionPaused) {
            companionPaused = false;
            webView.loadUrl("http://127.0.0.1:5173/hera.html");
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }
}
