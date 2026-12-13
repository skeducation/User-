package com.himapps.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class HimFirebaseMessagingService extends FirebaseMessagingService {
    private static final String PREFS = "him_native_push";
    private static final String CHANNEL = "him_app_alerts";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static volatile String pendingToken = "";

    @Override public void onNewToken(String token) {
        super.onNewToken(token);
        saveFcmToken(token);
        syncToken(this);
    }

    public static void saveFcmToken(String token) {
        if (token != null) pendingToken = token;
    }

    public static void syncToken(Context context) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String idToken = p.getString("id_token", "");
        String fcmToken = pendingToken;
        if (fcmToken == null || fcmToken.isEmpty()) fcmToken = p.getString("fcm_token", "");
        if (fcmToken == null || fcmToken.isEmpty()) return;
        p.edit().putString("fcm_token", fcmToken).apply();
        if (idToken == null || idToken.isEmpty()) return;
        final String bearer = idToken, token = fcmToken;
        EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL("https://himapps000122.vercel.app/api/user-push");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(12000);
                conn.setReadTimeout(12000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("Authorization", "Bearer " + bearer);
                byte[] data = new JSONObject().put("token", token).toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) { os.write(data); }
                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) p.edit().putBoolean("token_registered", true).apply();
            } catch (Exception ignored) {
            } finally { if (conn != null) conn.disconnect(); }
        });
    }

    @Override public void onMessageReceived(RemoteMessage message) {
        super.onMessageReceived(message);
        Map<String, String> data = message.getData();
        String title = message.getNotification() != null ? message.getNotification().getTitle() : data.get("title");
        String body = message.getNotification() != null ? message.getNotification().getBody() : data.get("body");
        String url = data.get("url");
        if (title == null || title.isEmpty()) title = "HIM APP";
        if (body == null || body.isEmpty()) body = "You have a new notification";
        showNotification(title, body, url);
    }

    private void showNotification(String title, String body, String targetUrl) {
        createChannel();
        Intent open = new Intent(this, MainActivity.class);
        if (targetUrl != null && targetUrl.startsWith("/")) open.setData(Uri.parse("https://himapps000122.vercel.app" + targetUrl));
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending = PendingIntent.getActivity(this, (int) System.currentTimeMillis(), open,
            PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        android.app.Notification notification = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.him_app_icon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pending)
            .build();
        try { NotificationManagerCompat.from(this).notify((int) (System.currentTimeMillis() & 0x7fffffff), notification); }
        catch (SecurityException ignored) { /* Android notification permission may be denied by the user. */ }
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "HIM APP notifications", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("HIM APP alerts and community reminders");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }
}
