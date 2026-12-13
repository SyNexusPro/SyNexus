package com.titanai.hera;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Log;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Wireless APK update check/install for the standalone Hera companion.
 * Uses HTTPS only. Does not require USB, Cursor, or a local computer.
 */
public final class UpdateChecker {
    private static final String TAG = "HeraUpdate";

    public static final class Status {
        public final boolean updateAvailable;
        public final int remoteVersionCode;
        public final String remoteVersionName;
        public final String apkUrl;
        public final String detail;

        Status(boolean updateAvailable, int remoteVersionCode, String remoteVersionName, String apkUrl, String detail) {
            this.updateAvailable = updateAvailable;
            this.remoteVersionCode = remoteVersionCode;
            this.remoteVersionName = remoteVersionName;
            this.apkUrl = apkUrl;
            this.detail = detail;
        }
    }

    private final Activity activity;
    private final JSONObject cloud;
    private long downloadId = -1;
    private BroadcastReceiver downloadReceiver;

    public UpdateChecker(Activity activity, JSONObject cloud) {
        this.activity = activity;
        this.cloud = cloud;
    }

    public int currentVersionCode() {
        try {
            PackageInfo info = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
            return info.versionCode;
        } catch (Exception error) {
            return 0;
        }
    }

    public Status check() {
        try {
            String manifestUrl = cloud.optString(
                "updateManifestUrl",
                "https://www.synexus.pro/hera-companion/update.json"
            );
            HttpURLConnection connection = CloudHttp.open(manifestUrl);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setRequestProperty("Accept", "application/json");
            int code = connection.getResponseCode();
            if (code != 200) {
                return new Status(false, 0, "", "", "Update manifest unavailable (" + code + ").");
            }
            InputStream stream = connection.getInputStream();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            int n;
            while ((n = stream.read(chunk)) >= 0) buffer.write(chunk, 0, n);
            stream.close();
            connection.disconnect();
            JSONObject manifest = new JSONObject(buffer.toString("UTF-8"));
            int remoteCode = manifest.optInt("versionCode", 0);
            String remoteName = manifest.optString("versionName", "");
            String apkUrl = manifest.optString("apkUrl", "");
            int local = currentVersionCode();
            if (remoteCode > local && apkUrl.startsWith("https://")) {
                return new Status(true, remoteCode, remoteName, apkUrl, "Update " + remoteName + " available.");
            }
            return new Status(false, remoteCode, remoteName, apkUrl, "Hera is up to date.");
        } catch (Exception error) {
            Log.i(TAG, "check failed: " + error.getMessage());
            return new Status(false, 0, "", "", "Could not check for updates.");
        }
    }

    public void downloadAndInstall(String apkUrl) {
        if (apkUrl == null || !apkUrl.startsWith("https://")) {
            toast("Update URL is invalid.");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !activity.getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(
                android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + activity.getPackageName())
            );
            activity.startActivity(settings);
            toast("Allow installs from Hera, then try Update again.");
            return;
        }

        DownloadManager manager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            toast("Download manager unavailable.");
            return;
        }
        Uri uri = Uri.parse(apkUrl);
        DownloadManager.Request request = new DownloadManager.Request(uri);
        request.setMimeType("application/vnd.android.package-archive");
        request.setTitle("Hera update");
        request.setDescription("Downloading Hera companion update");
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, "hera-companion-update.apk");
        downloadId = manager.enqueue(request);
        toast("Downloading Hera update…");

        if (downloadReceiver != null) {
            try {
                activity.unregisterReceiver(downloadReceiver);
            } catch (Exception ignored) {
            }
        }
        downloadReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id != downloadId) return;
                installDownloadedApk(manager, id);
            }
        };
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) {
            activity.registerReceiver(downloadReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            activity.registerReceiver(downloadReceiver, filter);
        }
    }

    private void installDownloadedApk(DownloadManager manager, long id) {
        try {
            DownloadManager.Query query = new DownloadManager.Query();
            query.setFilterById(id);
            Cursor cursor = manager.query(query);
            if (cursor == null || !cursor.moveToFirst()) return;
            int statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
            int uriIdx = cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI);
            int status = cursor.getInt(statusIdx);
            String localUri = cursor.getString(uriIdx);
            cursor.close();
            if (status != DownloadManager.STATUS_SUCCESSFUL || localUri == null) {
                toast("Update download failed.");
                return;
            }
            File file = new File(Uri.parse(localUri).getPath());
            Uri contentUri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                file
            );
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(contentUri, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(install);
        } catch (Exception error) {
            Log.e(TAG, "install failed: " + error.getMessage());
            toast("Could not open the update installer.");
        }
    }

    private void toast(String message) {
        activity.runOnUiThread(() -> Toast.makeText(activity, message, Toast.LENGTH_LONG).show());
    }

    public void dispose() {
        if (downloadReceiver != null) {
            try {
                activity.unregisterReceiver(downloadReceiver);
            } catch (Exception ignored) {
            }
            downloadReceiver = null;
        }
    }
}
