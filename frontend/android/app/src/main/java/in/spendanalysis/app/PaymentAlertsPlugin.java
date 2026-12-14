package in.spendanalysis.app;

import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Lets the app's screens turn payment alerts on and off and collect the ones waiting. */
@CapacitorPlugin(name = "PaymentAlerts")
public class PaymentAlertsPlugin extends Plugin {
    @Override
    public void load() {
        PaymentNotificationService.onNewAlert = () -> notifyListeners("newAlert", new JSObject());
    }

    @Override
    protected void handleOnDestroy() {
        PaymentNotificationService.onNewAlert = null;
    }

    private boolean isAllowed() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
    }

    private ComponentName service() {
        return new ComponentName(getContext(), PaymentNotificationService.class);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("owner", AlertStore.owner(getContext()));
        result.put("allowed", isAllowed());
        call.resolve(result);
    }

    @PluginMethod
    public void enable(PluginCall call) {
        String owner = call.getString("owner", "");
        if (owner == null || owner.isEmpty()) {
            call.reject("owner is required");
            return;
        }
        try {
            AlertStore.enable(getContext(), owner, System.currentTimeMillis());
            // Phones that stop background services need a nudge to start listening again
            if (isAllowed()) NotificationListenerService.requestRebind(service());
            call.resolve();
        } catch (JSONException e) {
            call.reject("Could not turn on payment alerts.");
        }
    }

    @PluginMethod
    public void disable(PluginCall call) {
        AlertStore.disable(getContext());
        call.resolve();
    }

    /** Opens Android's own screen, where the user allows or removes notification access. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent list = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                try {
                    getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                        .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, service().flattenToString()));
                } catch (ActivityNotFoundException | SecurityException e) {
                    getActivity().startActivity(list);
                }
            } else {
                getActivity().startActivity(list);
            }
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no notification access settings.");
        }
    }

    @PluginMethod
    public void waiting(PluginCall call) {
        JSObject result = new JSObject();
        result.put("alerts", AlertStore.waiting(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        try {
            JSArray ids = call.getArray("ids", new JSArray());
            List<String> list = ids.toList();
            Set<String> set = new HashSet<>(list);
            AlertStore.remove(getContext(), set);
            call.resolve();
        } catch (JSONException e) {
            call.reject("Could not update payment alerts.");
        }
    }
}
