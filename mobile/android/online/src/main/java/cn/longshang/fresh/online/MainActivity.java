package cn.longshang.fresh.online;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import android.widget.Toast;

import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;

import java.util.List;

/** A fixed-origin launcher. The user's browser owns all navigation and login state. */
public final class MainActivity extends Activity {
    private enum State { READY, CONNECTING, IN_BROWSER }

    private State state = State.READY;
    private Uri site;
    private boolean firstLaunch, resumed, leftApp, navigationFailed;
    private TabsConnection tabs;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.launch);
        // Deliberately ignore caller-supplied intent data, extras and referrers.
        site = Uri.parse(getString(R.string.store_origin) + "/");
        ((TextView) findViewById(R.id.host)).setText(site.getHost());
        findViewById(R.id.retry).setOnClickListener(v -> open(false));
        findViewById(R.id.browser).setOnClickListener(v -> open(true));
        findViewById(R.id.copy).setOnClickListener(v -> {
            ClipboardManager clipboard = getSystemService(ClipboardManager.class);
            clipboard.setPrimaryClip(ClipData.newPlainText(getString(R.string.app_name), site.toString()));
            if (Build.VERSION.SDK_INT < 33) Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show();
        });
        firstLaunch = savedInstanceState == null;
        if (!firstLaunch) returned();
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        if (firstLaunch) {
            firstLaunch = false;
            open(false);
        } else if (state == State.IN_BROWSER && leftApp) {
            returned();
        }
    }

    @Override protected void onPause() {
        resumed = false;
        if (state == State.IN_BROWSER) leftApp = true;
        if (state == State.CONNECTING) show(R.string.failed, R.string.retry_hint);
        super.onPause();
    }

    @Override protected void onDestroy() {
        disconnect();
        super.onDestroy();
    }

    private void returned() {
        if (navigationFailed) show(R.string.failed, R.string.retry_hint);
        else show(R.string.welcome, R.string.same_account);
    }

    private void show(int heading, int description) {
        state = State.READY;
        disconnect();
        findViewById(R.id.loading).setVisibility(View.GONE);
        findViewById(R.id.actions).setVisibility(View.VISIBLE);
        ((TextView) findViewById(R.id.status)).setText(heading);
        ((TextView) findViewById(R.id.message)).setText(description);
        ((Button) findViewById(R.id.retry)).setText(heading == R.string.welcome
                ? R.string.continue_shopping : R.string.retry);
    }

    private void open(boolean standardBrowser) {
        if (!resumed || state != State.READY || isFinishing()) return;
        if (!standardBrowser && getSystemService(ConnectivityManager.class).getActiveNetwork() == null) {
            show(R.string.offline, R.string.no_connection);
            return;
        }
        List<String> targets = BrowserTargets.ordered(this);
        if (targets.isEmpty()) {
            show(R.string.missing, R.string.install);
            return;
        }
        state = State.CONNECTING;
        leftApp = false;
        navigationFailed = false;
        findViewById(R.id.loading).setVisibility(View.VISIBLE);
        findViewById(R.id.actions).setVisibility(View.GONE);
        ((TextView) findViewById(R.id.status)).setText(R.string.opening);
        ((TextView) findViewById(R.id.message)).setText(R.string.welcome);
        String preferred = targets.get(0);
        if (standardBrowser || !BrowserTargets.supportsTabs(this, preferred)) {
            ordinaryTab(targets);
            return;
        }
        tabs = new TabsConnection(targets);
        try {
            tabs.bound = CustomTabsClient.bindCustomTabsService(this, preferred, tabs);
        } catch (SecurityException | IllegalArgumentException unavailable) {
            tabs.bound = false;
        }
        if (tabs.bound) getWindow().getDecorView().postDelayed(tabs.timeout, 3000);
        else customTab(targets);
    }

    private CustomTabColorSchemeParams colors() {
        return new CustomTabColorSchemeParams.Builder()
                .setToolbarColor(getColor(R.color.paper))
                .setNavigationBarColor(getColor(R.color.paper)).build();
    }

    private void disconnect() {
        TabsConnection connection = tabs;
        tabs = null;
        if (connection == null) return;
        getWindow().getDecorView().removeCallbacks(connection.timeout);
        if (connection.bound) unbindService(connection);
    }

    private void customTab(List<String> targets) {
        disconnect();
        if (state != State.CONNECTING || !resumed) return;
        CustomTabsIntent intent = new CustomTabsIntent.Builder()
                .setDefaultColorSchemeParams(colors()).setShowTitle(true).build();
        intent.intent.setPackage(targets.get(0));
        try {
            intent.launchUrl(this, site);
            state = State.IN_BROWSER;
        } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
            ordinaryTab(targets);
        }
    }

    private void ordinaryTab(List<String> targets) {
        for (String browser : targets) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, site)
                        .addCategory(Intent.CATEGORY_BROWSABLE).setPackage(browser));
                state = State.IN_BROWSER;
                return;
            } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
                // A browser can be disabled between discovery and launch.
            }
        }
        show(R.string.failed, R.string.retry_hint);
    }

    private final class TabsConnection extends CustomTabsServiceConnection {
        final List<String> targets;
        final Runnable timeout;
        boolean bound;

        TabsConnection(List<String> targets) {
            this.targets = targets;
            timeout = () -> {
                if (tabs == this && state == State.CONNECTING) customTab(targets);
            };
        }

        @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
            if (tabs != this || state != State.CONNECTING || !resumed) return;
            getWindow().getDecorView().removeCallbacks(timeout);
            if (!targets.get(0).equals(name.getPackageName())) {
                customTab(targets);
                return;
            }
            CustomTabsSession session = client.newSession(new CustomTabsCallback() {
                @Override public void onNavigationEvent(int event, Bundle extras) {
                    if (tabs != TabsConnection.this) return;
                    if (event == NAVIGATION_FAILED) navigationFailed = true;
                    if (event == NAVIGATION_FINISHED) navigationFailed = false;
                }
            });
            if (session != null) {
                try {
                    // The browser verifies Digital Asset Links. Other origins
                    // (including login providers) keep browser security chrome.
                    new TrustedWebActivityIntentBuilder(site)
                            .setDefaultColorSchemeParams(colors())
                            .build(session).launchTrustedWebActivity(MainActivity.this);
                    state = State.IN_BROWSER;
                    return;
                } catch (android.content.ActivityNotFoundException | SecurityException unavailable) {
                    // Retry with an ordinary Custom Tab in the same profile.
                }
            }
            customTab(targets);
        }

        @Override public void onServiceDisconnected(ComponentName name) {
            if (tabs == this && state == State.CONNECTING) customTab(targets);
        }
    }
}
