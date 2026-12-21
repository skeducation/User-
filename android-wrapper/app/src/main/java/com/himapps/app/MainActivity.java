package com.himapps.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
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
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import org.json.JSONObject;

public class MainActivity extends Activity {
    // Native Google account chooser is embedded in the existing HIM APP WebView build.
    private static final String HOME_URL = "https://himapps000122.vercel.app/";
    private static final String PREFS = "him_native_push";
    private WebView webView;
    private static final int GOOGLE_SIGN_IN_REQUEST = 7102;
    private GoogleSignInClient googleSignInClient;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        createNotificationChannel();
        GoogleSignInOptions opts = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN).requestEmail().requestIdToken(getString(R.string.default_web_client_id)).build();
        googleSignInClient = GoogleSignIn.getClient(this, opts);
        requestNotificationPermission();
        webView = new WebView(this);
        // Register the native bridge before the first page starts loading so JavaScript
        // can call it on the initial Free Batches page as well as after navigation.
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
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                // Admin-generated short links (/app/<id>) must always leave the
                // in-app WebView and open in Chrome, where the redirecting site runs normally.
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
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                Uri uri = Uri.parse(url);
                super.onPageStarted(view, url, favicon);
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

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if(requestCode==GOOGLE_SIGN_IN_REQUEST){try{GoogleSignInAccount a=GoogleSignIn.getSignedInAccountFromIntent(data).getResult(ApiException.class);if(a==null||a.getIdToken()==null)throw new Exception("Google ID token missing");sendGoogleResult(a.getIdToken(),null);}catch(Exception e){sendGoogleResult(null,e.getMessage()==null?"Google sign-in failed or cancelled.":e.getMessage());}}
    }
    private void sendGoogleResult(String token,String error){if(webView==null)return;String t=token==null?"null":JSONObject.quote(token),e=error==null?"null":JSONObject.quote(error);webView.post(()->webView.evaluateJavascript("window.himGoogleNativeResult&&window.himGoogleNativeResult("+t+","+e+");",null));}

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
        @JavascriptInterface public void startGoogleSignIn(){runOnUiThread(()->{try{startActivityForResult(googleSignInClient.getSignInIntent(),GOOGLE_SIGN_IN_REQUEST);}catch(Exception e){sendGoogleResult(null,"Could not open Google account chooser.");}});}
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
        if (webView != null) { webView.stopLoading(); webView.setWebChromeClient(null); webView.setWebViewClient(null); webView.destroy(); webView = null; }
        super.onDestroy();
    }
}
