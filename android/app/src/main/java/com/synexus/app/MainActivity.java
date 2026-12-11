package com.synexus.app;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

  private static final String TAG = "Synexus";

  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(HeraWakeWordPlugin.class);
    registerPlugin(HeraShortcutPlugin.class);

    try {
      SplashScreen.installSplashScreen(this);
    } catch (Throwable t) {
      Log.e(TAG, "installSplashScreen", t);
    }

    super.onCreate(savedInstanceState);

    try {
      EdgeToEdge.enable(this);
    } catch (Throwable t) {
      Log.e(TAG, "EdgeToEdge", t);
    }

    View content = findViewById(android.R.id.content);
    if (content != null) {
      content.post(() -> {
        tuneWebView();
        openOwnerHera(getIntent());
      });
    }
  }

  @Override
  public void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    openOwnerHera(intent);
  }

  private String heraStartUrl() {
    int id = getResources().getIdentifier("hera_start_url", "string", getPackageName());
    if (id == 0) id = getResources().getIdentifier("hera_start_url", "string", "com.synexus.app");
    if (id != 0) {
      String value = getString(id);
      if (value != null && !value.trim().isEmpty()) return value.trim();
    }
    return "https://www.synexus.pro/owner/hera";
  }

  private void openOwnerHera(Intent intent) {
    try {
      Uri data = intent == null ? null : intent.getData();
      if (data == null || data.getPath() == null || !data.getPath().startsWith("/owner/hera")) return;
      Bridge bridge = getBridge();
      if (bridge == null || bridge.getWebView() == null) return;
      bridge.getWebView().loadUrl(heraStartUrl());
    } catch (Throwable t) {
      Log.e(TAG, "openOwnerHera", t);
    }
  }

  @Override
  public void onResume() {
    super.onResume();
  }

  private void tuneWebView() {
    try {
      Bridge bridge = getBridge();
      if (bridge == null) {
        Log.w(TAG, "tuneWebView: Bridge is null");
        return;
      }

      WebView webView = bridge.getWebView();
      if (webView == null) {
        Log.w(TAG, "tuneWebView: WebView is null");
        return;
      }

      if (0 != (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)) {
        WebView.setWebContentsDebuggingEnabled(true);
      }

      webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

      WebSettings settings = webView.getSettings();
      settings.setCacheMode("com.synexus.hera".equals(getPackageName()) ? WebSettings.LOAD_NO_CACHE : WebSettings.LOAD_DEFAULT);
      settings.setDomStorageEnabled(true);
      settings.setJavaScriptEnabled(true);
      settings.setMediaPlaybackRequiresUserGesture(false);
      settings.setDatabaseEnabled(true);
      settings.setLoadsImagesAutomatically(true);
      settings.setBlockNetworkImage(false);
      settings.setOffscreenPreRaster(true);
      settings.setUseWideViewPort(true);
      settings.setLoadWithOverviewMode(true);

      if ("com.synexus.hera".equals(getPackageName())) {
        String agent = settings.getUserAgentString();
        if (agent == null) agent = "";
        if (!agent.contains("TitanHeraOwner")) {
          settings.setUserAgentString(agent + " TitanHeraOwner");
        }
        webView.setBackgroundColor(0xFF000000);
        webView.evaluateJavascript("window.__titanHeraOwner=true;", null);
        String current = webView.getUrl();
        String start = heraStartUrl();
        Uri startUri = Uri.parse(start);
        Uri currentUri = current == null ? null : Uri.parse(current);
        boolean sameOrigin = currentUri != null
          && startUri.getHost() != null
          && startUri.getHost().equals(currentUri.getHost())
          && startUri.getPort() == currentUri.getPort();
        boolean onOwnerHera = currentUri != null && currentUri.getPath() != null && currentUri.getPath().startsWith("/owner/hera");
        if (!sameOrigin || !onOwnerHera) {
          webView.loadUrl(start);
        }
      }

      if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
        WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, true);
      }
    } catch (Throwable t) {
      Log.e(TAG, "tuneWebView", t);
    }
  }
}
