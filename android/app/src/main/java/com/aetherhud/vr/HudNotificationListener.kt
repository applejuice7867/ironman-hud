package com.aetherhud.vr

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Real Android NotificationListenerService that streams live incoming notifications
 * straight to the floating Google Cardboard HUD widgets.
 */
class HudNotificationListener : NotificationListenerService() {

    companion object {
        @Volatile
        var onNotificationPostedCallback: ((app: String, title: String, body: String) -> Unit)? = null
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: return
        val body = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        val appName = sbn.packageName.substringAfterLast('.').uppercase()
        onNotificationPostedCallback?.invoke(appName, title, body)
    }
}
