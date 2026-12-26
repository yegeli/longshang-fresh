package cn.longshang.fresh;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.DocumentsContract;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import java.util.Arrays;

public final class MainActivity extends Activity {
    private static final int PICK_MEDIA = 301;
    private static final String LAST_PAGE = "lastPage";
    private static final String[] PHOTOS = {"image/jpeg", "image/png", "image/webp", "image/gif"};
    private static final String[] VIDEOS = {"video/mp4", "video/webm"};
    private static final String CHECK_SUPPORT =
            "typeof structuredClone==='function' && typeof Object.hasOwn==='function'"
            + " && typeof Array.prototype.at==='function'";
    private static final String HANDLE_BACK =
            "typeof window.longshangBack==='function' ? !!window.longshangBack() : null";

    private FrameLayout container;
    private WebView store;
    private ValueCallback<Uri[]> picker;
    private String[] acceptedTypes;
    private long lastShare;

    @SuppressWarnings("deprecation")
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        container = new FrameLayout(this);
        if (Build.VERSION.SDK_INT >= 30) {
            // Android 15+ draws edge-to-edge automatically for this target SDK.
            if (Build.VERSION.SDK_INT < 35) getWindow().setDecorFitsSystemWindows(false);
            container.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets safe = windowInsets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(container);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        String url = savedInstanceState == null ? AppAssets.HOME
                : savedInstanceState.getString(LAST_PAGE, AppAssets.HOME);
        openStore(AppAssets.isStore(Uri.parse(url)) ? url : AppAssets.HOME);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openStore(String url) {
        container.removeAllViews();
        try {
            store = new WebView(this);
        } catch (RuntimeException missingProvider) {
            showFailure(R.string.unavailable);
            return;
        }
        WebSettings settings = store.getSettings();
        settings.setBlockNetworkLoads(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        WebView.setWebContentsDebuggingEnabled(false);
        store.setBackgroundColor(getColor(R.color.paper));
        store.setWebViewClient(new StoreClient());
        store.setWebChromeClient(new StoreChrome());
        store.addJavascriptInterface(new ShareBridge(), "LongshangNative");
        container.addView(store, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        getLayoutInflater().inflate(R.layout.launch, container, true);
        store.loadUrl(url);
    }

    private void showFailure(int message) {
        releaseStore();
        LinearLayout prompt = new LinearLayout(this);
        prompt.setGravity(Gravity.CENTER);
        prompt.setOrientation(LinearLayout.VERTICAL);
        int margin = (int) (24 * getResources().getDisplayMetrics().density);
        prompt.setPadding(margin, margin, margin, margin);
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextSize(17);
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, 0, 0, margin);
        prompt.addView(text);
        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(v -> openStore(AppAssets.HOME));
        prompt.addView(retry);
        container.addView(prompt);
    }

    private void releaseStore() {
        finishPicker(null);
        container.removeAllViews();
        if (store != null) {
            store.destroy();
            store = null;
        }
    }

    private final class StoreClient extends WebViewClient {
        private final AppAssets assets = new AppAssets(getAssets());

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return assets.load(request);
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return true;
            Uri uri = request.getUrl();
            if (AppAssets.allowPage(uri)) return false;
            // Attribution links open only in the user's browser, never inside the bridge.
            if (request.hasGesture() && AppAssets.isLicense(uri)) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
                    return true;
                } catch (ActivityNotFoundException unavailable) {
                    // An offline device may not have an external browser.
                }
            }
            Toast.makeText(MainActivity.this, R.string.blocked, Toast.LENGTH_SHORT).show();
            return true;
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (view != store || !AppAssets.isStore(Uri.parse(url))) return;
            view.evaluateJavascript(CHECK_SUPPORT, reply -> {
                if (store != view) return;
                if ("false".equals(reply)) {
                    showFailure(R.string.unavailable);
                    return;
                }
                View launch = container.findViewById(R.id.launch);
                if (launch != null) {
                    view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                        @Override public void onComplete(long id) {
                            if (store == view) container.removeView(launch);
                        }
                    });
                }
            });
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                                   WebResourceResponse error) {
            if (request.isForMainFrame() && view == store) showFailure(R.string.load_failed);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && view == store) showFailure(R.string.load_failed);
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == store) showFailure(R.string.load_failed);
            return true;
        }
    }

    private boolean isStorePage() {
        String url = store == null ? null : store.getUrl();
        return url != null && AppAssets.isStore(Uri.parse(url));
    }

    /** The only native API exposed to the bundled scripts opens a text chooser. */
    private final class ShareBridge {
        @JavascriptInterface public void share(String text) {
            if (text == null || text.trim().isEmpty() || text.length() > 2048) return;
            runOnUiThread(() -> {
                if (!hasWindowFocus() || !isStorePage() || isFinishing()) return;
                long now = SystemClock.elapsedRealtime();
                if (now - lastShare < 750) return;
                lastShare = now;
                Intent send = new Intent(Intent.ACTION_SEND)
                        .setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                try {
                    startActivity(Intent.createChooser(send, getString(R.string.share)));
                } catch (ActivityNotFoundException unavailable) {
                    Toast.makeText(MainActivity.this, R.string.share_unavailable, Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    private final class StoreChrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback,
                                                   FileChooserParams params) {
            if (!isStorePage() || picker != null || params.getMode() != FileChooserParams.MODE_OPEN) return false;
            String accepted = String.join(",", params.getAcceptTypes());
            boolean video = accepted.contains("video/");
            if (!video && !accepted.contains("image/")) return false;
            acceptedTypes = video ? VIDEOS : PHOTOS;
            picker = callback;
            Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(video ? "video/*" : "image/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, acceptedTypes)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true);
            try {
                startActivityForResult(pick, PICK_MEDIA);
            } catch (ActivityNotFoundException unavailable) {
                finishPicker(null);
                Toast.makeText(MainActivity.this, R.string.file_unavailable, Toast.LENGTH_SHORT).show();
            }
            return true;
        }
    }

    private void finishPicker(Uri uri) {
        ValueCallback<Uri[]> current = picker;
        picker = null;
        acceptedTypes = null;
        if (current != null) current.onReceiveValue(uri == null ? null : new Uri[]{uri});
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_MEDIA || picker == null) return;
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null) {
            try {
                if (!"content".equals(uri.getScheme()) || !DocumentsContract.isDocumentUri(this, uri)
                        || !Arrays.asList(acceptedTypes).contains(getContentResolver().getType(uri))) {
                    uri = null;
                }
            } catch (RuntimeException unreadable) {
                uri = null;
            }
            if (uri == null) Toast.makeText(this, R.string.file_unavailable, Toast.LENGTH_SHORT).show();
        }
        finishPicker(uri);
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { handleBack(); }

    private void handleBack() {
        WebView current = store;
        if (current == null) {
            finish();
            return;
        }
        current.evaluateJavascript(HANDLE_BACK, result -> {
            if (current != store || "true".equals(result)) return;
            // The administrator and image credit pages do not use the shop router.
            if ("null".equals(result) && current.canGoBack()) current.goBack();
            else if (Build.VERSION.SDK_INT < 31 || !isTaskRoot() || !moveTaskToBack(true)) finish();
        });
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (isStorePage()) state.putString(LAST_PAGE, store.getUrl());
        super.onSaveInstanceState(state);
    }

    @Override protected void onPause() {
        if (store != null) store.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (store != null) store.onResume();
    }

    @Override protected void onDestroy() {
        releaseStore();
        super.onDestroy();
    }
}
