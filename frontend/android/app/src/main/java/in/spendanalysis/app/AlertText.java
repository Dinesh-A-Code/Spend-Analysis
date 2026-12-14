package in.spendanalysis.app;

import java.util.regex.Pattern;

/** The few decisions made about a notification before it is kept. Plain Java, so it can be tested without a phone. */
final class AlertText {
    private static final Pattern MONEY = Pattern.compile("(₹|\\bRs\\b\\.?|\\bINR\\b)\\s*[0-9]", Pattern.CASE_INSENSITIVE);
    private static final Pattern SECRET = Pattern.compile("\\bOTP\\b|one[- ]time (password|pin)|verification code|\\bMPIN\\b|UPI PIN", Pattern.CASE_INSENSITIVE);
    private static final long REPEAT_MS = 10 * 60 * 1000;

    private AlertText() {}

    /** The payment app behind a package name, or null for every other app on the phone. */
    static String appFor(String packageName) {
        if (packageName == null) return null;
        switch (packageName) {
            case "com.google.android.apps.nbu.paisa.user": return "Google Pay";
            case "com.phonepe.app": return "PhonePe";
            case "net.one97.paytm": return "Paytm";
            default: return null;
        }
    }

    /** Only text with an amount is kept, and never anything that looks like a code or PIN. */
    static boolean isWorthKeeping(String title, String text) {
        String all = title + "\n" + text;
        return MONEY.matcher(all).find() && !SECRET.matcher(all).find();
    }

    /** Apps often post the same notification again a moment later; the same text much later is a new payment. */
    static boolean isRepeat(String oldMark, long oldAt, String mark, long at) {
        return oldMark.equals(mark) && Math.abs(at - oldAt) < REPEAT_MS;
    }
}
