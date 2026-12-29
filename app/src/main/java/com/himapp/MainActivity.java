package com.himapp;

import android.annotation.SuppressLint;
import android.Manifest;
import android.content.pm.PackageManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.Locale;
import org.json.JSONObject;
import android.webkit.JavascriptInterface;
import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import androidx.browser.customtabs.CustomTabsIntent;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

public class MainActivity extends Activity {
    private static final String HOME = "https://himapps000122.vercel.app/";
    private static final String APP_HOST = "himapps000122.vercel.app";
    private WebView webView;
    private FrameLayout root;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private static final int VOICE_PERMISSION_REQUEST = 7314;
    private int fullscreenPreviousOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        root = findViewById(R.id.root);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            getWindow().setStatusBarColor(Color.WHITE);
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (fullscreenView != null) return insets;
            int topInset;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                topInset = insets.getInsets(WindowInsets.Type.statusBars()).top;
            } else {
                topInset = insets.getSystemWindowInsetTop();
            }
            v.setPadding(v.getPaddingLeft(), topInset, v.getPaddingRight(), v.getPaddingBottom());
            return insets;
        });
        root.requestApplyInsets();

        webView = findViewById(R.id.webview);
        WebView.setWebContentsDebuggingEnabled(false);
        webView.addJavascriptInterface(new HimNativeBridge(), "HIMNative");
        textToSpeech = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                int language = textToSpeech.setLanguage(new Locale("hi", "IN"));
                if (language < TextToSpeech.LANG_AVAILABLE) textToSpeech.setLanguage(new Locale("en", "IN"));
            }
        });
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setBackgroundColor(Color.WHITE);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setScrollBarStyle(View.SCROLLBARS_INSIDE_OVERLAY);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        // Keep HTML5 playback inline and allow player controls to enter native fullscreen.
        s.setMediaPlaybackRequiresUserGesture(false);
        // Compatibility mode permits only mixed content WebView considers safe; unlike
        // ALWAYS_ALLOW it does not indiscriminately enable insecure active content.
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            s.setOffscreenPreRaster(true);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            s.setSafeBrowsingEnabled(true);
        }
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setBlockNetworkImage(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setLoadsImagesAutomatically(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setLoadsImagesAutomatically(true);
        // Keep popup/new-window navigation in the same WebView. This preserves the page/player
        // context instead of creating a second WebView with different media state.
        s.setSupportMultipleWindows(false);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(android.webkit.PermissionRequest request) {
                // HTML media capture is not used for AI voice; voice input uses Android SpeechRecognizer.
                request.deny();
            }
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
                fullscreenView = view;
                fullscreenCallback = callback;
                fullscreenPreviousOrientation = getRequestedOrientation();

                // The Chrome player requests landscape when entering fullscreen. WebView does
                // not automatically apply that browser-level orientation lock to the Activity,
                // so explicitly let the device rotate to either landscape direction.
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);

                root.addView(fullscreenView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        Gravity.CENTER));
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                fullscreenView.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                fullscreenView.requestFocus();
            }

            @Override public void onHideCustomView() { exitFullscreen(); }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    if (isSocialHost(uri.getHost())) {
                        openExternalUrl(uri);
                        return true;
                    }
                    return false;
                }
                openExternalUrl(uri);
                return true;
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = Uri.parse(url);
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    if (isSocialHost(uri.getHost())) {
                        openExternalUrl(uri);
                        return true;
                    }
                    return false;
                }
                openExternalUrl(uri);
                return true;
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                super.onReceivedError(view, request, error);
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, android.webkit.WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
            }

            private boolean isInternalAppUrl(Uri uri) {
                String scheme = uri.getScheme();
                String host = uri.getHost();
                return ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                        && host != null && APP_HOST.equalsIgnoreCase(host);
            }
        });

        if (savedInstanceState == null) {
            webView.loadUrl(HOME);
        } else {
            webView.restoreState(savedInstanceState);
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

    private class HimNativeBridge {
        @JavascriptInterface public void startSpeechRecognition() {
            runOnUiThread(() -> startNativeSpeechRecognition());
        }
        @JavascriptInterface public void speakText(String text, String language) {
            runOnUiThread(() -> {
                if (textToSpeech == null || !ttsReady) {
                    dispatchNativeSpeechResult("", "tts-unavailable");
                    return;
                }
                String clean = text == null ? "" : text.trim();
                if (clean.isEmpty()) return;
                if (clean.length() > 3500) clean = clean.substring(0, 3500);
                Locale locale = language != null && language.toLowerCase().startsWith("hi")
                        ? new Locale("hi", "IN") : new Locale("en", "IN");
                int availability = textToSpeech.setLanguage(locale);
                if (availability < TextToSpeech.LANG_AVAILABLE) {
                    availability = textToSpeech.setLanguage(new Locale("en", "IN"));
                }
                if (availability < TextToSpeech.LANG_AVAILABLE) {
                    dispatchNativeSpeechResult("", "tts-unavailable");
                    return;
                }
                textToSpeech.setSpeechRate(1.0f);
                textToSpeech.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "him-ai-" + System.currentTimeMillis());
            });
        }
        @JavascriptInterface public void stopSpeaking() {
            runOnUiThread(() -> { if (textToSpeech != null) textToSpeech.stop(); });
        }
    }

    private void dispatchNativeSpeechResult(String text, String error) {
        if (webView == null) return;
        String js = "window.dispatchEvent(new CustomEvent('him-native-speech-result',{detail:{text:"
                + JSONObject.quote(text == null ? "" : text) + ",error:"
                + JSONObject.quote(error == null ? "" : error) + "}}));";
        runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(js, null); });
    }

    private void startNativeSpeechRecognition() {
        if (Build.VERSION.SDK_INT >= 23 &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, VOICE_PERMISSION_REQUEST);
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            dispatchNativeSpeechResult("", "recognizer-unavailable");
            return;
        }
        try {
            if (speechRecognizer == null) {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onError(int error) {
                        String message = error == SpeechRecognizer.ERROR_NO_MATCH ||
                                error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "no-speech" :
                                error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "not-allowed" :
                                error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "network" :
                                "speech-error";
                        dispatchNativeSpeechResult("", message);
                    }
                    @Override public void onResults(Bundle results) {
                        ArrayList<String> matches = results == null ? null :
                                results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        dispatchNativeSpeechResult(matches != null && !matches.isEmpty() ? matches.get(0) : "", "");
                    }
                    @Override public void onPartialResults(Bundle results) {}
                    @Override public void onEvent(int eventType, Bundle params) {}
                });
            }
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "hi-IN");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speechRecognizer.startListening(intent);
        } catch (Exception error) {
            dispatchNativeSpeechResult("", "speech-error");
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == VOICE_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startNativeSpeechRecognition();
            } else {
                dispatchNativeSpeechResult("", "not-allowed");
            }
        }
    }

    private void openExternalUrl(Uri uri) {
        String scheme = uri.getScheme();
        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT).replaceFirst("^www\\.", "");
            String[] packages = (host.equals("wa.me") || host.equals("whatsapp.com") || host.endsWith(".whatsapp.com"))
                    ? new String[]{"com.whatsapp", "com.whatsapp.w4b"}
                    : (host.equals("youtube.com") || host.endsWith(".youtube.com") || host.equals("youtu.be") || host.endsWith(".youtu.be")
                        || host.equals("youtube-nocookie.com") || host.endsWith(".youtube-nocookie.com"))
                        ? new String[]{"com.google.android.youtube"}
                        : (host.equals("t.me") || host.equals("telegram.me") || host.equals("telegram.org") || host.endsWith(".telegram.org"))
                            ? new String[]{"org.telegram.messenger", "org.thunderdog.challegram"} : new String[0];
            for (String packageName : packages) {
                try {
                    Intent app = new Intent(Intent.ACTION_VIEW, uri);
                    app.setPackage(packageName);
                    app.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(app);
                    return;
                } catch (Exception ignored) {}
            }
            // No matching app installed: use the system browser for the original link.
            try {
                CustomTabsIntent tabs = new CustomTabsIntent.Builder().setShowTitle(true).build();
                tabs.launchUrl(this, uri);
                return;
            } catch (Exception ignored) {}
        }
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
        catch (Exception ignored) { /* Unsupported external scheme. */ }
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        View v = fullscreenView;
        fullscreenView = null;
        root.removeView(v);
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        setRequestedOrientation(fullscreenPreviousOrientation);
        if (fullscreenCallback != null) {
            WebChromeClient.CustomViewCallback cb = fullscreenCallback;
            fullscreenCallback = null;
            cb.onCustomViewHidden();
        }
        root.requestApplyInsets();
        webView.requestFocus();
    }

    @Override protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override public void onBackPressed() {
        if (fullscreenView != null) {
            exitFullscreen();
            return;
        }
        if (webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (fullscreenView != null) exitFullscreen();
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
