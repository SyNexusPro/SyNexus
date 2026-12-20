package com.titanai.hera;

import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Silent owner authentication against live SyNexus + Supabase.
 * Runs off the UI thread. No secrets are logged.
 */
public final class CloudAuth {
    private static final String TAG = "HeraCloudAuth";

    public static final class Result {
        public final boolean ok;
        public final String detail;
        public final boolean needsBind;

        Result(boolean ok, String detail, boolean needsBind) {
            this.ok = ok;
            this.detail = detail;
            this.needsBind = needsBind;
        }
    }

    private final OwnerVault vault;
    private final JSONObject cloud;

    public CloudAuth(OwnerVault vault, JSONObject cloud) {
        this.vault = vault;
        this.cloud = cloud;
    }

    public Result authenticate() {
        try {
            if (!vault.hasBinding()) {
                return new Result(false, "Device not bound yet.", true);
            }
            JSONObject blob = vault.load();
            String apiOrigin = cloud.optString("apiOrigin", MainActivity.HERA_API_ORIGIN);
            String supabaseUrl = cloud.optString("supabaseUrl", "").replaceAll("/$", "");
            String supabaseAnon = cloud.optString("supabaseAnonKey", "");

            String access = blob.optString("accessToken", "");
            String refresh = blob.optString("refreshToken", "");
            long sessionExp = blob.optLong("sessionExpiresAt", 0);
            if ((access.isEmpty() || sessionExp < System.currentTimeMillis() + 60_000) && !refresh.isEmpty()
                && !supabaseUrl.isEmpty() && !supabaseAnon.isEmpty()) {
                JSONObject refreshed = supabaseRefresh(supabaseUrl, supabaseAnon, refresh);
                if (refreshed != null) {
                    access = refreshed.optString("access_token", access);
                    refresh = refreshed.optString("refresh_token", refresh);
                    long expiresIn = refreshed.optLong("expires_in", 3600);
                    vault.putSession(access, refresh, System.currentTimeMillis() + expiresIn * 1000L);
                    persistSupabaseWeb(supabaseUrl, access, refresh, expiresIn);
                }
            }

            if (access.isEmpty()) {
                String email = blob.optString("email", "");
                String password = blob.optString("password", "");
                if (email.isEmpty() || password.isEmpty() || supabaseUrl.isEmpty() || supabaseAnon.isEmpty()) {
                    return new Result(false, "Missing stored owner session.", true);
                }
                JSONObject signed = supabasePassword(supabaseUrl, supabaseAnon, email, password);
                if (signed == null) {
                    return new Result(false, "Could not renew owner session.", true);
                }
                access = signed.optString("access_token", "");
                refresh = signed.optString("refresh_token", "");
                long expiresIn = signed.optLong("expires_in", 3600);
                vault.putSession(access, refresh, System.currentTimeMillis() + expiresIn * 1000L);
                persistSupabaseWeb(supabaseUrl, access, refresh, expiresIn);
            }

            if (access.isEmpty()) {
                return new Result(false, "Owner access token missing.", true);
            }

            String existingGrant = blob.optString("grant", "");
            String deviceId = vault.getOrCreateDeviceId();
            String deviceLabel = (android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL).trim();
            JSONObject unlockPayload = new JSONObject();
            if (!existingGrant.isEmpty()) unlockPayload.put("grant", existingGrant);
            unlockPayload.put("deviceId", deviceId);
            unlockPayload.put("deviceLabel", deviceLabel.isEmpty() ? "Hera Companion" : deviceLabel);
            unlockPayload.put("platform", "android");

            JSONObject unlock = postJson(
                apiOrigin + "/api/owner-unlock",
                unlockPayload.toString(),
                "Bearer " + access,
                "application/json"
            );
            if (unlock == null || !unlock.optBoolean("ok", false)) {
                // Fallback: password unlock if bearer path failed (initial bind only).
                String email = blob.optString("email", "");
                String password = blob.optString("password", "");
                if (!email.isEmpty() && !password.isEmpty()) {
                    JSONObject body = new JSONObject();
                    body.put("email", email);
                    body.put("password", password);
                    if (!existingGrant.isEmpty()) body.put("grant", existingGrant);
                    body.put("deviceId", deviceId);
                    body.put("deviceLabel", deviceLabel.isEmpty() ? "Hera Companion" : deviceLabel);
                    body.put("platform", "android");
                    unlock = postJson(apiOrigin + "/api/owner-unlock", body.toString(), null, "application/json");
                }
            }
            if (unlock == null || !unlock.optBoolean("ok", false)) {
                return new Result(false, "Owner unlock rejected by SyNexus.", true);
            }
            String grant = unlock.optString("grant", "");
            long expiresAt = unlock.optLong("expiresAt", 0);
            vault.putGrant(grant, expiresAt);
            // Once refresh token + device-bound grant are established, scrub raw password from disk.
            if (!refresh.isEmpty() && !grant.isEmpty()) {
                vault.clearRawPassword();
            }
            return new Result(true, "Owner session restored.", false);
        } catch (Exception error) {
            Log.e(TAG, "authenticate failed: " + error.getMessage());
            return new Result(false, "Authentication failed.", true);
        }
    }

