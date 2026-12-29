package com.himapps.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.app.DownloadManager;
import android.database.Cursor;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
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
import org.json.JSONArray;
import android.speech.tts.Voice;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.ValueCallback;
import android.widget.Toast;

import com.google.firebase.messaging.FirebaseMessaging;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://himapps000122.vercel.app/";
    private static final String PREFS = "him_native_push";
    private static final int WEB_AUDIO_PERMISSION = 7101, NATIVE_SPEECH_REQUEST = 7102, GOOGLE_SIGN_IN_REQUEST = 7103, FILE_CHOOSER_REQUEST = 7104;
    private static final String GOOGLE_WEB_CLIENT_ID = "709583427121-rkucf4cbr5rmn6bhb11pou45ivn6aj9d.apps.googleusercontent.com";
    private GoogleSignInClient googleSignInClient;
    private WebView webView;
    private FrameLayout rootLayout;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private int previousRequestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
    private ValueCallback<Uri[]> pendingFileChooser;
    // Keep the account result until the signup page confirms it handled the event.
    private String pendingGoogleIdToken, pendingGoogleEmail, pendingGoogleName;
    private PermissionRequest pendingWebPermission;
    private final ArrayList<String> pendingRuntimePermissions = new ArrayList<>();
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private String selectedTtsVoice = "";
    private final ArrayList<Runnable> pendingTtsTasks = new ArrayList<>();
    private final Handler downloadHandler = new Handler(Looper.getMainLooper());

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        createNotificationChannel();
        requestNotificationPermission();
        GoogleSignInOptions googleOptions = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                .requestEmail().requestProfile().requestIdToken(GOOGLE_WEB_CLIENT_ID).build();
        googleSignInClient = GoogleSignIn.getClient(this, googleOptions);
        selectedTtsVoice = getSharedPreferences(PREFS, MODE_PRIVATE).getString("ai_tts_voice", "");
        textToSpeech = new TextToSpeech(this, status -> runOnUiThread(() -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                textToSpeech.setLanguage(new Locale("hi", "IN"));
                ArrayList<Runnable> waiting = new ArrayList<>(pendingTtsTasks);
                pendingTtsTasks.clear();
                for (Runnable task : waiting) task.run();
                if (webView != null) webView.evaluateJavascript("window.dispatchEvent(new Event('him-native-tts-ready'))", null);
            } else {
                pendingTtsTasks.clear();
                Toast.makeText(this, "Android Text-to-Speech engine initialize nahi hua.", Toast.LENGTH_LONG).show();
            }
        }));
        webView = new WebView(this);
        // Register the native bridge before the first page starts loading so JavaScript
        // can call it on the initial Free Batches page as well as after navigation.
        webView.addJavascriptInterface(new NativeBridge(), "HIMNative");
        rootLayout = new FrameLayout(this);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(rootLayout);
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
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                fullscreenView = view;
                fullscreenCallback = callback;
                previousRequestedOrientation = getRequestedOrientation();
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                rootLayout.addView(fullscreenView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        Gravity.CENTER));
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                fullscreenView.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                fullscreenView.requestFocus();
            }

            @Override public void onHideCustomView() {
                exitVideoFullscreen();
            }

            // Open Android's built-in document/photo picker for HTML file inputs.
            // This keeps image uploads inside the existing HIM APP; no extra app is needed.
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback,
                                                       FileChooserParams fileChooserParams) {
                if (pendingFileChooser != null) {
                    pendingFileChooser.onReceiveValue(null);
                    pendingFileChooser = null;
                }
                pendingFileChooser = filePathCallback;
                try {
                    Intent pickerIntent = fileChooserParams.createIntent();
                    startActivityForResult(pickerIntent, FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception error) {
                    pendingFileChooser = null;
                    filePathCallback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "File picker could not be opened.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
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
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> downloadFile(url, userAgent, contentDisposition, mimeType));
        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
                // Keep every HTTP/HTTPS destination inside the native app WebView,
                // including admin-added site URLs, short links, and their redirects.
                // Non-web schemes (tel:, mailto:, intent:, etc.) are handled below.
                if (("http".equals(scheme) || "https".equals(scheme)) && isPdfUrl(uri.toString())) {
                    downloadFile(uri.toString(), webView.getSettings().getUserAgentString(), null, "application/pdf");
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
                if ("himapps000122.vercel.app".equalsIgnoreCase(Uri.parse(url).getHost())) {
                    installAuthBridge();
                    deliverPendingGoogleSignIn();
                }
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
            "" +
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

    private boolean isSocialHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("wa.me") || h.equals("whatsapp.com") || h.endsWith(".whatsapp.com")
                || h.equals("t.me") || h.equals("telegram.me") || h.equals("telegram.org") || h.endsWith(".telegram.org")
                || h.equals("youtube.com") || h.endsWith(".youtube.com") || h.equals("youtu.be")
                || h.equals("youtube-nocookie.com") || h.endsWith(".youtube-nocookie.com");
    }

    private boolean isPdfUrl(String raw) {
        try { Uri uri = Uri.parse(raw); return uri.getPath() != null && uri.getPath().toLowerCase(Locale.ROOT).endsWith(".pdf"); }
        catch (Exception ignored) { return false; }
    }

    private void downloadFile(String rawUrl, String userAgent, String contentDisposition, String mimeType) {
        try {
            Uri uri = Uri.parse(rawUrl);
            if (!("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) return;
            String name = android.webkit.URLUtil.guessFileName(rawUrl, contentDisposition, mimeType);
            if (name == null || name.trim().isEmpty()) name = "HIM-APP-download";
            DownloadManager.Request request = new DownloadManager.Request(uri);
            request.setTitle(name);
            request.setDescription("Downloading from HIM APP");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            String cookies = CookieManager.getInstance().getCookie(rawUrl);
            if (cookies != null && !cookies.isEmpty()) request.addRequestHeader("Cookie", cookies);
            if (userAgent != null && !userAgent.isEmpty()) request.addRequestHeader("User-Agent", userAgent);
            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (manager == null) throw new IllegalStateException("Download service unavailable");
            long id = manager.enqueue(request);
            Toast.makeText(this, "Download started: " + name, Toast.LENGTH_SHORT).show();
            if ((mimeType != null && mimeType.toLowerCase(Locale.ROOT).contains("pdf")) || name.toLowerCase(Locale.ROOT).endsWith(".pdf")) watchPdfDownload(manager, id);
        } catch (Exception error) {
            Toast.makeText(this, "Download could not start", Toast.LENGTH_SHORT).show();
        }
    }

    private void watchPdfDownload(DownloadManager manager, long id) {
        downloadHandler.postDelayed(new Runnable() {
            @Override public void run() {
                try (Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(id))) {
                    if (cursor == null || !cursor.moveToFirst()) return;
                    int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    if (status == DownloadManager.STATUS_SUCCESSFUL) {
                        Uri fileUri = manager.getUriForDownloadedFile(id);
                        if (fileUri != null) {
                            Intent viewer = new Intent(MainActivity.this, PdfViewerActivity.class);
                            viewer.putExtra("pdf_uri", fileUri.toString());
                            startActivity(viewer);
                        }
                    } else if (status == DownloadManager.STATUS_FAILED) {
                        Toast.makeText(MainActivity.this, "PDF download failed. Please retry.", Toast.LENGTH_LONG).show();
                    } else downloadHandler.postDelayed(this, 700);
                } catch (Exception ignored) {}
            }
        }, 700);
    }

    private void openInChrome(Uri uri) {
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT).replaceFirst("^www\\.", "");
        String[] packages = (host.equals("wa.me") || host.equals("whatsapp.com") || host.endsWith(".whatsapp.com"))
                ? new String[]{"com.whatsapp", "com.whatsapp.w4b"}
                : (host.equals("youtube.com") || host.endsWith(".youtube.com") || host.equals("youtu.be") || host.endsWith(".youtu.be")
                    || host.equals("youtube-nocookie.com") || host.endsWith(".youtube-nocookie.com"))
                    ? new String[]{"com.google.android.youtube"}
                    : (host.equals("t.me") || host.equals("telegram.me") || host.equals("telegram.org") || host.endsWith(".telegram.org"))
                        ? new String[]{"org.telegram.messenger", "org.thunderdog.challegram"} : new String[0];
        // Prefer the matching installed app. If it is absent, open the same HTTPS URL in Chrome/browser.
        for (String packageName : packages) {
            try {
                Intent app = new Intent(Intent.ACTION_VIEW, uri);
                app.setPackage(packageName);
                app.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(app);
                return;
            } catch (Exception ignored) {}
        }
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

    private void speakNativeText(String text, String language, boolean append) {
        if (textToSpeech == null || !ttsReady) return;
        try {
            Locale requested = language != null && language.toLowerCase(Locale.ROOT).startsWith("hi")
                    ? new Locale("hi", "IN") : new Locale("en", "IN");
            int availability = textToSpeech.setLanguage(requested);
            if (availability < TextToSpeech.LANG_AVAILABLE) {
                Locale fallback = new Locale("en", "IN");
                if (textToSpeech.setLanguage(fallback) < TextToSpeech.LANG_AVAILABLE) {
                    Toast.makeText(this, "Hindi/English voice data unavailable. Install a TTS voice in Android settings.", Toast.LENGTH_LONG).show();
                    return;
                }
                requested = fallback;
            }
            // setLanguage() can reset the active voice, so apply the selected voice AFTER language.
            if (selectedTtsVoice != null && !selectedTtsVoice.isEmpty() && Build.VERSION.SDK_INT >= 21) {
                Set<Voice> available = textToSpeech.getVoices();
                String wantedLanguage = requested.getLanguage();
                if (available != null) for (Voice voice : available) {
                    if (voice != null && selectedTtsVoice.equals(voice.getName())
                            && voice.getLocale() != null
                            && voice.getLocale().getLanguage().equalsIgnoreCase(wantedLanguage)) {
                        textToSpeech.setVoice(voice);
                        break;
                    }
                }
            }
            textToSpeech.setSpeechRate(0.88f);
            textToSpeech.setPitch(1.0f);
            int queue = append ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH;
            int result = textToSpeech.speak(text, queue, null, "him-ai-" + System.currentTimeMillis());
            if (result == TextToSpeech.ERROR) {
                Toast.makeText(this, "Speaker playback start nahi hua. Android TTS engine check karein.", Toast.LENGTH_LONG).show();
            }
        } catch (Exception error) {
            Toast.makeText(this, "Speaker playback start nahi hua.", Toast.LENGTH_SHORT).show();
        }
    }

    private class NativeBridge {
        @JavascriptInterface public void onFirebaseIdToken(String token) {
            if (token == null || token.length() < 100 || token.length() > 5000) return;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("id_token", token).apply();
            HimFirebaseMessagingService.syncToken(MainActivity.this);
        }
        @JavascriptInterface public void startGoogleSignIn() {
            runOnUiThread(() -> launchNativeGooglePicker());
        }
        @JavascriptInterface public void acknowledgeGoogleSignIn() {
            runOnUiThread(() -> {
                pendingGoogleIdToken = null;
                pendingGoogleEmail = null;
                pendingGoogleName = null;
            });
        }
        @JavascriptInterface public String getAvailableTtsVoices() {
            JSONArray result = new JSONArray();
            try {
                if (textToSpeech != null && ttsReady && Build.VERSION.SDK_INT >= 21) {
                    Set<Voice> voices = textToSpeech.getVoices();
                    if (voices != null) for (Voice voice : voices) {
                        if (voice == null || voice.getName() == null || voice.getLocale() == null) continue;
                        JSONObject item = new JSONObject();
                        item.put("name", voice.getName());
                        item.put("locale", voice.getLocale().toLanguageTag());
                        item.put("key", voice.getName());
                        result.put(item);
                    }
                }
            } catch (Exception ignored) {}
            return result.toString();
        }
        @JavascriptInterface public void setTtsVoice(String voiceName) {
            if (voiceName == null || voiceName.length() > 200) return;
            runOnUiThread(() -> {
                selectedTtsVoice = voiceName;
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("ai_tts_voice", voiceName).apply();
            });
        }
        @JavascriptInterface public void speakText(String text, String language, boolean append) {
            if (text == null || text.trim().isEmpty() || text.length() > 12000) return;
            runOnUiThread(() -> {
                if (textToSpeech == null) {
                    Toast.makeText(MainActivity.this, "Android Text-to-Speech service unavailable.", Toast.LENGTH_SHORT).show();
                    return;
                }
                Runnable task = () -> speakNativeText(text, language, append);
                if (!ttsReady) {
                    // TTS initialization is asynchronous; keep the user's first request
                    // instead of silently dropping it while the engine is starting.
                    if (!append) pendingTtsTasks.clear();
                    if (pendingTtsTasks.size() >= 8) pendingTtsTasks.remove(0);
                    pendingTtsTasks.add(task);
                    return;
                }
                task.run();
            });
        }
        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> {
                pendingTtsTasks.clear();
                try { if (textToSpeech != null) textToSpeech.stop(); } catch (Exception ignored) {}
            });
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

    private boolean isTrustedSignupPage() {
        try {
            if (webView == null || webView.getUrl() == null) return false;
            Uri uri = Uri.parse(webView.getUrl());
            return "https".equalsIgnoreCase(uri.getScheme())
                    && "himapps000122.vercel.app".equalsIgnoreCase(uri.getHost())
                    && "/signup.html".equals(uri.getPath());
        } catch (Exception ignored) { return false; }
    }

    private void launchNativeGooglePicker() {
        if (!isTrustedSignupPage() || googleSignInClient == null) {
            dispatchGoogleSignInError("HIM APP Google sign-in is unavailable on this page.");
            return;
        }
        googleSignInClient.signOut().addOnCompleteListener(this, task -> {
            try { startActivityForResult(googleSignInClient.getSignInIntent(), GOOGLE_SIGN_IN_REQUEST); }
            catch (Exception error) { dispatchGoogleSignInError("Could not open the Google account chooser."); }
        });
    }

    private void dispatchGoogleSignInEvent(String idToken, String email, String displayName) {
        if (idToken == null || idToken.isEmpty()) return;
        pendingGoogleIdToken = idToken;
        pendingGoogleEmail = email == null ? "" : email;
        pendingGoogleName = displayName == null ? "" : displayName;
        runOnUiThread(this::deliverPendingGoogleSignIn);
    }

    private void deliverPendingGoogleSignIn() {
        if (webView == null || pendingGoogleIdToken == null || pendingGoogleIdToken.isEmpty()) return;
        String js = "window.dispatchEvent(new CustomEvent('himapp:google-signin',{detail:{idToken:"
                + JSONObject.quote(pendingGoogleIdToken) + ",email:" + JSONObject.quote(pendingGoogleEmail)
                + ",displayName:" + JSONObject.quote(pendingGoogleName) + "}}));";
        webView.evaluateJavascript(js, null);
    }

    private void dispatchGoogleSignInError(String message) {
        if (webView == null) return;
        String js = "window.dispatchEvent(new CustomEvent('himapp:google-signin-error',{detail:{message:"
                + JSONObject.quote(message == null ? "Google sign-in failed." : message) + "}}));";
        runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(js, null); });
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
        if (requestCode == FILE_CHOOSER_REQUEST) {
            ValueCallback<Uri[]> callback = pendingFileChooser;
            pendingFileChooser = null;
            if (callback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    ClipData clipData = data.getClipData();
                    if (clipData != null && clipData.getItemCount() > 0) {
                        results = new Uri[clipData.getItemCount()];
                        for (int i = 0; i < clipData.getItemCount(); i++) {
                            results[i] = clipData.getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                callback.onReceiveValue(results);
            }
            return;
        }
        if (requestCode == GOOGLE_SIGN_IN_REQUEST) {
            if (resultCode != RESULT_OK || data == null) {
                dispatchGoogleSignInError("Google account selection was cancelled.");
                return;
            }
            try {
                GoogleSignInAccount account = GoogleSignIn.getSignedInAccountFromIntent(data)
                        .getResult(ApiException.class);
                if (account == null || account.getIdToken() == null || account.getIdToken().isEmpty()) {
                    dispatchGoogleSignInError("Google did not return a sign-in token. Verify Android OAuth configuration.");
                    return;
                }
                dispatchGoogleSignInEvent(account.getIdToken(), account.getEmail(), account.getDisplayName());
            } catch (ApiException error) {
                dispatchGoogleSignInError("Google sign-in failed (code " + error.getStatusCode() + "). Check app SHA-1 and OAuth configuration.");
            } catch (Exception error) {
                dispatchGoogleSignInError("Google sign-in could not be completed.");
            }
            return;
        }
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
    private void exitVideoFullscreen() {
        if (fullscreenView == null) return;
        View view = fullscreenView;
        fullscreenView = null;
        rootLayout.removeView(view);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        setRequestedOrientation(previousRequestedOrientation);
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        if (callback != null) callback.onCustomViewHidden();
        if (webView != null) webView.requestFocus();
    }

    @Override public void onBackPressed() {
        if (fullscreenView != null) {
            exitVideoFullscreen();
            return;
        }
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
    @Override protected void onDestroy() {
        if (pendingFileChooser != null) { pendingFileChooser.onReceiveValue(null); pendingFileChooser = null; }
        if (pendingWebPermission != null) { try { pendingWebPermission.deny(); } catch (Exception ignored) {} pendingWebPermission = null; }
        if (textToSpeech != null) { try { textToSpeech.stop(); textToSpeech.shutdown(); } catch (Exception ignored) {} textToSpeech = null; }
        if (webView != null) { webView.stopLoading(); webView.setWebChromeClient(null); webView.setWebViewClient(null); webView.destroy(); webView = null; }
        super.onDestroy();
    }
}
