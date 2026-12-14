package in.spendanalysis.app;

import static org.junit.Assert.*;

import org.junit.Test;

public class AlertTextTest {
    @Test
    public void onlyThreePaymentAppsAreRead() {
        assertEquals("Google Pay", AlertText.appFor("com.google.android.apps.nbu.paisa.user"));
        assertEquals("PhonePe", AlertText.appFor("com.phonepe.app"));
        assertEquals("Paytm", AlertText.appFor("net.one97.paytm"));
        for (String other : new String[] {"com.whatsapp", "com.google.android.apps.messaging", "com.phonepe.app.fake", "", null}) assertNull(AlertText.appFor(other));
    }

    @Test
    public void onlyTextWithAnAmountIsKept() {
        assertTrue(AlertText.isWorthKeeping("₹45.00 paid to Sharma Canteen", ""));
        assertTrue(AlertText.isWorthKeeping("Payment successful", "Rs. 120 sent to Ravi"));
        assertTrue(AlertText.isWorthKeeping("", "INR 20 received"));
        assertFalse(AlertText.isWorthKeeping("Ravi sent you a message", "See you at 5"));
        assertFalse(AlertText.isWorthKeeping("Offers 50% off", "hours 24"));
    }

    @Test
    public void codesAndPinsAreNeverKept() {
        assertFalse(AlertText.isWorthKeeping("OTP 123456", "for your payment of ₹500"));
        assertFalse(AlertText.isWorthKeeping("₹500", "Your verification code is 8812"));
        assertFalse(AlertText.isWorthKeeping("₹500", "Enter UPI PIN to pay"));
    }

    @Test
    public void aRepostIsOnePaymentButTheSameTextLaterIsAnother() {
        assertTrue(AlertText.isRepeat("a", 1000, "a", 1000));
        assertTrue(AlertText.isRepeat("a", 1000, "a", 31000));
        assertFalse(AlertText.isRepeat("a", 1000, "a", 1000 + 11 * 60 * 1000));
        assertFalse(AlertText.isRepeat("a", 1000, "b", 1000));
    }
}
