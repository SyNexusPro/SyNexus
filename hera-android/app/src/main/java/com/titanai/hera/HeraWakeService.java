package com.titanai.hera;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import androidx.core.app.NotificationCompat;

/**
 * Foreground wake-word service so “Titan” / “Hera” can activate while the app
 * is minimized, subject to Android microphone foreground-service rules.
 */
public class HeraWakeService extends Service {
    public static final String ACTION_WAKE = "com.titanai.hera.action.WAKE";
    public static final String EXTRA_PHRASE = "phrase";
    public static final String EXTRA_REMAINDER = "remainder";
    public static final String EXTRA_ERROR = "error";

    private static final String TAG = "HeraWakeService";
    private static final String CHANNEL = "hera_wake";
    private static final int NOTE_ID = 7142;

    private HeraWakeEngine engine;

    public static void start(Context context, String phrase) {
        Intent intent = new Intent(context, HeraWakeService.class);
        intent.putExtra(EXTRA_PHRASE, phrase == null ? "hera" : phrase);
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
        else context.startService(intent);
    }

    public static void stop(Context context) {
        context.stopService(new Intent(context, HeraWakeService.class));
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel();
        Notification notification = buildNotification("Listening for Titan / Hera");
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTE_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        } else {
            startForeground(NOTE_ID, notification);
        }
        engine = new HeraWakeEngine(this, new HeraWakeEngine.Listener() {
            @Override
            public void onWake(String phrase, String remainder) {
                Log.i(TAG, "wake detected");
                Intent wake = new Intent(ACTION_WAKE);
                wake.setPackage(getPackageName());
                wake.putExtra(EXTRA_PHRASE, phrase);
                wake.putExtra(EXTRA_REMAINDER, remainder == null ? "" : remainder);
                sendBroadcast(wake);
                // Bring companion to front for conversation.
                Intent launch = new Intent(HeraWakeService.this, MainActivity.class);
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                launch.putExtra("heraWakeRemainder", remainder == null ? "" : remainder);
                startActivity(launch);
                stopSelf();
            }

            @Override
            public void onError(String message) {
                Log.w(TAG, message);
                Intent err = new Intent(ACTION_WAKE);
                err.setPackage(getPackageName());
                err.putExtra(EXTRA_ERROR, message);
                sendBroadcast(err);
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String phrase = intent != null ? intent.getStringExtra(EXTRA_PHRASE) : "hera";
        if (engine != null) engine.start(phrase);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (engine != null) engine.stop();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL,
            "Hera wake word",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("On-device listening for Titan / Hera");
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0)
        );
        return new NotificationCompat.Builder(this, CHANNEL)
            .setContentTitle("Hera")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(pending)
            .setOngoing(true)
            .build();
    }
}
