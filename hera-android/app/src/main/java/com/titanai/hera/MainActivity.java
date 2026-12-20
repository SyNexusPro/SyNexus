package com.titanai.hera;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Standalone cloud-connected Hera companion.
 * No USB, no local Vite, no Cursor dependency after install.
 * UI is bundled; APIs go to live SyNexus. Face/voice assets stay unchanged.
 */
public class MainActivity extends Activity {
    private static final String TAG = "HeraCompanion";
    private static final int MIC_REQUEST = 41;

    public static final String HERA_START_URL =
        "https://appassets.androidplatform.net/assets/www/hera.html";
    public static final String HERA_API_ORIGIN = "https://www.synexus.pro";

    private static final String MIC_GUARD =
        "(function(){if(window.__heraMicGuard)return;window.__heraMicGuard=true;window.__heraMicPaused=false;window.__heraStreams=[];window.__heraRecs=[];"
            + "var media=navigator.mediaDevices;if(media&&media.getUserMedia){var original=media.getUserMedia.bind(media);"
            + "media.getUserMedia=function(constraints){if(window.__heraMicPaused){return Promise.reject(new DOMException('paused','NotAllowedError'));}"
            + "return original(constraints).then(function(stream){window.__heraStreams.push(stream);return stream;});};}"
            + "var Ctor=window.SpeechRecognition||window.webkitSpeechRecognition;if(Ctor&&Ctor.prototype&&Ctor.prototype.start){var start=Ctor.prototype.start;"
            + "Ctor.prototype.start=function(){if(window.__heraMicPaused)return;window.__heraRecs.push(this);return start.apply(this,arguments);};}"
            + "window.__heraStopMic=function(){window.__heraMicPaused=true;(window.__heraStreams||[]).forEach(function(stream){try{stream.getTracks().forEach(function(track){track.stop();});}catch(e){}});"
            + "window.__heraStreams=[];(window.__heraRecs||[]).forEach(function(rec){try{rec.abort();}catch(e){}});window.__heraRecs=[];};"
            + "window.__heraResumeMic=function(){window.__heraMicPaused=false;};})();";

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private OwnerVault vault;
    private JSONObject cloud;
    private UpdateChecker updateChecker;
    private LinearLayout errorPanel;
    private LinearLayout loadingPanel;
    private TextView loadingStatus;
    private TextView errorText;
    private boolean companionPaused;
    private boolean sessionReady;
    private boolean needsBind;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean debuggable = (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC_REQUEST);
        }

        CloudHttp.bindToBestNetwork(this);
        vault = new OwnerVault(this);
        cloud = readCloudConfig();
        updateChecker = new UpdateChecker(this, cloud);
        assetLoader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        webView.addJavascriptInterface(new HeraNativeBridge(), "HeraNative");
        configureWebView(webView);
        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));
        root.addView(buildLoadingPanel());
        root.addView(buildErrorPanel());
        setContentView(root);

        handleWakeIntent(getIntent());

        showLoading("Connecting to SyNexus…");
        worker.execute(() -> {
            CloudHttp.bindToBestNetwork(MainActivity.this);
            CloudAuth.Result auth = new CloudAuth(vault, cloud).authenticate();
            sessionReady = auth.ok;
            needsBind = auth.needsBind && !auth.ok;
            mainHandler.post(() -> {
                if (auth.ok) {
                    showLoading("Starting Hera…");
                } else if (needsBind) {
                    showLoading("First-time device bind…");
                } else {
                    showLoading("Starting Hera…");
                }
                loadHera();
                // Quiet update check — does not interrupt conversation.
                worker.execute(() -> {
                    UpdateChecker.Status status = updateChecker.check();
                    if (status.updateAvailable) {
                        mainHandler.post(() ->
                            android.widget.Toast.makeText(
                                MainActivity.this,
                                "Hera update " + status.remoteVersionName + " is available. Say “check for updates” or use Retry menu later.",
                                android.widget.Toast.LENGTH_LONG
                            ).show()
                        );
                    }
                });
            });
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleWakeIntent(intent);
    }

    private void handleWakeIntent(Intent intent) {
        if (intent == null) return;
        String remainder = intent.getStringExtra("heraWakeRemainder");
        if (remainder == null) return;
        intent.removeExtra("heraWakeRemainder");
        final String safe = remainder;
        // Keep under 200ms so wake → live mic handoff feels immediate (target ≤500ms).
        mainHandler.postDelayed(() -> {
            if (webView == null) return;
            webView.evaluateJavascript(
                "(function(){try{"
                    + "if(window.__heraResumeMic)window.__heraResumeMic();"
                    + "window.dispatchEvent(new CustomEvent('hera-native-wake',{detail:{remainder:"
                    + jsonQuote(safe)
                    + "}}));"
                    + "if(window.heraLiveVoice){try{window.heraLiveVoice.setMuted(false);window.heraLiveVoice.startListening();"
                    + "if(" + jsonQuote(safe) + ".length>=3)window.heraLiveVoice.sendText(" + jsonQuote(safe) + ");}catch(e){}}"
                    + "}catch(e){}})();",
                null
            );
        }, 150);
    }

    private JSONObject readCloudConfig() {
        try {
            InputStream in = getAssets().open("www/hera-cloud.json");
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[2048];
            int n;
            while ((n = in.read(chunk)) >= 0) buffer.write(chunk, 0, n);
            in.close();
            return new JSONObject(buffer.toString("UTF-8"));
        } catch (Exception error) {
            JSONObject fallback = new JSONObject();
            try {
                fallback.put("apiOrigin", HERA_API_ORIGIN);
                fallback.put("updateManifestUrl", HERA_API_ORIGIN + "/hera-companion/update.json");
            } catch (Exception ignored) {
            }
            return fallback;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        String agent = settings.getUserAgentString();
        if (agent == null) agent = "";
        if (!agent.contains("TitanHeraOwner")) {
            settings.setUserAgentString(agent + " TitanHeraOwner HeraCompanion");
        }

        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return null;
                Uri uri = request.getUrl();
                String host = uri.getHost() == null ? "" : uri.getHost();
                String path = uri.getPath() == null ? "" : uri.getPath();

                if ("appassets.androidplatform.net".equals(host) && path.startsWith("/api/")) {
                    return proxyApiGet(request);
                }
                if ("appassets.androidplatform.net".equals(host) && path.startsWith("/hera/")) {
                    Uri mapped = Uri.parse("https://appassets.androidplatform.net/assets/www" + path);
                    WebResourceResponse art = assetLoader.shouldInterceptRequest(mapped);
                    if (art != null) return art;
                }
                if ("appassets.androidplatform.net".equals(host) && path.endsWith("/hera.html")) {
                    WebResourceResponse local = assetLoader.shouldInterceptRequest(uri);
                    if (local == null) return null;
                    return injectBootHtml(local);
                }
                return assetLoader.shouldInterceptRequest(uri);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                view.evaluateJavascript(vault.restoreWebStorageScript(), null);
                view.evaluateJavascript(buildCompanionBoot(sessionReady), null);
                view.evaluateJavascript(MIC_GUARD, null);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(vault.restoreWebStorageScript(), null);
                view.evaluateJavascript(buildCompanionBoot(sessionReady), null);
                view.evaluateJavascript(MIC_GUARD, null);
                view.evaluateJavascript(
                    "(function(){var login=!!document.querySelector('.god-mode-login__fields');"
                        + "var face=!!document.querySelector('.hera-hologram,img[src*=\"hera-face\"],.hera-screen');"
                        + "var text=(document.body&&document.body.innerText||'').trim().slice(0,120);"
                        + "return JSON.stringify({login:login,face:face,text:text,authing:document.documentElement.classList.contains('hera-authing')});})();",
                    value -> {
                        Log.i(TAG, "pageProbe=" + value);
                        hideLoading();
                        hideError();
                    }
                );
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                if (request == null || !request.isForMainFrame()) return;
                String description = error != null && error.getDescription() != null
                    ? error.getDescription().toString()
                    : "Unable to start Hera.";
                showError("Could not load Hera.\n" + description + "\n\nCheck Wi-Fi or cellular, then retry.");
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (request == null || !request.isForMainFrame()) return false;
                Uri uri = request.getUrl();
                if (uri == null) return true;
                String host = uri.getHost() == null ? "" : uri.getHost();
                if ("appassets.androidplatform.net".equals(host)) return false;
                view.loadUrl(HERA_START_URL);
                return true;
            }
        });

        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                Log.i(TAG, consoleMessage.messageLevel() + " " + consoleMessage.message());
                return true;
            }
        });
    }

    private WebResourceResponse injectBootHtml(WebResourceResponse local) {
        try {
            InputStream in = local.getData();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            int n;
            while ((n = in.read(chunk)) >= 0) buffer.write(chunk, 0, n);
            in.close();
            String html = buffer.toString("UTF-8");
            String inject = "<script>"
                + vault.restoreWebStorageScript()
                + buildCompanionBoot(sessionReady)
                + MIC_GUARD
                + "</script>";
            if (html.contains("<head>")) {
                html = html.replace("<head>", "<head>" + inject);
            } else {
                html = inject + html;
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Content-Type", "text/html; charset=utf-8");
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse(
                "text/html",
                "utf-8",
                200,
                "OK",
                headers,
                new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8))
            );
        } catch (Exception error) {
            return local;
        }
    }

    private String buildCompanionBoot(boolean authed) {
        String hideLogin = authed
            ? "document.documentElement.classList.add('hera-authing');"
            : "document.documentElement.classList.remove('hera-authing');";
        return "(function(){try{"
            + "window.__HERA_API_ORIGIN__='" + HERA_API_ORIGIN + "';"
            + "window.__titanHeraOwner=true;"
            + "window.__HERA_APPROVED_VOICE__='marin';"
            + "try{localStorage.setItem('synexus_hera_voice_rev','marin-sultry-mid-1');"
            + "localStorage.removeItem('synexus_hera_voice');"
            + "localStorage.setItem('synexus_hera_wake_consent','1');"
            + "localStorage.setItem('synexus_hera_wake_enabled','1');}catch(e){}"
            + "var rootEl=document.documentElement;"
            + "if(rootEl&&rootEl.classList){rootEl.classList.add('native-shell','native-android','hera-companion');}"
            + "if(document.body&&document.body.classList){document.body.classList.add('native-shell');}"
            + "document.title='Hera';"
            + hideLogin
            // Block browser/Android TTS fallback so a failed Marin session is diagnosed, not replaced.
            + "try{if(!window.__heraSynthLocked){window.__heraSynthLocked=true;"
            + "var refuse=function(){console.error('[HERA] Approved Marin voice unavailable — refusing browser TTS fallback');};"
            + "var lockSynth=function(){try{var synth=window.speechSynthesis;if(!synth)return;synth.cancel();synth.speak=refuse;}catch(e){}};"
            + "lockSynth();"
            + "if(!window.speechSynthesis){Object.defineProperty(window,'speechSynthesis',{configurable:true,get:function(){return undefined;},set:function(v){Object.defineProperty(window,'speechSynthesis',{configurable:true,writable:true,value:v});lockSynth();}});}"
            + "}}catch(e){}"
            + "if(!document.querySelector('base[data-hera]')){var b=document.createElement('base');b.setAttribute('data-hera','1');"
            + "b.href='https://appassets.androidplatform.net/assets/www/';(document.head||rootEl).insertBefore(b,(document.head||rootEl).firstChild);}"
            + "if(!document.getElementById('hera-companion-css')){var s=document.createElement('style');s.id='hera-companion-css';"
            + "s.textContent='"
            + "html.native-android.hera-companion .hera-hologram,html.native-android.hera-companion .hera-hologram *,html.native-android.hera-companion .hera-hologram *::before,html.native-android.hera-companion .hera-hologram *::after{animation:revert!important;transition:revert!important}"
            + "html.hera-companion .hera-hologram__opening,html.hera-companion .hera-hologram--wake-forward::after,html.hera-companion .hera-hologram__ring,html.hera-companion .hera-hologram__beams,html.hera-companion .hera-hologram-stage__fallback-ring{display:none!important;opacity:0!important;content:none!important;box-shadow:none!important;background:none!important;animation:none!important}"
            + "html.hera-companion.hera-authing .god-mode-login{display:none!important}"
            + "html.hera-companion.hera-authing .hera-screen{visibility:visible!important}"
            + "html.hera-companion .god-mode-login__hint,html.hera-companion .god-mode-login__footnote{display:none!important}"
            + "';"
            + "(document.head||rootEl).appendChild(s);}"
            + "if(!window.__heraFetchPatched&&window.HeraNative&&window.HeraNative.apiFetch){window.__heraFetchPatched=true;"
            + "var raw=window.fetch.bind(window);"
            + "window.fetch=function(input,init){try{"
            + "var url=typeof input==='string'?input:(input&&input.url)||'';"
            + "var path=url;"
            + "if(url.indexOf('http')===0){var u=new URL(url);if(u.origin===location.origin||u.hostname==='appassets.androidplatform.net'||u.hostname==='www.synexus.pro'){path=u.pathname+(u.search||'');}else{return raw(input,init);}}"
            + "if(path.charAt(0)==='/'&&path.indexOf('/api/')===0){"
            + "var method=(init&&init.method)||(input&&input.method)||'GET';"
            + "var body=(init&&init.body)!=null?String(init.body):'';"
            + "var headers={};"
            + "if(init&&init.headers){if(init.headers.forEach){init.headers.forEach(function(v,k){headers[k]=v;});}else{Object.assign(headers,init.headers);}}"
            + "if(typeof Request!=='undefined'&&input instanceof Request){input.headers.forEach(function(v,k){if(headers[k]==null)headers[k]=v;});}"
            + "return Promise.resolve().then(function(){return JSON.parse(window.HeraNative.apiFetch(method,path,body,JSON.stringify(headers)));})"
            + ".then(function(res){return new Response(res.body,{status:res.status,statusText:res.statusText||'',headers:res.headers||{'Content-Type':'application/json'}});});}"
            + "}catch(e){}return raw(input,init);};}"
            + "if(!window.__heraBindHook){window.__heraBindHook=true;"
            + "document.addEventListener('submit',function(ev){try{"
            + "var form=ev.target;if(!form||!form.classList||!form.classList.contains('god-mode-login__fields'))return;"
            + "var email='';var password='';"
            + "form.querySelectorAll('input').forEach(function(input){"
            + "if(input.type==='password')password=input.value||'';"
            + "else if((input.type==='text'||input.type==='email')&&!email)email=input.value||'';"
            + "});"
            + "if(email&&password&&window.HeraNative&&window.HeraNative.saveOwnerCredentials){window.HeraNative.saveOwnerCredentials(email,password);}"
            + "}catch(e){}},true);"
            + "var origSet=Storage.prototype.setItem;"
            + "Storage.prototype.setItem=function(k,v){origSet.apply(this,arguments);try{"
            + "if(window.HeraNative&&window.HeraNative.persistWebStorage){"
            + "if(k==='synexus_owner_grant'||String(k).indexOf('auth-token')>=0||String(k).indexOf('supabase')>=0){window.HeraNative.persistWebStorage(String(k),String(v));}"
            + "}}catch(e){}};"
            + "}"
            + "if(window.__titanHeraOwner&&document.documentElement.classList.contains('hera-authing')){"
            + "setTimeout(function(){try{"
            + "if(window.HeraNative&&window.HeraNative.hasDeviceBinding&&window.HeraNative.hasDeviceBinding())return;"
            + "if(localStorage.getItem('synexus_owner_grant'))return;"
            + "document.documentElement.classList.remove('hera-authing');"
            + "}catch(e){}},12000);}"
            + "}catch(e){}})();";
    }

    private class HeraNativeBridge {
        @JavascriptInterface
        public String apiFetch(String method, String path, String body, String headersJson) {
            HttpURLConnection connection = null;
            try {
                if (path == null || !path.startsWith("/api/")) {
                    return "{\"status\":400,\"statusText\":\"Bad Request\",\"headers\":{\"Content-Type\":\"application/json\"},\"body\":\"{\\\"error\\\":\\\"Only /api paths are allowed\\\"}\"}";
                }
                String apiOrigin = cloud.optString("apiOrigin", HERA_API_ORIGIN);
                connection = CloudHttp.open(apiOrigin + path);
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(60000);
                String verb = method == null || method.isEmpty() ? "GET" : method.toUpperCase();
                connection.setRequestMethod(verb);
                connection.setRequestProperty("Accept", "application/json, text/plain, */*");
                connection.setRequestProperty("User-Agent", "TitanHeraOwner HeraCompanion");

                String auth = extractJsonString(headersJson, "Authorization");
                if (auth == null) auth = extractJsonString(headersJson, "authorization");
                String ownerGrant = extractJsonString(headersJson, "X-Synexus-Owner-Grant");
                if (ownerGrant == null) ownerGrant = extractJsonString(headersJson, "x-synexus-owner-grant");
                try {
                    JSONObject blob = vault.load();
                    if (auth == null || auth.isEmpty()) {
                        String access = blob.optString("accessToken", "");
                        if (!access.isEmpty()) auth = "Bearer " + access;
                    }
                    if (ownerGrant == null || ownerGrant.isEmpty()) {
                        String grant = blob.optString("grant", "");
                        long grantExp = blob.optLong("grantExpiresAt", 0);
                        if (!grant.isEmpty() && grantExp > System.currentTimeMillis()) ownerGrant = grant;
                    }
                } catch (Exception ignored) {
                }
                if (auth != null && !auth.isEmpty()) connection.setRequestProperty("Authorization", auth);
                if (ownerGrant != null && !ownerGrant.isEmpty()) {
                    connection.setRequestProperty("X-Synexus-Owner-Grant", ownerGrant);
                }
                String contentType = extractJsonString(headersJson, "Content-Type");
                if (contentType == null) contentType = extractJsonString(headersJson, "content-type");

                if (!"GET".equals(verb) && !"HEAD".equals(verb) && body != null && !body.isEmpty()) {
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", contentType != null ? contentType : "application/json");
                    connection.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8));
                }

                int code = connection.getResponseCode();
                InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
                if (stream == null) stream = new ByteArrayInputStream(new byte[0]);
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int n;
                while ((n = stream.read(chunk)) >= 0) buffer.write(chunk, 0, n);
                stream.close();
                String responseBody = buffer.toString("UTF-8");
                String reason = connection.getResponseMessage();
                if (reason == null) reason = "";
                String respType = connection.getContentType();
                if (respType == null) respType = "application/json";
                return "{\"status\":" + code
                    + ",\"statusText\":" + jsonQuote(reason)
                    + ",\"headers\":{\"Content-Type\":" + jsonQuote(respType) + "}"
                    + ",\"body\":" + jsonQuote(responseBody) + "}";
            } catch (Exception error) {
                Log.e(TAG, "apiFetch failed path=" + path + " method=" + method + " err=" + error.getMessage(), error);
                String detail = error.getClass().getSimpleName() + ": " + (error.getMessage() == null ? "unknown" : error.getMessage());
                return "{\"status\":502,\"statusText\":\"Bad Gateway\",\"headers\":{\"Content-Type\":\"application/json\"},\"body\":"
                    + jsonQuote("{\"error\":\"Hera API bridge failed\",\"detail\":" + jsonQuote(detail) + "}") + "}";
            } finally {
                if (connection != null) connection.disconnect();
            }
        }

        @JavascriptInterface
        public void persistWebStorage(String key, String value) {
            vault.putWebStorage(key, value);
            if ("synexus_owner_grant".equals(key) && value != null) {
                try {
                    JSONObject record = new JSONObject(value);
                    vault.putGrant(record.optString("grant", ""), record.optLong("expiresAt", 0));
                    sessionReady = true;
                } catch (Exception ignored) {
                }
            }
        }

        @JavascriptInterface
        public void saveOwnerCredentials(String email, String password) {
            vault.putCredentials(email, password);
            worker.execute(() -> {
                CloudAuth.Result auth = new CloudAuth(vault, cloud).authenticate();
                sessionReady = auth.ok;
                needsBind = !auth.ok;
                Log.i(TAG, "deviceBound ok=" + auth.ok);
                if (auth.ok) {
                    mainHandler.post(() -> {
                        if (webView == null) return;
                        webView.evaluateJavascript(vault.restoreWebStorageScript(), null);
                        webView.evaluateJavascript(buildCompanionBoot(true), null);
                        webView.evaluateJavascript(
                            "(function(){try{document.documentElement.classList.add('hera-authing');"
                                + "var login=document.querySelector('.god-mode-login');"
                                + "if(login)login.style.display='none';"
                                + "var screen=document.querySelector('.hera-screen');"
                                + "if(screen)screen.style.visibility='visible';"
                                + "}catch(e){}})();",
                            null
                        );
                    });
                }
            });
        }

        @JavascriptInterface
        public String checkForUpdate() {
            UpdateChecker.Status status = updateChecker.check();
            try {
                JSONObject out = new JSONObject();
                out.put("updateAvailable", status.updateAvailable);
                out.put("remoteVersionCode", status.remoteVersionCode);
                out.put("remoteVersionName", status.remoteVersionName);
                out.put("apkUrl", status.apkUrl);
                out.put("detail", status.detail);
                out.put("localVersionCode", updateChecker.currentVersionCode());
                return out.toString();
            } catch (Exception error) {
                return "{\"updateAvailable\":false,\"detail\":\"check failed\"}";
            }
        }

        @JavascriptInterface
        public void installUpdate(String apkUrl) {
            mainHandler.post(() -> updateChecker.downloadAndInstall(apkUrl));
        }

        @JavascriptInterface
        public boolean hasDeviceBinding() {
            return vault.hasBinding();
        }

        @JavascriptInterface
        public String getDeviceId() {
            return vault.getOrCreateDeviceId();
        }

        @JavascriptInterface
        public boolean isHardwareVaultActive() {
            return vault.isHardwareKeystoreActive();
        }

        @JavascriptInterface
        public boolean startWakeWord(String phrase) {
            mainHandler.post(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC_REQUEST);
                    return;
                }
                HeraWakeService.start(MainActivity.this, phrase == null || phrase.isEmpty() ? "hera" : phrase);
            });
            return true;
        }

        @JavascriptInterface
        public void stopWakeWord() {
            mainHandler.post(() -> HeraWakeService.stop(MainActivity.this));
        }

        @JavascriptInterface
        public boolean wakeWordAvailable() {
            return android.speech.SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
        }

        /** Approved voice pin — companion must not silently fall back to another voice. */
        @JavascriptInterface
        public String approvedVoiceId() {
            return "marin";
        }
    }

    private WebResourceResponse proxyApiGet(WebResourceRequest request) {
        if (request.getMethod() != null
            && !"GET".equalsIgnoreCase(request.getMethod())
            && !"HEAD".equalsIgnoreCase(request.getMethod())) {
            return null;
        }
        HttpURLConnection connection = null;
        try {
            Uri uri = request.getUrl();
            String apiOrigin = cloud.optString("apiOrigin", HERA_API_ORIGIN);
            String target = apiOrigin + uri.getEncodedPath();
            if (uri.getEncodedQuery() != null) target += "?" + uri.getEncodedQuery();
            connection = CloudHttp.open(target);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Accept", "application/json, text/plain, */*");
            connection.setRequestProperty("User-Agent", "TitanHeraOwner HeraCompanion");
            Map<String, String> reqHeaders = request.getRequestHeaders();
            String auth = reqHeaders != null ? reqHeaders.get("Authorization") : null;
            String ownerGrant = reqHeaders != null ? reqHeaders.get("X-Synexus-Owner-Grant") : null;
            try {
                JSONObject blob = vault.load();
                if (auth == null || auth.isEmpty()) {
                    String access = blob.optString("accessToken", "");
                    if (!access.isEmpty()) auth = "Bearer " + access;
                }
                if (ownerGrant == null || ownerGrant.isEmpty()) {
                    String grant = blob.optString("grant", "");
                    long grantExp = blob.optLong("grantExpiresAt", 0);
                    if (!grant.isEmpty() && grantExp > System.currentTimeMillis()) ownerGrant = grant;
                }
            } catch (Exception ignored) {
            }
            if (auth != null && !auth.isEmpty()) connection.setRequestProperty("Authorization", auth);
            if (ownerGrant != null && !ownerGrant.isEmpty()) {
                connection.setRequestProperty("X-Synexus-Owner-Grant", ownerGrant);
            }
            int code = connection.getResponseCode();
            String mime = connection.getContentType();
            if (mime == null || mime.isEmpty()) mime = "application/json";
            InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) stream = new ByteArrayInputStream(new byte[0]);
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int n;
            while ((n = stream.read(chunk)) >= 0) buffer.write(chunk, 0, n);
            stream.close();
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "https://appassets.androidplatform.net");
            headers.put("Content-Type", mime);
            headers.put("Cache-Control", "no-store");
            String reason = connection.getResponseMessage();
            if (reason == null || reason.isEmpty()) reason = "OK";
            return new WebResourceResponse(
                mime.split(";")[0].trim(),
                "utf-8",
                code,
                reason,
                headers,
                new ByteArrayInputStream(buffer.toByteArray())
            );
        } catch (Exception error) {
            Map<String, String> headers = new HashMap<>();
            headers.put("Content-Type", "application/json");
            return new WebResourceResponse(
                "application/json",
                "utf-8",
                502,
                "Bad Gateway",
                headers,
                new ByteArrayInputStream("{\"error\":\"proxy failed\"}".getBytes(StandardCharsets.UTF_8))
            );
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String jsonQuote(String value) {
        if (value == null) return "\"\"";
        String escaped = value
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")
            .replace("\r", "\\r")
            .replace("\t", "\\t");
        return "\"" + escaped + "\"";
    }

    private static String extractJsonString(String json, String key) {
        if (json == null) return null;
        String needle = "\"" + key + "\"";
        int idx = json.indexOf(needle);
        if (idx < 0) return null;
        int colon = json.indexOf(':', idx + needle.length());
        if (colon < 0) return null;
        int firstQuote = json.indexOf('"', colon + 1);
        if (firstQuote < 0) return null;
        StringBuilder out = new StringBuilder();
        for (int i = firstQuote + 1; i < json.length(); i += 1) {
            char c = json.charAt(i);
            if (c == '\\' && i + 1 < json.length()) {
                out.append(json.charAt(i + 1));
                i += 1;
                continue;
            }
            if (c == '"') return out.toString();
            out.append(c);
        }
        return null;
    }

    private LinearLayout buildLoadingPanel() {
        loadingPanel = new LinearLayout(this);
        loadingPanel.setOrientation(LinearLayout.VERTICAL);
        loadingPanel.setGravity(Gravity.CENTER);
        loadingPanel.setBackgroundColor(Color.BLACK);
        loadingPanel.setPadding(48, 48, 48, 48);

        TextView title = new TextView(this);
        title.setText("Hera");
        title.setTextColor(Color.WHITE);
        title.setTextSize(28);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER_HORIZONTAL);

        loadingStatus = new TextView(this);
        loadingStatus.setText("Connecting to SyNexus…");
        loadingStatus.setTextColor(Color.parseColor("#BBBBBB"));
        loadingStatus.setTextSize(15);
        loadingStatus.setGravity(Gravity.CENTER_HORIZONTAL);
        loadingStatus.setPadding(0, 24, 0, 0);

        loadingPanel.addView(title);
        loadingPanel.addView(loadingStatus);
        return loadingPanel;
    }

    private LinearLayout buildErrorPanel() {
        errorPanel = new LinearLayout(this);
        errorPanel.setOrientation(LinearLayout.VERTICAL);
        errorPanel.setGravity(Gravity.CENTER);
        errorPanel.setBackgroundColor(Color.BLACK);
        errorPanel.setPadding(48, 48, 48, 48);
        errorPanel.setVisibility(View.GONE);

        TextView title = new TextView(this);
        title.setText("Hera");
        title.setTextColor(Color.WHITE);
        title.setTextSize(28);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER_HORIZONTAL);

        errorText = new TextView(this);
        errorText.setTextColor(Color.parseColor("#CCCCCC"));
        errorText.setTextSize(15);
        errorText.setGravity(Gravity.CENTER_HORIZONTAL);
        errorText.setPadding(0, 24, 0, 32);

        Button retry = new Button(this);
        retry.setText("Retry");
        retry.setOnClickListener(v -> {
            showLoading("Reconnecting…");
            worker.execute(() -> {
                CloudAuth.Result auth = new CloudAuth(vault, cloud).authenticate();
                sessionReady = auth.ok;
                needsBind = auth.needsBind && !auth.ok;
                mainHandler.post(this::loadHera);
            });
        });

        Button update = new Button(this);
        update.setText("Check for update");
        update.setOnClickListener(v -> worker.execute(() -> {
            UpdateChecker.Status status = updateChecker.check();
            mainHandler.post(() -> {
                if (status.updateAvailable) {
                    updateChecker.downloadAndInstall(status.apkUrl);
                } else {
                    android.widget.Toast.makeText(this, status.detail, android.widget.Toast.LENGTH_LONG).show();
                }
            });
        }));

        errorPanel.addView(title);
        errorPanel.addView(errorText);
        errorPanel.addView(retry);
        errorPanel.addView(update);
        return errorPanel;
    }

    private void showLoading(String message) {
        if (loadingStatus != null && message != null) loadingStatus.setText(message);
        if (loadingPanel != null) loadingPanel.setVisibility(View.VISIBLE);
        hideError();
    }

    private void hideLoading() {
        if (loadingPanel != null) loadingPanel.setVisibility(View.GONE);
    }

    private void showError(String message) {
        hideLoading();
        if (errorText != null) errorText.setText(message);
        if (errorPanel != null) errorPanel.setVisibility(View.VISIBLE);
    }

    private void hideError() {
        if (errorPanel != null) errorPanel.setVisibility(View.GONE);
    }

    private void loadHera() {
        hideError();
        if (webView != null) webView.loadUrl(HERA_START_URL);
    }

    private void stopCompanionAudio() {
        if (webView == null) return;
        companionPaused = true;
        final WebView target = webView;
        target.evaluateJavascript(
            "(function(){try{if(window.__heraStopMic){window.__heraStopMic();}window.dispatchEvent(new Event('pagehide'));document.dispatchEvent(new Event('visibilitychange'));if(window.speechSynthesis){window.speechSynthesis.cancel();}}catch(e){}return true;})();",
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
        if (updateChecker != null) updateChecker.dispose();
        worker.shutdownNow();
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
        webView.evaluateJavascript(
            "(function(){try{if(window.__heraResumeMic)window.__heraResumeMic();}catch(e){}})();",
            null
        );
        if (companionPaused) {
            companionPaused = false;
            // Soft resume — restore session without forcing a login wall.
            worker.execute(() -> {
                if (vault.hasBinding()) {
                    CloudAuth.Result auth = new CloudAuth(vault, cloud).authenticate();
                    sessionReady = auth.ok;
                }
                mainHandler.post(() -> {
                    if (webView != null) {
                        webView.evaluateJavascript(vault.restoreWebStorageScript(), null);
                        webView.evaluateJavascript(buildCompanionBoot(sessionReady), null);
                        // Undo the onPause mic latch or getUserMedia rejects forever.
                        webView.evaluateJavascript(
                            "(function(){try{if(window.__heraResumeMic)window.__heraResumeMic();}catch(e){}})();",
                            null
                        );
                    }
                });
            });
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != MIC_REQUEST || webView == null) return;
        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            // Mic was granted after the first attempt failed permanently in-page.
            webView.evaluateJavascript(
                "(function(){try{if(window.__heraResumeMic)window.__heraResumeMic();"
                    + "if(window.heraLiveVoice){window.heraLiveVoice.setMuted(false);window.heraLiveVoice.startListening();}}catch(e){}})();",
                null
            );
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }
}
