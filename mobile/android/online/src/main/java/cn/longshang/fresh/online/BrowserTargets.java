package cn.longshang.fresh.online;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;

import androidx.browser.customtabs.CustomTabsService;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Resolve general HTTPS browsers only, never a site-specific deep-link handler. */
final class BrowserTargets {
    private BrowserTargets() {}

    static List<String> ordered(Context context) {
        PackageManager manager = context.getPackageManager();
        // For package resolution only. No request is sent to this reserved name.
        Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://browser.invalid/"))
                .addCategory(Intent.CATEGORY_BROWSABLE);
        int flags = PackageManager.MATCH_DEFAULT_ONLY;
        ResolveInfo preferred = manager.resolveActivity(probe, flags);
        String defaultBrowser = preferred != null && preferred.activityInfo != null
                ? preferred.activityInfo.packageName : null;
        Map<String, Boolean> browsers = new LinkedHashMap<>();
        for (ResolveInfo entry : manager.queryIntentActivities(probe, flags | PackageManager.GET_RESOLVED_FILTER)) {
            if (entry.activityInfo == null || !entry.activityInfo.exported || entry.filter == null
                    || !entry.filter.hasDataScheme("https") || entry.filter.countDataAuthorities() != 0
                    || entry.filter.countDataPaths() != 0) continue;
            String name = entry.activityInfo.packageName;
            if (name.equals(context.getPackageName())) continue;
            browsers.put(name, supportsTabs(context, name));
        }
        List<String> result = new ArrayList<>(browsers.keySet());
        // Keep the user's normal profile even when it only offers regular tabs.
        result.sort((first, second) -> Boolean.compare(browsers.get(second), browsers.get(first)));
        if (result.remove(defaultBrowser)) result.add(0, defaultBrowser);
        return result;
    }

    static boolean supportsTabs(Context context, String browser) {
        Intent service = new Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION).setPackage(browser);
        return context.getPackageManager().resolveService(service, 0) != null;
    }
}
