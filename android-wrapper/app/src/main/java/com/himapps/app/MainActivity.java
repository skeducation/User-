package com.himapps.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.webkit.PermissionRequest;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Locale;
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
    private static final int WEB_AUDIO_PERMISSION = 7101, NATIVE_SPEECH_REQUEST = 7102;
    private WebView webView;
    private PermissionRequest pendingWebPermission;
    private final ArrayList<String> pendingRuntimePermissions = new ArrayList<>();
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        createNotificationChannel();
        requestNotificationPermission();
        textToSpeech = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) textToSpeech.setLanguage(new Locale("hi", "IN"));
        });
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
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    ArrayList<String> missing = new ArrayList<>();
                    for (String resource : request.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)
                                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
                                && !missing.contains(Manifest.permission.RECORD_AUDIO)) missing.add(Manifest.permission.RECORD_AUDIO);
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
                                && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                                && !missing.contains(Manifest.permission.CAMERA)) missing.add(Manifest.permission.CAMERA);
                    }
                    if (missing.isEmpty()) {
                        try { request.grant(request.getResources()); } catch (Exception ignored) {}
                    } else {
                        if (pendingWebPermission != null) {
                            try { pendingWebPermission.deny(); } catch (Exception ignored) {}
                        }
                        pendingWebPermission = request;
                        pendingRuntimePermissions.clear();
                        pendingRuntimePermissions.addAll(missing);
                        requestPermissions(missing.toArray(new String[0]), WEB_AUDIO_PERMISSION);
                    }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingWebPermission == request) pendingWebPermission = null;
            }
        });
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
        @JavascriptInterface public void speakText(String text, String language) {
            if (text == null || text.trim().isEmpty() || text.length() > 12000) return;
            runOnUiThread(() -> {
                try {
                    if (textToSpeech == null || !ttsReady) return;
                    Locale locale = language != null && language.toLowerCase().startsWith("en")
                            ? new Locale("en", "IN") : new Locale("hi", "IN");
                    textToSpeech.setLanguage(locale);
                    textToSpeech.setSpeechRate(1.0f);
                    textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "him-ai-" + System.currentTimeMillis());
                } catch (Exception ignored) {}
            });
        }
        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> { try { if (textToSpeech != null) textToSpeech.stop(); } catch (Exception ignored) {} });
        }
        @JavascriptInterface public void startSpeechRecognition() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "hi-IN");
                    intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your question");
                    startActivityForResult(intent, NATIVE_SPEECH_REQUEST);
                } catch (ActivityNotFoundException e) {
                    dispatchNativeSpeechResult("", "unavailable");
                } catch (Exception e) {
                    dispatchNativeSpeechResult("", "error");
                }
            });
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

    private void dispatchNativeSpeechResult(String text, String error) {
        if (webView == null) return;
        String payload = JSONObject.quote(text == null ? "" : text);
        String errorValue = JSONObject.quote(error == null ? "" : error);
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('him-native-speech-result',{detail:{text:" + payload + ",error:" + errorValue + "}}));", null);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == NATIVE_SPEECH_REQUEST) {
            String spoken = "";
            if (resultCode == RESULT_OK && data != null) {
                ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                if (matches != null && !matches.isEmpty()) spoken = matches.get(0);
            }
            dispatchNativeSpeechResult(spoken, spoken.isEmpty() ? "no-speech" : "");
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == WEB_AUDIO_PERMISSION && pendingWebPermission != null) {
            boolean granted = true;
            for (String required : pendingRuntimePermissions) {
                if (checkSelfPermission(required) != PackageManager.PERMISSION_GRANTED) granted = false;
            }
            PermissionRequest request = pendingWebPermission;
            pendingWebPermission = null;
            pendingRuntimePermissions.clear();
            try { if (granted) request.grant(request.getResources()); else request.deny(); }
            catch (Exception ignored) {}
        }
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
        if (pendingWebPermission != null) { try { pendingWebPermission.deny(); } catch (Exception ignored) {} pendingWebPermission = null; }
        if (textToSpeech != null) { try { textToSpeech.stop(); textToSpeech.shutdown(); } catch (Exception ignored) {} textToSpeech = null; }
        if (webView != null) { webView.stopLoading(); webView.setWebChromeClient(null); webView.setWebViewClient(null); webView.destroy(); webView = null; }
        super.onDestroy();
    }
}
