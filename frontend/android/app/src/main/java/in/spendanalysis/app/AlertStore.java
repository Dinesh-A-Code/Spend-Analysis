package in.spendanalysis.app;

import android.content.Context;
import android.util.AtomicFile;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/**
 * Payment alerts waiting for the app to read them. Kept in one small private file that is left out of phone backups.
 * Nothing is kept unless the user has turned payment alerts on.
 */
final class AlertStore {
    private static final Object LOCK = new Object();
    private static final int MAX_WAITING = 300;
    private static final int MAX_SEEN = 100;

    private AlertStore() {}

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getNoBackupFilesDir(), "payment-alerts.json"));
    }

    private static JSONObject read(Context context) {
        try {
            return new JSONObject(new String(file(context).readFully(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) {
            return new JSONObject();
        }
    }

    private static void write(Context context, JSONObject state) {
        AtomicFile file = file(context);
        FileOutputStream out = null;
        try {
            out = file.startWrite();
            out.write(state.toString().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            if (out != null) file.failWrite(out);
        }
    }

    /** The account that turned alerts on, or null when they are off. */
    static String owner(Context context) {
        synchronized (LOCK) {
            String owner = read(context).optString("owner", "");
            return owner.isEmpty() ? null : owner;
        }
    }

    /** Alerts shown before this moment are never read. */
    static void enable(Context context, String owner, long now) throws JSONException {
        synchronized (LOCK) {
            JSONObject state = read(context);
            if (owner.equals(state.optString("owner", ""))) return;
            write(context, new JSONObject().put("owner", owner).put("since", now));
        }
    }

    /** Turns alerts off and forgets everything waiting. */
    static void disable(Context context) {
        synchronized (LOCK) {
            file(context).delete();
        }
    }

    static boolean add(Context context, String app, String key, String title, String text, long at) {
        synchronized (LOCK) {
            try {
                JSONObject state = read(context);
                if (state.optString("owner", "").isEmpty() || at < state.optLong("since", Long.MAX_VALUE)) return false;

                JSONArray seen = state.optJSONArray("seen");
                if (seen == null) seen = new JSONArray();
                String mark = Integer.toHexString((key + "\n" + title + "\n" + text).hashCode());
                for (int i = 0; i < seen.length(); i++) {
                    JSONObject s = seen.getJSONObject(i);
                    if (AlertText.isRepeat(s.getString("mark"), s.getLong("at"), mark, at)) return false;
                }
                seen.put(new JSONObject().put("mark", mark).put("at", at));
                while (seen.length() > MAX_SEEN) seen.remove(0);

                JSONArray waiting = state.optJSONArray("waiting");
                if (waiting == null) waiting = new JSONArray();
                waiting.put(new JSONObject().put("id", mark + "-" + at).put("app", app).put("title", title).put("text", text).put("at", at));
                while (waiting.length() > MAX_WAITING) waiting.remove(0);

                write(context, state.put("seen", seen).put("waiting", waiting));
                return true;
            } catch (JSONException e) {
                return false;
            }
        }
    }

    static JSONArray waiting(Context context) {
        synchronized (LOCK) {
            JSONArray waiting = read(context).optJSONArray("waiting");
            return waiting == null ? new JSONArray() : waiting;
        }
    }

    static void remove(Context context, Set<String> ids) throws JSONException {
        synchronized (LOCK) {
            JSONObject state = read(context);
            JSONArray waiting = state.optJSONArray("waiting");
            if (waiting == null) return;
            JSONArray kept = new JSONArray();
            for (int i = 0; i < waiting.length(); i++) {
                JSONObject item = waiting.getJSONObject(i);
                if (!ids.contains(item.getString("id"))) kept.put(item);
            }
            write(context, state.put("waiting", kept));
        }
    }
}
