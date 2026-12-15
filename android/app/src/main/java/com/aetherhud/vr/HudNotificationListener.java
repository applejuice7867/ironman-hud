package com.aetherhud.vr;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Real Android NotificationListenerService streaming live system notifications,
 * active status-bar notifications, media now-playing metadata, and incoming call
 * alerts directly into the AETHER HUD overlay — with 2-way dismissal sync.
 */
public class HudNotificationListener extends NotificationListenerService {

    public interface NotificationCallback {
        void onNotification(String key, String app, String title, String body, String time);
        void onNotificationRemoved(String key);
        void onMediaMetadata(String title, String artist);
        void onIncomingCall(String caller);
    }

    public static volatile NotificationCallback callback = null;
    public static volatile HudNotificationListener activeInstance = null;

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        activeInstance = this;
    }

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        if (activeInstance == this) {
            activeInstance = null;
        }
    }

    public static String getActiveNotificationsJson() {
        HudNotificationListener svc = activeInstance;
        JSONArray arr = new JSONArray();
        if (svc == null) return arr.toString();
        try {
            StatusBarNotification[] list = svc.getActiveNotifications();
            if (list == null) return arr.toString();
            SimpleDateFormat fmt = new SimpleDateFormat("HH:mm", Locale.US);
            for (StatusBarNotification sbn : list) {
                if (sbn == null || sbn.getNotification() == null) continue;
                Notification n = sbn.getNotification();
                if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) continue;
                Bundle extras = n.extras;
                if (extras == null) continue;
                CharSequence titleSeq = extras.getCharSequence(Notification.EXTRA_TITLE);
                if (titleSeq == null || titleSeq.toString().trim().isEmpty()) continue;
                CharSequence bodySeq = extras.getCharSequence(Notification.EXTRA_TEXT);
                if (bodySeq == null) bodySeq = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

                String pkg = sbn.getPackageName();
                if ("com.aetherhud.vr".equals(pkg)) continue;
                String appName = extractAppName(pkg);

                JSONObject obj = new JSONObject();
                obj.put("id", sbn.getKey());
                obj.put("app", appName);
                obj.put("title", titleSeq.toString().trim());
                obj.put("body", bodySeq != null ? bodySeq.toString().trim() : "");
                obj.put("time", fmt.format(new Date(sbn.getPostTime())));
                obj.put("priority", Notification.CATEGORY_CALL.equals(n.category) || Notification.CATEGORY_MESSAGE.equals(n.category) ? "high" : "normal");
                arr.put(obj);
                if (arr.length() >= 12) break;
            }
        } catch (Exception ignored) {}
        return arr.toString();
    }

    public static boolean dismissByKey(String key) {
        HudNotificationListener svc = activeInstance;
        if (svc == null || key == null || key.isEmpty()) return false;
        try {
            svc.cancelNotification(key);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String extractAppName(String pkg) {
        if (pkg == null) return "SYSTEM";
        if (pkg.contains("whatsapp")) return "WHATSAPP";
        if (pkg.contains("discord")) return "DISCORD";
        if (pkg.contains("gm") || pkg.contains("gmail")) return "GMAIL";
        if (pkg.contains("messaging") || pkg.contains("mms") || pkg.contains("sms")) return "MESSAGES";
        if (pkg.contains("spotify")) return "SPOTIFY";
        if (pkg.contains("youtube")) return "YOUTUBE";
        if (pkg.contains("instagram")) return "INSTAGRAM";
        if (pkg.contains("telegram")) return "TELEGRAM";
        if (pkg.contains("maps")) return "MAPS";
        if (pkg.contains("dialer") || pkg.contains("telecom") || pkg.contains("incallui")) return "PHONE";
        int dot = pkg.lastIndexOf('.');
        return (dot >= 0 ? pkg.substring(dot + 1) : pkg).toUpperCase(Locale.US);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        String pkg = sbn.getPackageName();
        if ("com.aetherhud.vr".equals(pkg)) return;

        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extras = n.extras;
        if (extras == null) return;
        CharSequence titleSeq = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (titleSeq == null || titleSeq.toString().trim().isEmpty()) return;
        CharSequence bodySeq = extras.getCharSequence(Notification.EXTRA_TEXT);
        if (bodySeq == null) bodySeq = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

        String title = titleSeq.toString().trim();
        String body = bodySeq != null ? bodySeq.toString().trim() : "";
        String appName = extractAppName(pkg);
        String timeStr = new SimpleDateFormat("HH:mm", Locale.US).format(new Date(sbn.getPostTime()));

        NotificationCallback cb = callback;
        if (cb == null) return;

        // Forward real Media Playback metadata to the Spatial Audio Deck!
        boolean isMedia = Notification.CATEGORY_TRANSPORT.equals(n.category)
            || extras.containsKey(Notification.EXTRA_MEDIA_SESSION);
        if (isMedia) {
            cb.onMediaMetadata(title, body.isEmpty() ? appName : body);
            return;
        }

        // Forward real Incoming Call alert to the Phone Calls HUD module!
        if (Notification.CATEGORY_CALL.equals(n.category)) {
            cb.onIncomingCall(title);
        }

        cb.onNotification(sbn.getKey(), appName, title, body, timeStr);
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        if (sbn == null) return;
        NotificationCallback cb = callback;
        if (cb != null) {
            cb.onNotificationRemoved(sbn.getKey());
        }
    }
}
