package com.himapps.app;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.google.firebase.messaging.FirebaseMessaging;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://himapps000122.vercel.app/";
    private static final String PREFS = "him_native_push";
    private WebView webView;
    private DownloadManager downloadManager;
    private long pendingPdfDownload = -1L;
    private boolean receiverRegistered = false;

    private final BroadcastReceiver downloadReceiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (DownloadManager.ACTION_DOWNLOAD_COMPLETE.equals(intent.getAction())) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L);
                if (id != pendingPdfDownload) return;
                pendingPdfDownload = -1L;
                Uri fileUri = downloadManager.getUriForDownloadedFile(id);
                if (fileUri == null) {
                    Toast.makeText(MainActivity.this, "PDF download failed. Please try again.", Toast.LENGTH_LONG).show();
                    return;
                }
                Intent open = new Intent(Intent.ACTION_VIEW);
                open.setDataAndType(fileUri, "application/pdf");
                open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivity(open); }
                catch (Exception noViewer) {
                    Toast.makeText(MainActivity.this, "PDF downloaded. Open it from Downloads.", Toast.LENGTH_LONG).show();
                }
            }
        }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        createNotificationChannel();
        requestNotificationPermission();
        downloadManager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
        IntentFilter filter = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(downloadReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(downloadReceiver, filter);
        receiverRegistered = true;

        webView = new WebView(this);
        webView.addJavascriptInterface(new NativeBridge(), "HIMNative");
        setContentView(webView);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebChromeClient(new WebChromeClient());
        webView.setDownloadListener(new DownloadListener() {
            @Override public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                                  String mimeType, long contentLength) {
                enqueueDownload(url, userAgent, contentDisposition, mimeType);
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                if (("http".equals(scheme) || "https".equals(scheme)) && isPdfUrl(uri)) {
                    enqueueDownload(uri.toString(), view.getSettings().getUserAgentString(), null, "application/pdf");
                    return true;
                }
                // Keep the existing short-link routing unchanged.
                if (("http".equals(scheme) || "https".equals(scheme))
                        && "himapps000122.vercel.app".equalsIgnoreCase(uri.getHost())
                        && uri.getPath() != null && uri.getPath().startsWith("/app/")) {
                    openInChrome(uri);
                    return true;
                }
                if ("http".equals(scheme) || "https".equals(scheme)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (Exception ignored) { Toast.makeText(MainActivity.this, "Cannot open this link", Toast.LENGTH_SHORT).show(); }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if ("himapps000122.vercel.app".equalsIgnoreCase(Uri.parse(url).getHost())) installAuthBridge();
            }
        });
        if (state == null) webView.loadUrl(resolveLaunchUrl(getIntent()));
        else webView.restoreState(state);
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(HimFirebaseMessagingService::saveFcmToken)
            .addOnSuccessListener(token -> HimFirebaseMessagingService.syncToken(this));
    }

    private boolean isPdfUrl(Uri uri) {
        String path = uri.getPath();
        return path != null && path.toLowerCase().endsWith(".pdf");
    }

    private void enqueueDownload(String url, String userAgent, String contentDisposition, String mimeType) {
        if (downloadManager == null || url == null || url.isEmpty()) {
            Toast.makeText(this, "Download is not available right now.", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            Uri uri = Uri.parse(url);
            String cookies = CookieManager.getInstance().getCookie(url);
            String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
            if (filename == null || filename.trim().isEmpty()) filename = "HIMAPP-" + System.currentTimeMillis() + ".pdf";
            DownloadManager.Request request = new DownloadManager.Request(uri);
            request.setTitle(filename);
            request.setDescription("Downloading from HIM APP");
            request.setMimeType(mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            if (userAgent != null && !userAgent.isEmpty()) request.addRequestHeader("User-Agent", userAgent);
            if (cookies != null && !cookies.isEmpty()) request.addRequestHeader("Cookie", cookies);
            String referer = webView == null ? HOME_URL : webView.getUrl();
            if (referer != null) request.addRequestHeader("Referer", referer);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            long id = downloadManager.enqueue(request);
            if ("application/pdf".equalsIgnoreCase(mimeType) || filename.toLowerCase().endsWith(".pdf")) pendingPdfDownload = id;
            Toast.makeText(this, "Download started. Check Downloads.", Toast.LENGTH_SHORT).show();
        } catch (Exception error) {
            Toast.makeText(this, "Unable to download this file. Please try again.", Toast.LENGTH_LONG).show();
        }
    }

    private void installAuthBridge() {
        String js = "(function(){if(window.__himNativeAuthBridge)return;window.__himNativeAuthBridge=true;" +
            "function hook(){try{if(window.firebase&&firebase.auth){firebase.auth().onAuthStateChanged(async function(u){" +
            "if(u){try{window.HIMNative.onFirebaseIdToken(await u.getIdToken());}catch(e){}}});return true;}}catch(e){}return false;}" +
            "if(!hook()){var n=0,t=setInterval(function(){n++;if(hook()||n>80)clearInterval(t);},500);}" +
            "var fix=function(){document.querySelectorAll('a[target=_blank],form[target=_blank]').forEach(function(e){e.setAttribute('target','_self');});};" +
            "fix();new MutationObserver(fix).observe(document.documentElement,{childList:true,subtree:true});" +
            "window.open=function(u){if(u)location.href=u;return window;};" +
            "document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('article.acard a.a-dl:not([data-vip])'):null;if(!a)return;e.preventDefault();e.stopImmediatePropagation();try{window.HIMNative.openExternalUrl(a.href);}catch(x){window.location.href=a.href;}},true);" +
            "})();";
        webView.evaluateJavascript(js, null);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel("him_app_alerts", "HIM APP notifications", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("HIM APP alerts and community reminders");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7001);
        }
    }

    private void openInChrome(Uri uri) {
        try {
            Intent chrome = new Intent(Intent.ACTION_VIEW, uri);
            chrome.setPackage("com.android.chrome");
            startActivity(chrome);
        } catch (Exception noChrome) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
            catch (Exception ignored) {
                Toast.makeText(MainActivity.this, "Cannot open this link", Toast.LENGTH_SHORT).show();
            }
        }
    }

    private class NativeBridge {
        @JavascriptInterface public void onFirebaseIdToken(String token) {
            if (token == null || token.length() < 100 || token.length() > 5000) return;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("id_token", token).apply();
            HimFirebaseMessagingService.syncToken(MainActivity.this);
        }
        @JavascriptInterface public void openExternalUrl(String rawUrl) {
            if (rawUrl == null || rawUrl.length() > 4096) return;
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            if (!"https".equals(scheme) && !"http".equals(scheme) || uri.getHost() == null) return;
            openInChrome(uri);
        }
    }

    private String resolveLaunchUrl(Intent intent) {
        Uri data = intent.getData();
        String target = data == null ? intent.getStringExtra("url") : data.toString();
        if (target == null || target.isEmpty()) return HOME_URL;
        if (target.startsWith("/")) return "https://himapps000122.vercel.app" + target;
        Uri parsed = Uri.parse(target);
        if ("https".equalsIgnoreCase(parsed.getScheme()) && parsed.getHost() != null) return target;
        return HOME_URL;
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (webView != null) webView.loadUrl(resolveLaunchUrl(intent));
    }
    @Override protected void onSaveInstanceState(Bundle out) {
        if (webView != null) webView.saveState(out);
        super.onSaveInstanceState(out);
    }
    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        if (receiverRegistered) {
            try { unregisterReceiver(downloadReceiver); } catch (Exception ignored) {}
            receiverRegistered = false;
        }
        if (webView != null) { webView.stopLoading(); webView.setWebChromeClient(null); webView.setWebViewClient(null); webView.setDownloadListener(null); webView.destroy(); webView = null; }
        super.onDestroy();
    }
}
