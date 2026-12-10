package in.spendanalysis.app;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final int DARK = Color.parseColor("#0B0B0D");
    private static final int LIGHT = Color.parseColor("#F2F2F4");

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new Bars(), "AndroidBars");
    }

    /** Lets the web app match the system bar areas to the screen being shown. */
    private class Bars {
        @JavascriptInterface
        public void setDark(boolean dark) {
            runOnUiThread(() -> {
                int color = dark ? DARK : LIGHT;
                getWindow().getDecorView().setBackgroundColor(color);
                getWindow().setStatusBarColor(color);
                getWindow().setNavigationBarColor(color);
                WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                c.setAppearanceLightStatusBars(!dark);
                c.setAppearanceLightNavigationBars(!dark);
            });
        }
    }
}
