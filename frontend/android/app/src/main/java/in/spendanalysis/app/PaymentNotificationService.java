package in.spendanalysis.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Notices payments as they happen, from the notifications of Google Pay, PhonePe and Paytm only. Android starts this
 * only after the user allows it in system settings, and it keeps nothing until they also turn alerts on in the app.
 * It never uses the network and never logs what it reads.
 */
public class PaymentNotificationService extends NotificationListenerService {
    /** Set while the app is open, so a new payment appears straight away. */
    static volatile Runnable onNewAlert;

    @Override
    public void onListenerConnected() {
        // Payments that arrived while Android had this service stopped may still be in the notification shade
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active == null) return;
            for (StatusBarNotification n : active) handle(n);
        } catch (RuntimeException e) {
            // Android can refuse while it is still connecting; new notifications arrive as usual
        }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification n) {
        handle(n);
    }

    private void handle(StatusBarNotification n) {
        if (n == null) return;
        String app = AlertText.appFor(n.getPackageName());
        if (app == null || AlertStore.owner(this) == null) return;
        Notification notification = n.getNotification();
        if (notification == null || (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Bundle extras = notification.extras;
        String title = read(extras, Notification.EXTRA_TITLE);
        String text = read(extras, Notification.EXTRA_BIG_TEXT);
        if (text.isEmpty()) text = read(extras, Notification.EXTRA_TEXT);
        if (!AlertText.isWorthKeeping(title, text)) return;

        if (AlertStore.add(this, app, n.getKey(), title, text, n.getPostTime())) {
            Runnable listener = onNewAlert;
            if (listener != null) listener.run();
        }
    }

    private static String read(Bundle extras, String key) {
        CharSequence value = extras == null ? null : extras.getCharSequence(key);
        String s = value == null ? "" : value.toString().trim();
        return s.length() > 500 ? s.substring(0, 500) : s;
    }
}
