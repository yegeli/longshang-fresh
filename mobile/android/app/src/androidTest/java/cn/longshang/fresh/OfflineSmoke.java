package cn.longshang.fresh;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.OutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

/** Run each stage in a fresh process; see smoke.sh. No test framework download. */
public final class OfflineSmoke extends Instrumentation {
    private static final String PRODUCT = "[data-action=view-product][data-product=bailan-melon]";
    private static final String CHOICE = "input[data-cart-select='bailan-melon::family']:checked";
    private String stage;
    private WebView web;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        stage = arguments.getString("stage", "");
        start();
    }

    @Override public void onStart() {
        Bundle report = new Bundle();
        try {
            check(getTargetContext().checkSelfPermission("android.permission.INTERNET") == PackageManager.PERMISSION_DENIED,
                    "unexpected network permission");
            check(AppAssets.isStore(Uri.parse(AppAssets.HOME + "?v=1#/cart")), "local origin");
            for (String bad : new String[]{"file:///index.html", "content://local/index.html",
                    "https://appassets.androidplatform.net.example.org/index.html",
                    "https://appassets.androidplatform.net/%2e%2e/index.html",
                    "https://appassets.androidplatform.net/private.html"}) {
                check(!AppAssets.allowPage(Uri.parse(bad)), "blocked navigation " + bad);
            }
            Intent start = new Intent(getTargetContext(), MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            Activity activity = startActivitySync(start);
            runOnMainSync(() -> web = findWebView(activity.findViewById(android.R.id.content)));
            check(web != null, "WebView missing");
            await("document.querySelector('#app[data-page=home]') && typeof LongshangNative.share === 'function'"
                    + " && typeof window.longshangBack === 'function'");
            AtomicBoolean started = new AtomicBoolean();
            long deadline = SystemClock.elapsedRealtime() + 15000;
            while (!started.get() && SystemClock.elapsedRealtime() < deadline) {
                runOnMainSync(() -> started.set(activity.findViewById(R.id.launch) == null));
                if (!started.get()) SystemClock.sleep(100);
            }
            check(started.get(), "splash screen still visible");
            switch (stage) {
                case "browse" -> browse();
                case "checkout" -> checkout();
                case "history" -> history();
                default -> throw new IllegalArgumentException("missing stage");
            }
            runOnMainSync(activity::finish);
            waitForIdleSync();
            report.putString("result", "PASS " + stage);
            finish(Activity.RESULT_OK, report);
        } catch (Throwable failure) {
            try { screenshot("failure"); } catch (Throwable ignored) {}
            report.putString("failure", android.util.Log.getStackTraceString(failure));
            finish(Activity.RESULT_CANCELED, report);
        }
    }

    private void browse() throws Exception {
        screenshot("home");
        tap("#tabbar [data-route=specialties]");
        await("document.querySelectorAll('.catalog-grid " + PRODUCT + "').length >= 1");
        tap("[data-action=x-category][data-category=fruit]");
        await("document.querySelector('[data-category=fruit][aria-pressed=true]')");
        screenshot("catalog");
        tap(PRODUCT);
        await("location.hash === '#/product/bailan-melon' && document.querySelector('.detail-image img')?.naturalWidth > 0");
        screenshot("product");
        checkShare();
        tap("[data-action=zoom-product]");
        await("document.querySelector('.zoomed-product')");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await("!document.querySelector('.zoomed-product') && location.hash === '#/product/bailan-melon'");
        tap("[data-action=variant][data-variant=family]");
        await("document.querySelector('[data-variant=family][aria-pressed=true]')");
        tap(".purchase-bar [data-action=x-favorite]");
        await("document.querySelector('.purchase-bar [data-action=x-favorite][aria-pressed=true]')");
        tap("[data-action=x-add-cart]");
        await("document.querySelector('.cart-badge')?.textContent === '1'");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        await("document.querySelector('#app[data-page=specialties] [data-category=fruit][aria-pressed=true]')");
        tap("#tabbar [data-route=cart]");
        await("document.querySelector(" + JSONObject.quote(CHOICE) + ")");
        screenshot("cart");
    }

    // Inspect and cancel the chooser before Android can send anything to another app.
    @SuppressWarnings("deprecation")
    private void checkShare() throws Exception {
        AtomicReference<Intent> shared = new AtomicReference<>();
        CountDownLatch sent = new CountDownLatch(1);
        ActivityMonitor monitor = new ActivityMonitor() {
            @Override public ActivityResult onStartActivity(Intent intent) {
                if (!Intent.ACTION_CHOOSER.equals(intent.getAction())) return null;
                shared.set(intent.getParcelableExtra(Intent.EXTRA_INTENT));
                sent.countDown();
                return new ActivityResult(Activity.RESULT_CANCELED, null);
            }
        };
        addMonitor(monitor);
        try {
            tap("[data-action=share-product]");
            check(sent.await(15, TimeUnit.SECONDS), "missing native share chooser");
            Intent payload = shared.get();
            check(payload != null && Intent.ACTION_SEND.equals(payload.getAction())
                    && "text/plain".equals(payload.getType())
                    && payload.getStringExtra(Intent.EXTRA_TEXT).contains("兰州白兰瓜"), "wrong share data");
        } finally {
            removeMonitor(monitor);
        }
    }

    private void checkout() throws Exception {
        tap("#tabbar [data-route=cart]");
        await("document.querySelector(" + JSONObject.quote(CHOICE) + ")");
        tap("[data-action=x-cart-checkout]");
        await("document.querySelector('#app[data-page=cart-checkout]')?.innerText.includes('兰州白兰瓜')");
        screenshot("checkout");
        tap("[data-action=x-cart-submit]");
        await("document.querySelector('#app[data-page=order]')?.innerText.includes('兰州白兰瓜')");
        screenshot("order");
    }

    private void history() throws Exception {
        tap("#tabbar [data-route=cart]");
        await("document.querySelector('#app[data-page=cart]') && !document.querySelector('.cart-item')");
        tap("#tabbar [data-route=mine]");
        tap("[data-route=favorites]");
        await("document.querySelector('#app[data-page=favorites] " + PRODUCT + "')");
        sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
        tap("[data-action=go-orders]");
        await("document.querySelector('#app[data-page=orders]')?.innerText.includes('兰州白兰瓜')");
        screenshot("history");
    }

    private static WebView findWebView(View view) {
        if (view instanceof WebView web) return web;
        if (view instanceof ViewGroup group) {
            for (int index = 0; index < group.getChildCount(); index++) {
                WebView child = findWebView(group.getChildAt(index));
                if (child != null) return child;
            }
        }
        return null;
    }

    private static void check(boolean condition, String detail) {
        if (!condition) throw new AssertionError(detail);
    }

    private String js(String expression) throws Exception {
        CountDownLatch result = new CountDownLatch(1);
        AtomicReference<String> reply = new AtomicReference<>();
        runOnMainSync(() -> web.evaluateJavascript(expression, value -> {
            reply.set(value);
            result.countDown();
        }));
        check(result.await(30, TimeUnit.SECONDS), "WebView script timed out");
        return reply.get();
    }

    private void await(String condition) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 40000;
        while (SystemClock.elapsedRealtime() < deadline) {
            if ("true".equals(js("Boolean(" + condition + ")"))) return;
            SystemClock.sleep(120);
        }
        throw new AssertionError("Timed out: " + condition + " on " + js("location.href"));
    }

    // A CSS scroll can finish before Android's compositor accepts touches on
    // the new viewport. Wait for the renderer and the next view draw.
    private void awaitPaint() throws Exception {
        CountDownLatch drawn = new CountDownLatch(1);
        runOnMainSync(() -> web.postVisualStateCallback(1, new WebView.VisualStateCallback() {
            @Override public void onComplete(long id) {
                web.postOnAnimation(() -> web.postOnAnimation(drawn::countDown));
            }
        }));
        check(drawn.await(30, TimeUnit.SECONDS), "WebView paint timed out");
    }

    // Locate the rendered control, then send a real Android touch at its centre.
    private void tap(String selector) throws Exception {
        String query = "document.querySelector(" + JSONObject.quote(selector) + ")";
        await(query + " && !" + query + ".disabled");
        js(query + ".scrollIntoView({block:'center',inline:'center',behavior:'instant'})");
        await("(()=>{const e=" + query + ",r=e.getBoundingClientRect();return e.contains("
                + "document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()");
        awaitPaint();
        JSONArray point = new JSONArray(js("(()=>{const r=" + query
                + ".getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,window.innerWidth]})()"));
        int[] offset = new int[2];
        runOnMainSync(() -> web.getLocationOnScreen(offset));
        float ratio = (float) (web.getWidth() / point.getDouble(2));
        float x = offset[0] + (float) point.getDouble(0) * ratio;
        float y = offset[1] + (float) point.getDouble(1) * ratio;
        android.util.Log.i("FreshSmoke", "Tap " + selector + " at " + x + "," + y);
        long start = SystemClock.uptimeMillis();
        for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            MotionEvent event = MotionEvent.obtain(start, SystemClock.uptimeMillis(), action, x, y, 0);
            event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            sendPointerSync(event);
            event.recycle();
            SystemClock.sleep(70);
        }
    }

    private void screenshot(String name) throws Exception {
        if (!"failure".equals(name)) awaitPaint();
        waitForIdleSync();
        SystemClock.sleep(350);
        Bitmap image = getUiAutomation().takeScreenshot();
        check(image != null, "screenshot failed");
        try (OutputStream file = getTargetContext().openFileOutput("smoke-" + name + ".png", Context.MODE_PRIVATE)) {
            check(image.compress(Bitmap.CompressFormat.PNG, 100, file), "PNG encoding failed");
        } finally {
            image.recycle();
        }
    }
}
