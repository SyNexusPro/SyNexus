package com.titanai.hera;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Iterator;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Device-bound owner session vault for the standalone companion.
 * Uses Android Keystore hardware-backed AES-256-GCM master key (v2) with
 * seamless migration from legacy v1 SharedPreferences encryption.
 * No secret values are logged.
 */
public final class OwnerVault {
    private static final String PREFS = "hera_owner_vault_v1";
    private static final String KEY_BLOB_V1 = "blob";
    private static final String KEY_BLOB_V2 = "blob_ks_v2";
    private static final String KEY_SECRET = "secret";
    private static final String KEY_DEVICE_ID = "device_id";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "hera_owner_vault_master_v2";

    private final Context appContext;
    private final SharedPreferences prefs;
    private final SecretKey keystoreKey;
    private final SecretKeySpec legacyKey;

    public OwnerVault(Context context) {
        this.appContext = context.getApplicationContext();
        this.prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.keystoreKey = getOrCreateKeystoreKey();
        this.legacyKey = loadLegacyKeyIfPresent();
    }

    private static SecretKey getOrCreateKeystoreKey() {
        try {
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            if (ks.containsAlias(KEY_ALIAS)) {
                KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
                if (entry instanceof KeyStore.SecretKeyEntry) {
                    return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
                }
            }
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
            KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build();
            generator.init(spec);
            return generator.generateKey();
        } catch (Throwable error) {
            return null;
        }
    }

    private SecretKeySpec loadLegacyKeyIfPresent() {
        try {
            String existing = prefs.getString(KEY_SECRET, null);
            if (existing == null || existing.length() < 32) return null;
            byte[] seed = Base64.decode(existing, Base64.NO_WRAP);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(seed);
            digest.update(("com.titanai.hera:" + appContext.getPackageName()).getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(digest.digest(), "AES");
        } catch (Exception error) {
            return null;
        }
    }

    private SecretKeySpec deriveFallbackKey() {
        try {
            String existing = prefs.getString(KEY_SECRET, null);
            if (existing == null || existing.length() < 32) {
                byte[] raw = new byte[32];
                new SecureRandom().nextBytes(raw);
                existing = Base64.encodeToString(raw, Base64.NO_WRAP);
                prefs.edit().putString(KEY_SECRET, existing).apply();
            }
            byte[] seed = Base64.decode(existing, Base64.NO_WRAP);
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            digest.update(seed);
            digest.update(("com.titanai.hera:" + appContext.getPackageName()).getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(digest.digest(), "AES");
        } catch (Exception error) {
            byte[] raw = new byte[32];
            new SecureRandom().nextBytes(raw);
            return new SecretKeySpec(raw, "AES");
        }
    }

    public synchronized String getOrCreateDeviceId() {
        String existing = prefs.getString(KEY_DEVICE_ID, null);
        if (existing != null && existing.trim().length() >= 16) return existing.trim();
        String fresh = "hera-android-" + UUID.randomUUID().toString();
        prefs.edit().putString(KEY_DEVICE_ID, fresh).apply();
        return fresh;
    }

    public boolean isHardwareKeystoreActive() {
        return keystoreKey != null;
    }

    private static JSONObject decryptBlob(String packed, SecretKey key) {
        try {
            if (packed == null || packed.isEmpty() || key == null) return null;
            byte[] all = Base64.decode(packed, Base64.NO_WRAP);
            if (all.length < 13) return null;
            byte[] iv = new byte[12];
            System.arraycopy(all, 0, iv, 0, 12);
            byte[] cipherBytes = new byte[all.length - 12];
            System.arraycopy(all, 12, cipherBytes, 0, cipherBytes.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
            byte[] plain = cipher.doFinal(cipherBytes);
            return new JSONObject(new String(plain, StandardCharsets.UTF_8));
        } catch (Exception error) {
            return null;
        }
    }

    public synchronized JSONObject load() {
        if (keystoreKey != null) {
            String v2 = prefs.getString(KEY_BLOB_V2, null);
            JSONObject parsed = decryptBlob(v2, keystoreKey);
            if (parsed != null) return parsed;
            // Seamless one-time migration from legacy v1 blob into Android Keystore v2.
            String v1 = prefs.getString(KEY_BLOB_V1, null);
            JSONObject migrated = decryptBlob(v1, legacyKey);
            if (migrated != null) {
                save(migrated);
                prefs.edit().remove(KEY_BLOB_V1).remove(KEY_SECRET).apply();
                return migrated;
            }
            return new JSONObject();
        }
        String v1 = prefs.getString(KEY_BLOB_V1, null);
        JSONObject parsed = decryptBlob(v1, legacyKey != null ? legacyKey : deriveFallbackKey());
        return parsed != null ? parsed : new JSONObject();
    }

    public synchronized void save(JSONObject blob) {
        try {
            if (keystoreKey != null) {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, keystoreKey);
                byte[] iv = cipher.getIV();
                byte[] encrypted = cipher.doFinal(blob.toString().getBytes(StandardCharsets.UTF_8));
                byte[] packed = new byte[iv.length + encrypted.length];
                System.arraycopy(iv, 0, packed, 0, iv.length);
                System.arraycopy(encrypted, 0, packed, iv.length, encrypted.length);
                prefs.edit()
                    .putString(KEY_BLOB_V2, Base64.encodeToString(packed, Base64.NO_WRAP))
                    .remove(KEY_BLOB_V1)
                    .remove(KEY_SECRET)
                    .apply();
                return;
            }
            SecretKeySpec fallback = legacyKey != null ? legacyKey : deriveFallbackKey();
            byte[] iv = new byte[12];
            new SecureRandom().nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, fallback, new GCMParameterSpec(128, iv));
            byte[] encrypted = cipher.doFinal(blob.toString().getBytes(StandardCharsets.UTF_8));
            byte[] packed = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, packed, 0, iv.length);
            System.arraycopy(encrypted, 0, packed, iv.length, encrypted.length);
            prefs.edit().putString(KEY_BLOB_V1, Base64.encodeToString(packed, Base64.NO_WRAP)).apply();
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

    /** Once refresh token + device-bound grant are established, scrub raw password from disk. */
    public void clearRawPassword() {
        try {
            JSONObject blob = load();
            if (blob.has("password")) {
                blob.remove("password");
                save(blob);
            }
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
