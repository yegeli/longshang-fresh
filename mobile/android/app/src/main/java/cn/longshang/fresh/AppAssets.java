package cn.longshang.fresh;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/** Serve the packaged store from one stable, private WebView origin. */
final class AppAssets {
    static final String HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + HOST + "/index.html";
    private static final String POLICY = "default-src 'none'; script-src 'self'; "
            + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
            + "font-src 'self' data:; media-src 'self' blob:; manifest-src 'self'; "
            + "frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private static final Pattern SAFE_PATH =
            Pattern.compile("/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)+");

    private final AssetManager assets;

    AppAssets(AssetManager assets) {
        this.assets = assets;
    }

    private static String path(Uri uri) {
        if (uri == null || !"https".equals(uri.getScheme()) || !HOST.equals(uri.getEncodedAuthority())) {
            return null;
        }
        String path = uri.getEncodedPath();
        if ("/".equals(path)) return "index.html";
        if (path == null || !SAFE_PATH.matcher(path).matches()) return null;
        return path.substring(1);
    }

    static boolean isStore(Uri uri) {
        String path = path(uri);
        return "index.html".equals(path) || "admin.html".equals(path);
    }

    static boolean allowPage(Uri uri) {
        String path = path(uri);
        return isStore(uri) || (path != null && path.startsWith("assets/") && path.endsWith(".json"));
    }

    static boolean isLicense(Uri uri) {
        if (!"https".equals(uri.getScheme())) return false;
        String host = uri.getEncodedAuthority();
        return "creativecommons.org".equals(host) || "commons.wikimedia.org".equals(host)
                || "unsplash.com".equals(host);
    }

    // Never return null to WebView. Even absent assets have a local response.
    WebResourceResponse load(WebResourceRequest request) {
        Uri uri = request.getUrl();
        String path = path(uri);
        if (path == null || !"GET".equals(request.getMethod())
                || (request.isForMainFrame() && !allowPage(uri))) {
            return error(403, "Forbidden");
        }
        String mime = switch (path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html" -> "text/html";
            case "js" -> "text/javascript";
            case "css" -> "text/css";
            case "json" -> "application/json";
            case "webmanifest" -> "application/manifest+json";
            case "jpg", "jpeg" -> "image/jpeg";
            case "webp" -> "image/webp";
            case "png" -> "image/png";
            case "gif" -> "image/gif";
            case "avif" -> "image/avif";
            case "svg" -> "image/svg+xml";
            case "woff" -> "font/woff";
            case "woff2" -> "font/woff2";
            default -> null;
        };
        if (mime == null) return error(404, "Not Found");
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Security-Policy", POLICY);
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Cache-Control", "no-store");
        headers.put("Referrer-Policy", "no-referrer");
        try {
            InputStream stream = assets.open(path, AssetManager.ACCESS_STREAMING);
            String encoding = mime.startsWith("text/") || mime.startsWith("application/") ? "UTF-8" : null;
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, stream);
        } catch (IOException unused) {
            return error(404, "Not Found");
        }
    }

    private static WebResourceResponse error(int status, String reason) {
        return new WebResourceResponse("text/plain", "UTF-8", status, reason, null,
                new ByteArrayInputStream(new byte[0]));
    }
}
