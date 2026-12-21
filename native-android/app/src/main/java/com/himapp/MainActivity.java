package com.himapp;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.app.DownloadManager;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.widget.Toast;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import org.json.JSONObject;
import android.webkit.*;
import android.widget.FrameLayout;
import java.util.ArrayList;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;

public class MainActivity extends Activity {
    private static final int PICK_FILE = 1001, WEB_PERMS = 1002, NOTIFY = 1003, VOICE_PERMS = 1004, GOOGLE_SIGN_IN = 1005;
    private WebView web;
    private ValueCallback<Uri[]> fileResult;
    private PermissionRequest pendingWebPermission;
    private final ArrayList<String> pendingAndroidPermissions = new ArrayList<>();
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private String pendingTtsText = null;
    private String pendingTtsLanguage = "hi-IN";
    private GoogleSignInClient googleSignInClient;

    private class HimAppBridge {
        @JavascriptInterface public void openSite(String value) {
            runOnUiThread(() -> {
                try {
                    Uri u = Uri.parse(value);
                    String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
                    if ("http".equals(scheme) || "https".equals(scheme)) web.loadUrl(u.toString());
                } catch (Exception ignored) {}
            });
        }
        @JavascriptInterface public void openExternalUrl(String value) {
            runOnUiThread(() -> {
                try {
                    Uri u = Uri.parse(value);
                    String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
                    if ("http".equals(scheme) || "https".equals(scheme)) {
                        if (shouldOpenOutsideApp(u)) {
                            Intent i = new Intent(Intent.ACTION_VIEW, u);
                            i.addCategory(Intent.CATEGORY_BROWSABLE);
                            startActivity(i);
                        } else {
                            web.loadUrl(u.toString());
                        }
                    }
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface public void startGoogleSignIn() {
            runOnUiThread(() -> launchNativeGooglePicker());
        }
        @JavascriptInterface public void speakText(String text, String language) {
            runOnUiThread(() -> {
                if (!isTrustedAppPage() || textToSpeech == null) {
                    dispatchVoiceEvent("ttsError", "Android Text-to-Speech engine is not ready.");
                    return;
                }
                String clean = text == null ? "" : text.trim();
                if (clean.isEmpty()) return;
                if (clean.length() > 3500) clean = clean.substring(0, 3500);
                if (!ttsReady) {
                    pendingTtsText = clean;
                    pendingTtsLanguage = language == null ? "hi-IN" : language;
                    dispatchVoiceEvent("ttsPending", "Preparing Android voice…");
                    return;
                }
                speakNativeText(clean, language);
            });
        }
        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> { if (textToSpeech != null) textToSpeech.stop(); });
        }
        @JavascriptInterface public void startVoiceInput() {
            runOnUiThread(() -> startNativeVoiceInput());
        }
        @JavascriptInterface public void stopVoiceInput() {
            runOnUiThread(() -> {
                if (speechRecognizer != null) {
                    try { speechRecognizer.stopListening(); } catch (Exception ignored) {}
                }
            });
        }
    }


    private boolean isTrustedAppPage() {
        try {
            if (web == null || web.getUrl() == null) return false;
            Uri current = Uri.parse(web.getUrl());
            String host = current.getHost() == null ? "" : current.getHost().toLowerCase();
            return "https".equalsIgnoreCase(current.getScheme()) &&
                    ("himapps000122.vercel.app".equals(host) || "himapps.vercel.app".equals(host));
        } catch (Exception ignored) { return false; }
    }

    private void dispatchVoiceEvent(String type, String value) {
        if (web == null) return;
        String js = "window.dispatchEvent(new CustomEvent('himapp:voice',{detail:{type:"
                + JSONObject.quote(type) + ",text:" + JSONObject.quote(value == null ? "" : value)
                + "}}));";
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    private void launchNativeGooglePicker() {
        if (!isTrustedAppPage()) return;
        if (googleSignInClient == null) {
            dispatchGoogleSignInError("Google account chooser is unavailable.");
            return;
        }
        // Clear the previously selected Google account so the chooser can show
        // all Google accounts currently available on this device each time.
        googleSignInClient.signOut().addOnCompleteListener(this, task -> {
            try {
                startActivityForResult(googleSignInClient.getSignInIntent(), GOOGLE_SIGN_IN);
            } catch (Exception error) {
                dispatchGoogleSignInError("Could not open the Google account chooser.");
            }
        });
    }

    private void dispatchGoogleSignInEvent(String idToken, String email, String displayName) {
        if (web == null || idToken == null || idToken.isEmpty()) return;
        String js = "window.dispatchEvent(new CustomEvent('himapp:google-signin',{detail:{idToken:"
                + JSONObject.quote(idToken) + ",email:" + JSONObject.quote(email == null ? "" : email)
                + ",displayName:" + JSONObject.quote(displayName == null ? "" : displayName) + "}}));";
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    private void dispatchGoogleSignInError(String message) {
        if (web == null) return;
        String js = "window.dispatchEvent(new CustomEvent('himapp:google-signin-error',{detail:{message:"
                + JSONObject.quote(message == null ? "Google sign-in failed." : message) + "}}));";
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    private void speakNativeText(String text, String language) {
        if (textToSpeech == null || !ttsReady) return;
        try {
            Locale requested = language != null && language.toLowerCase().startsWith("hi")
                    ? new Locale("hi", "IN") : new Locale("en", "IN");
            int result = textToSpeech.setLanguage(requested);
            if (result < TextToSpeech.LANG_AVAILABLE) {
                result = textToSpeech.setLanguage(new Locale("en", "IN"));
            }
            if (result < TextToSpeech.LANG_AVAILABLE) {
                dispatchVoiceEvent("ttsError", "No compatible Android voice is installed. Install a voice in Android Text-to-Speech settings.");
                return;
            }
            textToSpeech.speak(text, TextToSpeech.QUEUE_FLUSH, null,
                    "himapp-" + System.currentTimeMillis());
        } catch (Exception error) {
            dispatchVoiceEvent("ttsError", "Android speaker could not start.");
        }
    }

    private void startNativeVoiceInput() {
        if (!isTrustedAppPage()) return;
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            dispatchVoiceEvent("error", "Android speech service unavailable. Enable Google speech recognition in Android settings.");
            return;
        }
        if (Build.VERSION.SDK_INT >= 23 &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, VOICE_PERMS);
            return;
        }
        try {
            if (speechRecognizer == null) {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) { dispatchVoiceEvent("start", ""); }
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onError(int error) {
                        String message;
                        switch (error) {
                            case SpeechRecognizer.ERROR_AUDIO: message = "Microphone audio error."; break;
                            case SpeechRecognizer.ERROR_CLIENT: message = "Voice input was stopped. Tap the mic and try again."; break;
                            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: message = "Allow microphone permission for HIM APP in Android settings."; break;
                            case SpeechRecognizer.ERROR_NETWORK:
                            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: message = "Speech service network unavailable. Check internet and Google speech service."; break;
                            case SpeechRecognizer.ERROR_NO_MATCH:
                            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: message = "No speech detected. Tap mic and speak again."; break;
                            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: message = "Speech service is busy. Try again in a moment."; break;
                            default: message = "Android voice input error (" + error + ").";
                        }
                        dispatchVoiceEvent("error", message);
                        dispatchVoiceEvent("end", "");
                    }
                    @Override public void onResults(Bundle results) {
                        ArrayList<String> matches = results == null ? null :
                                results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (matches != null && !matches.isEmpty()) dispatchVoiceEvent("result", matches.get(0));
                        dispatchVoiceEvent("end", "");
                    }
                    @Override public void onPartialResults(Bundle results) {
                        ArrayList<String> matches = results == null ? null :
                                results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (matches != null && !matches.isEmpty()) dispatchVoiceEvent("partial", matches.get(0));
                    }
                    @Override public void onEvent(int eventType, Bundle params) {}
                });
            }
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "hi-IN");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speechRecognizer.startListening(intent);
        } catch (Exception error) {
            dispatchVoiceEvent("error", "Voice input could not start.");
            dispatchVoiceEvent("end", "");
        }
    }

    private boolean shouldOpenOutsideApp(Uri uri) {
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase();
        boolean socialHost =
                host.equals("t.me") || host.endsWith(".t.me") ||
                host.equals("telegram.me") || host.endsWith(".telegram.me") ||
                host.equals("telegram.org") || host.endsWith(".telegram.org") ||
                host.equals("youtube.com") || host.endsWith(".youtube.com") ||
                host.equals("youtu.be") ||
                host.equals("whatsapp.com") || host.endsWith(".whatsapp.com") ||
                host.equals("wa.me") ||
                host.equals("whatsapp.net") || host.endsWith(".whatsapp.net");
        boolean dedicatedSignup = host.equals("himapps000122.vercel.app")
                && path.equals("/signup.html")
                && "1".equals(uri.getQueryParameter("googleSignup"));
        return socialHost || path.endsWith(".txt") || dedicatedSignup;
    }

    private boolean isPdfUrl(Uri uri) {
        String path = uri.getPath() == null ? "" : uri.getPath().toLowerCase();
        String query = uri.getQuery() == null ? "" : uri.getQuery().toLowerCase();
        return path.endsWith(".pdf") || query.contains(".pdf");
    }

    private void downloadPdf(String url, String userAgent, String contentDisposition) {
        try {
            Uri uri = Uri.parse(url);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            if (!("http".equals(scheme) || "https".equals(scheme))) return;
            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            DownloadManager.Request request = new DownloadManager.Request(uri);
            String name = URLUtil.guessFileName(url, contentDisposition, "application/pdf");
            if (name == null || name.trim().isEmpty()) name = "document.pdf";
            if (!name.toLowerCase().endsWith(".pdf")) name += ".pdf";
            request.setTitle(name);
            request.setDescription("Downloading PDF");
            request.setMimeType("application/pdf");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            String ua = userAgent;
            if (ua == null || ua.trim().isEmpty()) ua = web.getSettings().getUserAgentString();
            if (ua != null) request.addRequestHeader("User-Agent", ua);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null && !cookie.isEmpty()) request.addRequestHeader("Cookie", cookie);
            String referer = web.getUrl();
            if (referer != null && !referer.isEmpty()) request.addRequestHeader("Referer", referer);
            manager.enqueue(request);
            Toast.makeText(this, "PDF downloading… check Downloads/notification", Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "PDF download start nahi ho paya", Toast.LENGTH_LONG).show();
        }
    }
    private boolean routeNavigation(Uri uri) {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        // Relative links and ordinary HTTP(S) pages remain in the app WebView.
        if (scheme.isEmpty()) return false;
        if ("about".equals(scheme) || "javascript".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme)) return false;

        if ("http".equals(scheme) || "https".equals(scheme)) {
            if (isPdfUrl(uri)) {
                // Android WebView does not render PDFs reliably on many devices.
                // Open PDF URLs in the system browser/PDF viewer instead of loading
                // them in WebView; fall back to DownloadManager if no viewer exists.
                try {
                    Intent pdfViewer = new Intent(Intent.ACTION_VIEW, uri);
                    pdfViewer.addCategory(Intent.CATEGORY_BROWSABLE);
                    startActivity(pdfViewer);
                } catch (Exception noViewer) {
                    downloadPdf(uri.toString(), web.getSettings().getUserAgentString(), null);
                }
                return true;
            }
            if (!shouldOpenOutsideApp(uri)) return false;
            try {
                Intent browser = new Intent(Intent.ACTION_VIEW, uri);
                browser.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(browser);
            } catch (Exception ignored) {}
            return true;
        }

        try {
            Intent external;
            if ("intent".equals(scheme)) {
                external = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                if (external.getPackage() != null) {
                    try { startActivity(external); return true; } catch (Exception ignored) {}
                    external.setPackage(null);
                }
                if (external.getData() != null) {
                    startActivity(new Intent(Intent.ACTION_VIEW, external.getData()));
                    return true;
                }
            } else {
                external = new Intent(Intent.ACTION_VIEW, uri);
                external.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(external);
                return true;
            }
        } catch (Exception ignored) {}
        return true;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xFF8B1028);
        getWindow().setNavigationBarColor(0xFF8B1028);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(getApplicationContext());
        web.setLayerType(android.view.View.LAYER_TYPE_HARDWARE, null);
        if (Build.VERSION.SDK_INT >= 26) {
            web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, true);
        }
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        GoogleSignInOptions googleOptions = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                .requestEmail()
                .requestIdToken("709583427121-rkucf4cbr5rmn6bhb11pou45ivn6aj9d.apps.googleusercontent.com")
                .build();
        googleSignInClient = GoogleSignIn.getClient(this, googleOptions);
        textToSpeech = new TextToSpeech(this, status -> {
            ttsReady = false;
            if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                try {
                    int languageStatus = textToSpeech.setLanguage(new Locale("hi", "IN"));
                    if (languageStatus < TextToSpeech.LANG_AVAILABLE) {
                        languageStatus = textToSpeech.setLanguage(new Locale("en", "IN"));
                    }
                    ttsReady = languageStatus >= TextToSpeech.LANG_AVAILABLE;
                } catch (Exception ignored) { ttsReady = false; }
            }
            if (ttsReady) {
                dispatchVoiceEvent("ttsReady", "Android speaker ready.");
                if (pendingTtsText != null) {
                    String queued = pendingTtsText;
                    String queuedLanguage = pendingTtsLanguage;
                    pendingTtsText = null;
                    speakNativeText(queued, queuedLanguage);
                }
            } else {
                dispatchVoiceEvent("ttsError", "Android Text-to-Speech engine is unavailable or has no installed voice data.");
            }
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " HIMAPPWebView/1.0");
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setLoadsImagesAutomatically(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        HimAppBridge bridge = new HimAppBridge();
        web.addJavascriptInterface(bridge, "HimApp");
        web.addJavascriptInterface(bridge, "HIMNative");

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return routeNavigation(request.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return routeNavigation(Uri.parse(url));
            }
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                try {
                    Uri page = Uri.parse(url);
                    String host = page.getHost() == null ? "" : page.getHost().toLowerCase();
                    boolean appHost = "himapps000122.vercel.app".equals(host)
                            || host.endsWith(".himapps000122.vercel.app")
                            || "himapps.vercel.app".equals(host);
                    if (appHost) {
                        // Intercept only Free Batches site cards. All other links retain
                        // the exact existing external-browser / installed-app behavior.
                        String js = "(function(){if(window.__himAppSiteCardRoutingInstalled)return;"
                                + "window.__himAppSiteCardRoutingInstalled=true;"
                                + "document.addEventListener('click',function(e){"
                                + "var a=e.target&&e.target.closest?e.target.closest('a.a-dl:not([data-vip=\\\"1\\\"])'):null;"
                                + "if(!a)return;"
                                + "e.preventDefault();e.stopPropagation();"
                                + "if(window.HIMNative&&typeof window.HIMNative.openSite==='function')"
                                + "window.HIMNative.openSite(a.href);"
                                + "},true);})();";
                        view.evaluateJavascript(js, null);
                    }
                } catch (Exception ignored) {}
            }
        });

        web.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if ((mimetype != null && mimetype.toLowerCase().contains("pdf")) || isPdfUrl(Uri.parse(url))) {
                downloadPdf(url, userAgent, contentDisposition);
            } else {
                try { Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); browser.addCategory(Intent.CATEGORY_BROWSABLE); startActivity(browser); }
                catch (Exception ignored) {}
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileResult != null) fileResult.onReceiveValue(null);
                fileResult=callback;
                Intent pick;
                try { pick=params.createIntent(); }
                catch(Exception e) { pick=new Intent(Intent.ACTION_GET_CONTENT); pick.addCategory(Intent.CATEGORY_OPENABLE); pick.setType("*/*"); }
                try { startActivityForResult(pick, PICK_FILE); return true; }
                catch(Exception e) { fileResult=null; callback.onReceiveValue(null); return false; }
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    ArrayList<String> perms=new ArrayList<>();
                    for(String r:request.getResources()) {
                        if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED) perms.add(Manifest.permission.CAMERA);
                        if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED) perms.add(Manifest.permission.RECORD_AUDIO);
                    }
                    if(perms.isEmpty()) { request.grant(request.getResources()); return; }
                    pendingWebPermission=request;
                    pendingAndroidPermissions.clear(); pendingAndroidPermissions.addAll(perms);
                    requestPermissions(perms.toArray(new String[0]), WEB_PERMS);
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if(pendingWebPermission==request) pendingWebPermission=null;
            }
        });

        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY);
        }
        // Always launch the app's own URL directly in WebView, never via ACTION_VIEW.
        if (state==null) web.loadUrl("https://himapps000122.vercel.app/index.html");
        else if (web.restoreState(state)==null) web.loadUrl("https://himapps000122.vercel.app/index.html");
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
        if (requestCode == GOOGLE_SIGN_IN) {
            if (resultCode != RESULT_OK || data == null) {
                dispatchGoogleSignInError("Google account selection was cancelled.");
                return;
            }
            try {
                GoogleSignInAccount account = GoogleSignIn.getSignedInAccountFromIntent(data)
                        .getResult(ApiException.class);
                if (account == null || account.getIdToken() == null || account.getIdToken().isEmpty()) {
                    dispatchGoogleSignInError("Google did not return a sign-in token. Check the Google sign-in configuration.");
                    return;
                }
                dispatchGoogleSignInEvent(account.getIdToken(), account.getEmail(), account.getDisplayName());
            } catch (ApiException error) {
                dispatchGoogleSignInError("Google sign-in failed (code " + error.getStatusCode() + ").");
            } catch (Exception error) {
                dispatchGoogleSignInError("Google sign-in could not be completed.");
            }
            return;
        }
        if(requestCode==PICK_FILE && fileResult!=null) {
            Uri[] uris=null;
            if(resultCode==RESULT_OK && data!=null) {
                if(data.getClipData()!=null) {
                    int n=data.getClipData().getItemCount(); uris=new Uri[n];
                    for(int i=0;i<n;i++) uris[i]=data.getClipData().getItemAt(i).getUri();
                } else if(data.getData()!=null) uris=new Uri[]{data.getData()};
            }
            fileResult.onReceiveValue(uris); fileResult=null;
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(requestCode,permissions,results);
        if (requestCode == VOICE_PERMS) {
            boolean granted = results != null && results.length > 0 &&
                    results[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) startNativeVoiceInput();
            else { dispatchVoiceEvent("error", "Microphone permission denied."); dispatchVoiceEvent("end", ""); }
        }
        if(requestCode==WEB_PERMS && pendingWebPermission!=null) {
            boolean ok=true; for(int r:results) if(r!=PackageManager.PERMISSION_GRANTED) ok=false;
            try { if(ok) pendingWebPermission.grant(pendingWebPermission.getResources()); else pendingWebPermission.deny(); } catch(Exception ignored) {}
            pendingWebPermission=null;
        }
    }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); if(web!=null) web.saveState(out); }
    @Override public void onBackPressed() { if(web!=null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() {
        if(fileResult!=null) { fileResult.onReceiveValue(null); fileResult=null; }
        if(pendingWebPermission!=null) { try{pendingWebPermission.deny();}catch(Exception ignored){} pendingWebPermission=null; }
        if (speechRecognizer != null) { try { speechRecognizer.destroy(); } catch (Exception ignored) {} speechRecognizer = null; }
        if (textToSpeech != null) { try { textToSpeech.stop(); textToSpeech.shutdown(); } catch (Exception ignored) {} textToSpeech = null; }
        if(web!=null) { web.stopLoading(); web.setWebChromeClient(null); web.setWebViewClient(null); web.destroy(); web=null; }
        super.onDestroy();
    }
}
