package com.aetherhud.vr;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Real Android NotificationListenerService streaming live system notifications
 * straight into the Google Cardboard HUD overlay.
 */
public class HudNotificationListener extends NotificationListenerService {

    public interface NotificationCallback {
        void onNotification(String app, String title, String body);
    }

    public static volatile NotificationCallback callback = null;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        Bundle extras = sbn.getNotification().extras;
        if (extras == null) return;
        CharSequence titleSeq = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (titleSeq == null) return;
        CharSequence bodySeq = extras.getCharSequence(Notification.EXTRA_TEXT);
        String title = titleSeq.toString();
        String body = bodySeq != null ? bodySeq.toString() : "";
        String pkg = sbn.getPackageName();
        int dot = pkg.lastIndexOf('.');
        String appName = (dot >= 0 ? pkg.substring(dot + 1) : pkg).toUpperCase();

        NotificationCallback cb = callback;
        if (cb != null) {
            cb.onNotification(appName, title, body);
        }
    }
}
