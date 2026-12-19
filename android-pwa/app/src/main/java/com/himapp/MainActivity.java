package com.himapp;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.SpeechRecognizer;
import android.speech.RecognizerIntent;
import java.util.Locale;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;

public class MainActivity extends Activity {
    private static final int FILE_PICKER = 4101;
    private static final int WEB_PERMISSION = 4102;
    private static final int NOTIFICATION_PERMISSION = 4103;
    private static final int SPEECH_PERMISSION = 4104;
    private static final String NOTIFICATION_CHANNEL = "himapp_updates";
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingRequest;
    private TextToSpeech tts;
    private SpeechRecognizer speechRecognizer;
    private boolean waitingForMicPermission = false;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            getWindow().setStatusBarColor(0xFF8B1028);
            getWindow().setNavigationBarColor(0xFF8B1028);
        } catch (Exception ignored) { }
        // Heavy native services are initialized only when requested, not during app launch.
        createNotificationChannel();
        try {
            webView = new WebView(this);
            setContentView(webView);
        } catch (Exception error) {
            android.widget.TextView fallback = new android.widget.TextView(this);
            fallback.setText("HIM APP could not start the browser component. Please update Android System WebView and Chrome, then reopen the app.");
            fallback.setTextColor(0xFFFFFFFF);
            fallback.setTextSize(16);
            fallback.setPadding(32, 48, 32, 32);
            fallback.setBackgroundColor(0xFF111322);
            setContentView(fallback);
            return;
        }

        try {
            WebSettings s = webView.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setDatabaseEnabled(true);
            s.setAllowFileAccess(true);
            s.setAllowContentAccess(true);
            s.setMediaPlaybackRequiresUserGesture(false);
            s.setJavaScriptCanOpenWindowsAutomatically(true);
            s.setSupportMultipleWindows(true);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            s.setUserAgentString(s.getUserAgentString() + " HIMAPPWebView/1.0");
            webView.addJavascriptInterface(new HimNativeBridge(), "HIMNative");
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
    
            webView.setWebViewClient(new WebViewClient() {
                @Override public void onPageFinished(WebView view, String url) { super.onPageFinished(view, url); installNativeSpeechBridge(view); }
                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    return routeUrl(request.getUrl());
                }
                @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                    return routeUrl(Uri.parse(url));
                }
            });
    
            webView.setWebChromeClient(new WebChromeClient() {
                @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                    if (fileCallback != null) fileCallback.onReceiveValue(null);
                    fileCallback = callback;
                    Intent pick;
                    try {
                        // Honour the website input's accept/capture hints so Android opens
                        // the appropriate gallery/document picker instead of an unrelated file list.
                        pick = params.createIntent();
                        if (pick == null) throw new IllegalStateException("No file picker intent");
                    } catch (Exception unsupportedParams) {
                        pick = new Intent(Intent.ACTION_GET_CONTENT);
                        pick.addCategory(Intent.CATEGORY_OPENABLE);
                        pick.setType("*/*");
                    }
                    pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE);
                    try { startActivityForResult(pick, FILE_PICKER); }
                    catch (ActivityNotFoundException e) {
                        try {
                            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                            fallback.addCategory(Intent.CATEGORY_OPENABLE);
                            fallback.setType("*/*");
                            fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivityForResult(fallback, FILE_PICKER);
                        } catch (Exception ignored) {
                            fileCallback = null;
                            callback.onReceiveValue(null);
                            return false;
                        }
                    }
                    return true;
                }
    
                @Override public void onPermissionRequest(PermissionRequest request) {
                    runOnUiThread(() -> {
                        boolean needsCamera = false, needsMic = false;
                        for (String resource : request.getResources()) {
                            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) needsCamera = true;
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) needsMic = true;
                        }
                        if ((!needsCamera || checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
                            && (!needsMic || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)) {
                            request.grant(request.getResources());
                        } else {
                            pendingRequest = request;
                            java.util.ArrayList<String> perms = new java.util.ArrayList<>();
                            if (needsCamera && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) perms.add(Manifest.permission.CAMERA);
                            if (needsMic && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) perms.add(Manifest.permission.RECORD_AUDIO);
                            requestPermissions(perms.toArray(new String[0]), WEB_PERMISSION);
                        }
                    });
                }
                @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                    if (pendingRequest == request) pendingRequest = null;
                }
            });
    
            webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) -> {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimeType);
                    String cookie = CookieManager.getInstance().getCookie(url);
                    if (cookie != null) req.addRequestHeader("Cookie", cookie);
                    req.addRequestHeader("User-Agent", userAgent);
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "HIM-" + System.currentTimeMillis());
                    ((DownloadManager)getSystemService(DOWNLOAD_SERVICE)).enqueue(req);
                    Toast.makeText(this, "Download started", Toast.LENGTH_SHORT).show();
                } catch (Exception e) { Toast.makeText(this, "Download failed", Toast.LENGTH_SHORT).show(); }
            });
    
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION);
            }
            try {
                if (state == null || webView.restoreState(state) == null) {
                    webView.loadUrl(initialAppUrl(getIntent()));
                }
            } catch (Exception restoreError) {
                webView.loadUrl("https://himapps000122.vercel.app/index.html");
            }
    
        } catch (Exception startupError) {
            try { if (webView != null) webView.destroy(); } catch (Exception ignored) { }
            webView = null;
            android.widget.TextView fallback = new android.widget.TextView(this);
            fallback.setText("HIM APP could not finish starting. Please update Android System WebView and try again.");
            fallback.setTextColor(0xFFFFFFFF);
            fallback.setTextSize(16);
            fallback.setPadding(32, 48, 32, 32);
            fallback.setBackgroundColor(0xFF111322);
            setContentView(fallback);
        }
    }

    private String initialAppUrl(Intent intent) {
        String candidate = intent == null ? null : intent.getStringExtra("himapp_start_url");
        try {
            Uri uri = candidate == null ? null : Uri.parse(candidate);
            if (uri != null && "https".equalsIgnoreCase(uri.getScheme())
                    && "himapps000122.vercel.app".equalsIgnoreCase(uri.getHost())) {
                return uri.toString();
            }
        } catch (Exception ignored) { }
        return "https://himapps000122.vercel.app/index.html";
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            );
        }
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Keep Android system UI stable during initial WebView startup.
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(NOTIFICATION_CHANNEL, "HIM APP notifications", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Updates and alerts from HIM APP");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    private void installNativeSpeechBridge(WebView view) {
        String js = "(function(){"
          + "if(window.__himSpeechInstalled)return;window.__himSpeechInstalled=true;"
          + "if(!window.SpeechSynthesisUtterance){window.SpeechSynthesisUtterance=function(t){this.text=t||'';this.lang='';this.rate=1;this.pitch=1;this.volume=1;this.onend=null;this.onerror=null;};}"
          + "window.speechSynthesis={speaking:false,pending:false,paused:false,"
          + "speak:function(u){var id='him-'+Date.now();this.speaking=true;window.__himUtterances=window.__himUtterances||{};window.__himUtterances[id]=u;HIMNative.speak(String(u.text||''),id);},"
          + "cancel:function(){this.speaking=false;HIMNative.stopSpeaking();},pause:function(){HIMNative.stopSpeaking();this.speaking=false;},resume:function(){},getVoices:function(){return [];}};"
          + "window.addEventListener('himapp-tts-ended',function(e){var u=window.__himUtterances&&window.__himUtterances[e.detail];if(u){window.speechSynthesis.speaking=false;if(typeof u.onend==='function')u.onend({type:'end'});delete window.__himUtterances[e.detail];}});"
          + "var C=function(){this.lang='';this.continuous=false;this.interimResults=false;this.maxAlternatives=1;this.onresult=null;this.onerror=null;this.onstart=null;this.onend=null;};"
          + "C.prototype.start=function(){window.__himRecognition=this;HIMNative.startListening();};C.prototype.stop=function(){HIMNative.stopListening();};C.prototype.abort=function(){HIMNative.stopListening();};"
          + "window.SpeechRecognition=C;window.webkitSpeechRecognition=C;"
          + "window.addEventListener('himapp-speech-result',function(e){var r=window.__himRecognition;if(r&&typeof r.onresult==='function'){var a=[[{transcript:e.detail,confidence:0.95}]];r.onresult({resultIndex:0,results:a});}if(r&&typeof r.onend==='function')r.onend();});"
          + "window.addEventListener('himapp-speech-error',function(e){var r=window.__himRecognition;if(r&&typeof r.onerror==='function')r.onerror({error:e.detail||'not-allowed'});});"
          + "})();";
        view.evaluateJavascript(js, null);
    }

    private void beginSpeechRecognition() {
        if (webView == null || isFinishing()) return;
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('himapp-speech-error',{detail:'not-available'}));", null);
            return;
        }
        if (speechRecognizer != null) { speechRecognizer.destroy(); speechRecognizer = null; }
        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
        speechRecognizer.setRecognitionListener(new android.speech.RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { webView.evaluateJavascript("if(window.__himRecognition&&window.__himRecognition.onstart)window.__himRecognition.onstart();", null); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float rmsdB) { }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onError(int error) { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('himapp-speech-error',{detail:'recognition-error'}));", null); }
            @Override public void onResults(Bundle results) {
                java.util.ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    String spoken = org.json.JSONObject.quote(matches.get(0));
                    webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('himapp-speech-result',{detail:" + spoken + "}));", null);
                }
            }
            @Override public void onPartialResults(Bundle partialResults) { }
            @Override public void onEvent(int eventType, Bundle params) { }
        });
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        speechRecognizer.startListening(intent);
    }

    private class HimNativeBridge {
        @JavascriptInterface public void speak(String value, String utteranceId) {
            runOnUiThread(() -> {
                if (value == null) return;
                try {
                    if (tts == null) {
                        tts = new TextToSpeech(getApplicationContext(), status -> {
                            TextToSpeech engine = tts;
                            if (status == TextToSpeech.SUCCESS && engine != null) {
                                try { engine.setLanguage(Locale.getDefault()); } catch (Exception ignored) { }
                            }
                        });
                    }
                    if (tts != null) tts.speak(value, TextToSpeech.QUEUE_FLUSH, null, utteranceId);
                } catch (Exception ignored) { }
            });
        }
        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> { if (tts != null) tts.stop(); });
        }
        @JavascriptInterface public void startListening() {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    waitingForMicPermission = true;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, SPEECH_PERMISSION);
                } else beginSpeechRecognition();
            });
        }
        @JavascriptInterface public void stopListening() {
            runOnUiThread(() -> { if (speechRecognizer != null) speechRecognizer.stopListening(); });
        }
        @JavascriptInterface public void notify(String title, String body) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION);
                    return;
                }
                NotificationManager manager = (NotificationManager)getSystemService(Context.NOTIFICATION_SERVICE);
                if (manager == null) return;
                Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                        ? new Notification.Builder(MainActivity.this, NOTIFICATION_CHANNEL)
                        : new Notification.Builder(MainActivity.this);
                builder.setSmallIcon(android.R.drawable.ic_dialog_info)
                        .setContentTitle(title == null || title.isEmpty() ? "HIM APP" : title)
                        .setContentText(body == null ? "" : body)
                        .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                        .setAutoCancel(true);
                manager.notify((int)(System.currentTimeMillis() & 0x7fffffff), builder.build());
            });
        }
        @JavascriptInterface public void openExternalUrl(String value) {
            runOnUiThread(() -> {
                try {
                    Uri uri = Uri.parse(value);
                    String scheme = uri.getScheme() == null ? "" : uri.getScheme();
                    if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) return;
                    routeUrl(uri);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Could not open link", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    private boolean routeUrl(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme();
        String host = uri.getHost() == null ? "" : uri.getHost();
        String path = uri.getPath() == null ? "" : uri.getPath();
        if ("himapp".equalsIgnoreCase(scheme) && "signup-complete".equalsIgnoreCase(host)) {
            if (webView != null) webView.loadUrl("https://himapps000122.vercel.app/index.html");
            return true;
        }
        if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
            // Keep all normal pages and linked sites inside the app's WebView.
            // Only the signup page is handed to Chrome for Google authentication.
            boolean isHimAppPage = host.equalsIgnoreCase("himapps000122.vercel.app")
                    || host.endsWith(".himapps000122.vercel.app");
            if (!isHimAppPage || !path.toLowerCase(Locale.ROOT).endsWith("/signup.html")) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, uri).setPackage("com.android.chrome")); }
            catch (Exception chromeError) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (Exception ignored) { }
            }
            return true;
        }
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
        catch (Exception ignored) { }
        return true;
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri data = intent == null ? null : intent.getData();
        if (data != null && "himapp".equalsIgnoreCase(data.getScheme())
                && "signup-complete".equalsIgnoreCase(data.getHost()) && webView != null) {
            webView.loadUrl("https://himapps000122.vercel.app/index.html");
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_PICKER && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int i=0; i<n; i++) result[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) result = new Uri[]{data.getData()};
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == SPEECH_PERMISSION && waitingForMicPermission) {
            waitingForMicPermission = false;
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
                if (webView != null) beginSpeechRecognition();
            } else if (webView != null) {
                webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('himapp-speech-error',{detail:'not-allowed'}));", null);
            }
        }
        if (requestCode == WEB_PERMISSION && pendingRequest != null) {
            PermissionRequest request = pendingRequest;
            pendingRequest = null;
            boolean ok = results.length > 0;
            for (int result : results) if (result != PackageManager.PERMISSION_GRANTED) ok = false;
            try {
                if (ok) request.grant(request.getResources());
                else request.deny();
            } catch (Exception ignored) { }
        }
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (webView != null) webView.saveState(out);
    }

    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        try { if (fileCallback != null) fileCallback.onReceiveValue(null); } catch (Exception ignored) { }
        try { if (speechRecognizer != null) { speechRecognizer.destroy(); speechRecognizer = null; } } catch (Exception ignored) { }
        try { if (tts != null) { tts.stop(); tts.shutdown(); tts = null; } } catch (Exception ignored) { }
        try { if (webView != null) { webView.stopLoading(); webView.setWebChromeClient(null); webView.setWebViewClient(null); webView.destroy(); webView = null; } } catch (Exception ignored) { }
        super.onDestroy();
    }
}