    private void persistSupabaseWeb(String supabaseUrl, String access, String refresh, long expiresInSec) {
        try {
            // Supabase JS v2 stores session under sb-<project-ref>-auth-token
            String host = new URL(supabaseUrl).getHost();
            String ref = host.contains(".") ? host.substring(0, host.indexOf('.')) : host;
            ref = ref.toLowerCase(Locale.US);
            JSONObject session = new JSONObject();
            session.put("access_token", access);
            session.put("refresh_token", refresh);
            session.put("token_type", "bearer");
            session.put("expires_in", expiresInSec);
            session.put("expires_at", (System.currentTimeMillis() / 1000L) + expiresInSec);
            JSONObject wrapper = new JSONObject();
            wrapper.put("currentSession", session);
            wrapper.put("expiresAt", (System.currentTimeMillis() / 1000L) + expiresInSec);
            vault.putWebStorage("sb-" + ref + "-auth-token", session.toString());
            // Also common flat form used by newer clients:
            vault.putWebStorage("supabase.auth.token", session.toString());
        } catch (Exception ignored) {
            try {
                JSONObject session = new JSONObject();
                session.put("access_token", access);
                session.put("refresh_token", refresh);
                session.put("expires_at", (System.currentTimeMillis() / 1000L) + expiresInSec);
                vault.putWebStorage("supabase.auth.token", session.toString());
            } catch (Exception ignored2) {
            }
        }
    }

    private static JSONObject supabasePassword(String supabaseUrl, String anon, String email, String password) {
        try {
            JSONObject body = new JSONObject();
            body.put("email", email);
            body.put("password", password);
            return postJson(
                supabaseUrl + "/auth/v1/token?grant_type=password",
                body.toString(),
                null,
                "application/json",
                anon
            );
        } catch (Exception error) {
            return null;
        }
    }

    private static JSONObject supabaseRefresh(String supabaseUrl, String anon, String refreshToken) {
        try {
            JSONObject body = new JSONObject();
            body.put("refresh_token", refreshToken);
            return postJson(
                supabaseUrl + "/auth/v1/token?grant_type=refresh_token",
                body.toString(),
                null,
                "application/json",
                anon
            );
        } catch (Exception error) {
            return null;
        }
    }

    private static JSONObject postJson(String url, String body, String authorization, String contentType) {
        return postJson(url, body, authorization, contentType, null);
    }

    private static JSONObject postJson(
        String url,
        String body,
        String authorization,
        String contentType,
        String apiKey
    ) {
        HttpURLConnection connection = null;
        try {
            connection = CloudHttp.open(url);
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(30000);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", contentType);
            connection.setRequestProperty("Accept", "application/json");
            if (authorization != null) connection.setRequestProperty("Authorization", authorization);
            if (apiKey != null) {
                connection.setRequestProperty("apikey", apiKey);
                if (authorization == null) connection.setRequestProperty("Authorization", "Bearer " + apiKey);
            }
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            OutputStream os = connection.getOutputStream();
            os.write(bytes);
            os.close();
            int code = connection.getResponseCode();
            InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream == null) return null;
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            int n;
            while ((n = stream.read(chunk)) >= 0) buffer.write(chunk, 0, n);
            stream.close();
            if (code >= 400) return null;
            return new JSONObject(buffer.toString("UTF-8"));
        } catch (Exception error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
