package com.himapps.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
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

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        createNotificationChannel();
        requestNotificationPermission();
        webView = new WebView(this);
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
        webView.addJavascriptInterface(new NativeBridge(), "HIMNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                if ("http".equals(scheme) || "https".equals(scheme)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (Exception ignored) { Toast.makeText(MainActivity.this, "Cannot open this link", Toast.LENGTH_SHORT).show(); }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                installAuthBridge();
            }
        });
        if (state == null) webView.loadUrl(getIntent().getData() == null ? HOME_URL : getIntent().getData().toString());
        else webView.restoreState(state);
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener(HimFirebaseMessagingService::saveFcmToken)
            .addOnSuccessListener(token -> HimFirebaseMessagingService.syncToken(this));
    }

    private void installAuthBridge() {
        String js = "(function(){if(window.__himNativeAuthBridge)return;window.__himNativeAuthBridge=true;" +
            "function hook(){try{if(window.firebase&&firebase.auth){firebase.auth().onAuthStateChanged(async function(u){" +
            "if(u){try{window.HIMNative.onFirebaseIdToken(await u.getIdToken());}catch(e){}}});return true;}}catch(e){}return false;}" +
            "if(!hook()){var n=0,t=setInterval(function(){n++;if(hook()||n>80)clearInterval(t);},500);}" +
            "})();";
        webView.evaluateJavascript(js, null);
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7001);
        }
    }

    private class NativeBridge {
        @JavascriptInterface public void onFirebaseIdToken(String token) {
            if (token == null || token.length() < 100 || token.length() > 5000) return;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("id_token", token).apply();
            HimFirebaseMessagingService.syncToken(MainActivity.this);
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri data = intent.getData();
        if (data != null && webView != null) webView.loadUrl(data.toString());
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
        if (webView != null) { webView.stopLoading(); webView.setWebChromeClient(null); webView.setWebViewClient(null); webView.destroy(); webView = null; }
        super.onDestroy();
    }
}
