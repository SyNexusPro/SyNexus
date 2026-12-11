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
    private WebView webView;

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
        webView.evaluateJavascript(
            "(function(){try{window.dispatchEvent(new Event('pagehide'));document.dispatchEvent(new Event('visibilitychange'));if(window.speechSynthesis){window.speechSynthesis.cancel();}}catch(e){}})();",
            null
        );
        webView.onPause();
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
        if (webView != null) webView.onResume();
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
