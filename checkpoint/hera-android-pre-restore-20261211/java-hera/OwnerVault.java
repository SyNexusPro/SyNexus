package com.titanai.hera;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Iterator;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Device-bound owner session vault for the standalone companion.
 * App-private SharedPreferences + AES-GCM. No secret values are logged.
 */
public final class OwnerVault {
    private static final String PREFS = "hera_owner_vault_v1";
    private static final String KEY_BLOB = "blob";
    private static final String KEY_SECRET = "secret";

    private final SharedPreferences prefs;
    private final SecretKeySpec key;

    public OwnerVault(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        key = new SecretKeySpec(deriveKey(context), "AES");
    }

    private static byte[] deriveKey(Context context) {
        try {
            SharedPreferences seedPrefs =
                context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String existing = seedPrefs.getString(KEY_SECRET, null);
            if (existing == null || existing.length() < 32) {
                byte[] raw = new byte[32];
                new SecureRandom().nextBytes(raw);
                existing = Base64.encodeToString(raw, Base64.NO_WRAP);
                seedPrefs.edit().putString(KEY_SECRET, existing).apply();
            }
            byte[] seed = Base64.decode(existing, Base64.NO_WRAP);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(seed);
            digest.update(("com.titanai.hera:" + context.getPackageName()).getBytes(StandardCharsets.UTF_8));
            return digest.digest();
        } catch (Exception error) {
            try {
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                return digest.digest(("fallback:" + context.getPackageName()).getBytes(StandardCharsets.UTF_8));
            } catch (Exception fatal) {
                byte[] raw = new byte[32];
                new SecureRandom().nextBytes(raw);
                return raw;
            }
        }
    }

    public synchronized JSONObject load() {
        try {
            String packed = prefs.getString(KEY_BLOB, null);
            if (packed == null || packed.isEmpty()) return new JSONObject();
            byte[] all = Base64.decode(packed, Base64.NO_WRAP);
            if (all.length < 13) return new JSONObject();
            byte[] iv = new byte[12];
            System.arraycopy(all, 0, iv, 0, 12);
            byte[] cipherBytes = new byte[all.length - 12];
            System.arraycopy(all, 12, cipherBytes, 0, cipherBytes.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            byte[] plain = cipher.doFinal(cipherBytes);
            return new JSONObject(new String(plain, StandardCharsets.UTF_8));
        } catch (Exception error) {
            return new JSONObject();
        }
    }

    public synchronized void save(JSONObject blob) {
        try {
            byte[] iv = new byte[12];
            new SecureRandom().nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
            byte[] encrypted = cipher.doFinal(blob.toString().getBytes(StandardCharsets.UTF_8));
            byte[] packed = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, packed, 0, iv.length);
            System.arraycopy(encrypted, 0, packed, iv.length, encrypted.length);
            prefs.edit().putString(KEY_BLOB, Base64.encodeToString(packed, Base64.NO_WRAP)).apply();
        } catch (Exception ignored) {
        }
    }

    public void putWebStorage(String key, String value) {
        try {
            JSONObject blob = load();
            JSONObject web = blob.optJSONObject("web");
            if (web == null) web = new JSONObject();
            if (value == null) web.remove(key);
            else web.put(key, value);
            blob.put("web", web);
            save(blob);
        } catch (Exception ignored) {
        }
    }

    public void putCredentials(String email, String password) {
        try {
            JSONObject blob = load();
            blob.put("email", email == null ? "" : email.trim());
            blob.put("password", password == null ? "" : password);
            blob.put("boundAt", System.currentTimeMillis());
            save(blob);
        } catch (Exception ignored) {
        }
    }

    public void putSession(String accessToken, String refreshToken, long expiresAt) {
        try {
            JSONObject blob = load();
            blob.put("accessToken", accessToken == null ? "" : accessToken);
            blob.put("refreshToken", refreshToken == null ? "" : refreshToken);
            blob.put("sessionExpiresAt", expiresAt);
            save(blob);
        } catch (Exception ignored) {
        }
    }

    public void putGrant(String grant, long expiresAt) {
        try {
            JSONObject blob = load();
            blob.put("grant", grant == null ? "" : grant);
            blob.put("grantExpiresAt", expiresAt);
            JSONObject web = blob.optJSONObject("web");
            if (web == null) web = new JSONObject();
            JSONObject record = new JSONObject();
            record.put("grant", grant);
            record.put("expiresAt", expiresAt);
            web.put("synexus_owner_grant", record.toString());
            blob.put("web", web);
            save(blob);
        } catch (Exception ignored) {
        }
    }

    public boolean hasBinding() {
        JSONObject blob = load();
        String email = blob.optString("email", "");
        String password = blob.optString("password", "");
        String refresh = blob.optString("refreshToken", "");
        String grant = blob.optString("grant", "");
        return (email.length() > 0 && password.length() > 0)
            || refresh.length() > 0
            || (grant.length() > 0 && blob.optLong("grantExpiresAt", 0) > System.currentTimeMillis());
    }

    public String restoreWebStorageScript() {
        try {
            JSONObject blob = load();
            JSONObject web = blob.optJSONObject("web");
            StringBuilder js = new StringBuilder("(function(){try{");
            if (web != null) {
                Iterator<String> keys = web.keys();
                while (keys.hasNext()) {
                    String storageKey = keys.next();
                    String value = web.optString(storageKey, null);
                    if (value == null) continue;
                    js.append("localStorage.setItem(")
                        .append(jsonQuote(storageKey))
                        .append(",")
                        .append(jsonQuote(value))
                        .append(");");
                }
            }
            String grant = blob.optString("grant", "");
            long grantExp = blob.optLong("grantExpiresAt", 0);
            if (grant.length() > 0 && grantExp > System.currentTimeMillis()) {
                JSONObject record = new JSONObject();
                record.put("grant", grant);
                record.put("expiresAt", grantExp);
                js.append("localStorage.setItem('synexus_owner_grant',")
                    .append(jsonQuote(record.toString()))
                    .append(");");
            }
            js.append("localStorage.setItem('synexus_plan','PRO');");
            js.append("}catch(e){}return true;})();");
            return js.toString();
        } catch (Exception error) {
            return "(function(){return false;})();";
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
}
