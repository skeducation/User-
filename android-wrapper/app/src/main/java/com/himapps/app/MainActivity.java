package com.himapps.app;

import android.app.*;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;

public class MainActivity extends Activity {
    private WebView webView;
    private WebView popupWebView;
    private FrameLayout root;
    private View customView;
    private WebView customViewOwner;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private ValueCallback<Uri[]> fileCallback;
    private static final int FILE_CHOOSER = 1001;
    private static final String HOME = "https://himapps000122.vercel.app/";

    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);

        root = new FrameLayout(this);
        webView = new WebView(this);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);

        if (Build.VERSION.SDK_INT >= 21) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                int top = insets.getSystemWindowInsetTop();
                if (customView == null) v.setPadding(0, top, 0, 0);
                return insets;
            });
            root.requestApplyInsets();
        }

        configureWebView();
        webView.loadUrl(HOME);
    }

    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setTextZoom(100);
        s.setNeedInitialFocus(false);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadsImagesAutomatically(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setOffscreenPreRaster(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);

        // Chrome-like UA: remove the WebView-only "wv" marker that some video CDNs reject.
        String ua = s.getUserAgentString();
        if (ua != null) s.setUserAgentString(ua.replace("; wv", "").replace("Version/4.0 ", ""));

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(webView, true);

        // Support modern video players that open their player/stream in a popup.\n        // The popup WebView is created only when the page actually requests one.\n        s.setSupportMultipleWindows(true);\n        s.setJavaScriptCanOpenWindowsAutomatically(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String scheme = u.getScheme();
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }

            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith("http://") || url.startsWith("https://")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
                return true;
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                // No timed reload: streaming/video pages may legitimately take longer to load.
            }

            @Override public void onPageFinished(WebView view, String url) {
                // Do not modify the site's native video elements; custom players must remain untouched.
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                // Do not reload the page on subresource/player errors.
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (webView != null) {
                    webView.destroy();
                    webView = new WebView(MainActivity.this);
                    configureWebView();
                    root.removeAllViews();
                    root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
                    webView.loadUrl(HOME);
                }
                return true;
            }
        });

        webView.setWebChromeClient(createChromeClient(webView));

        webView.setDownloadListener((url,userAgent,contentDisposition,mimeType,contentLength) -> {
            try {
                DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                req.setMimeType(mimeType);
                req.addRequestHeader("User-Agent", userAgent);
                req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                String file = URLUtil.guessFileName(url, contentDisposition, mimeType);
                req.setTitle(file);
                ((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
                Toast.makeText(this, "Download started", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "Download failed", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private WebChromeClient createChromeClient(final WebView owner) {
        return new WebChromeClient() {
            @Override public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                closePopupWebView();
                popupWebView = new WebView(MainActivity.this);
                popupWebView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
                configurePopupWebView(popupWebView);
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popupWebView);
                resultMsg.sendToTarget();
                root.addView(popupWebView, new FrameLayout.LayoutParams(-1, -1));
                return true;
            }

            @Override public void onPermissionRequest(PermissionRequest request) {
                // Chrome-compatible EME/Widevine players may request protected-media access.
                // Grant only that specific resource; camera/microphone requests remain denied.
                String[] requested = request.getResources();
                java.util.ArrayList<String> allowed = new java.util.ArrayList<>();
                if (requested != null) {
                    for (String resource : requested) {
                        if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(resource)) {
                            allowed.add(resource);
                        }
                    }
                }
                if (!allowed.isEmpty()) request.grant(allowed.toArray(new String[0]));
                else request.deny();
            }

            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                customViewOwner = owner;
                owner.setVisibility(View.GONE);
                root.setPadding(0, 0, 0, 0);
                root.addView(customView, new FrameLayout.LayoutParams(-1, -1));
                getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_FULLSCREEN |
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY |
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION |
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                );
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            }

            @Override public void onHideCustomView() { exitFullscreen(); }

            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(p.createIntent(), FILE_CHOOSER);
                } catch (Exception e) {
                    fileCallback = null;
                    cb.onReceiveValue(null);
                }
                return true;
            }
        };
    }

    private void configurePopupWebView(WebView popup) {
        WebSettings ps = popup.getSettings();
        ps.setJavaScriptEnabled(true);
        ps.setCacheMode(WebSettings.LOAD_DEFAULT);
        ps.setDomStorageEnabled(true);
        ps.setDatabaseEnabled(true);
        ps.setAllowFileAccess(false);
        ps.setAllowContentAccess(true);
        ps.setLoadsImagesAutomatically(true);
        ps.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        ps.setOffscreenPreRaster(false);
        ps.setMediaPlaybackRequiresUserGesture(false);
        ps.setSupportZoom(false);
        ps.setBuiltInZoomControls(false);
        ps.setDisplayZoomControls(false);
        ps.setLoadWithOverviewMode(false);
        ps.setUseWideViewPort(false);

        String ua = webView.getSettings().getUserAgentString();
        if (ua != null) ps.setUserAgentString(ua);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(popup, true);

        ps.setSupportMultipleWindows(true);
        ps.setJavaScriptCanOpenWindowsAutomatically(true);
        popup.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                String scheme = u.getScheme();
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }

            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith("http://") || url.startsWith("https://")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
                return true;
            }
        });
        popup.setWebChromeClient(createChromeClient(popup));
    }

    private void closePopupWebView() {
        if (popupWebView == null) return;
        if (customViewOwner == popupWebView && customView != null) exitFullscreen();
        root.removeView(popupWebView);
        popupWebView.stopLoading();
        popupWebView.loadUrl("about:blank");
        popupWebView.removeAllViews();
        popupWebView.destroy();
        popupWebView = null;
    }

    private void exitFullscreen() {
        if (customView == null) return;
        root.removeView(customView);
        customView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        WebView owner = customViewOwner;
        customViewOwner = null;
        if (owner != null) owner.setVisibility(View.VISIBLE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        if (Build.VERSION.SDK_INT >= 21) root.requestApplyInsets();
        webView.requestLayout();
    }

    @Override public void onBackPressed() {
        if (customView != null) { exitFullscreen(); return; }
        if (popupWebView != null) { closePopupWebView(); return; }
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER && fileCallback != null) {
            Uri[] r = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            fileCallback.onReceiveValue(r);
            fileCallback = null;
        }
    }

    @Override protected void onDestroy() {
        if (customView != null) exitFullscreen();
        closePopupWebView();
        if (webView != null) {
            webView.stopLoading();
            webView.loadUrl("about:blank");
            webView.clearHistory();
            webView.removeAllViews();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
