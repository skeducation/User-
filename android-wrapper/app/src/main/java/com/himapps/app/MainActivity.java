package com.himapps.app;

import android.app.Activity;
import android.graphics.Color;
import android.content.Intent;
import android.net.Uri;

import org.mozilla.geckoview.GeckoSession.NavigationDelegate.AllowOrDeny;
import org.mozilla.geckoview.GeckoResult;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;

import org.mozilla.geckoview.GeckoRuntime;
import org.mozilla.geckoview.GeckoRuntimeSettings;
import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoSessionSettings;
import org.mozilla.geckoview.GeckoView;

public class MainActivity extends Activity {
    private static final String HOME = "https://himapps000122.vercel.app/";
    private static GeckoRuntime runtime;
    private GeckoSession session;
    private GeckoView geckoView;
    private boolean canGoBack;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.WHITE);
        getWindow().setNavigationBarColor(Color.WHITE);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        geckoView = new GeckoView(this);
        geckoView.setBackgroundColor(Color.WHITE);
        geckoView.setViewBackend(GeckoView.BACKEND_SURFACE_VIEW);
        root.addView(geckoView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        if (runtime == null) {
            GeckoRuntimeSettings runtimeSettings = new GeckoRuntimeSettings.Builder()
                    .debugLogging(false)
                    .build();
            runtime = GeckoRuntime.create(this, runtimeSettings);
        }

        GeckoSessionSettings settings = new GeckoSessionSettings.Builder()
                .allowJavascript(true)
                .viewportMode(GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
                .displayMode(GeckoSessionSettings.DISPLAY        session = new GeckoSession(settings);

        session.setNavigationDelegate(new GeckoSession.NavigationDelegate() {
            @Override
            public void onCanGoBack(GeckoSession session, boolean value) {
                canGoBack = value;
            }

            @Override
            public void onCanGoForward(GeckoSession session, boolean value) {
            }

            @Override
            public GeckoResult<AllowOrDeny> onLoadRequest(
                    GeckoSession session, GeckoSession.NavigationDelegate.LoadRequest request) {
                String uri = request.uri;
                if (uri != null && (uri.startsWith("http://") || uri.startsWith("https://"))) {
                    String lower = uri.toLowerCase();
                    if (lower.contains(".mp4") || lower.contains(".m3u8")
                            || lower.contains("youtube.com/watch")
                            || lower.contains("youtu.be/")
                            || lower.contains("video")) {
                        try {
                            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(intent);
                            return GeckoResult.fromValue(AllowOrDeny.DENY);
                        } catch (Exception ignored) {
                        }
                    }
                }
                return GeckoResult.fromValue(AllowOrDeny.ALLOW);
            }
        });

        session.setContentDelegate(new GeckoSession.ContentDelegate() {
            @Override
            public void onFullScreen(GeckoSession session, boolean fullScreen) {
                if (fullScreen) {
                    getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN,
                            WindowManager.LayoutParams.FLAG_FULLSCREEN);
                    getWindow().getDecorView().setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
                            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN |
                            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                    getWindow().getDecorView().setSystemUiVisibility(
                            View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
                }
            }

            @Override public void onCrash(GeckoSession session) { reloadSession(); }
            @Override public void onKill(GeckoSession session) { reloadSession(); }
        });
(GeckoSession session) { reloadSession(); }
            @Override public void onKill(GeckoSession session) { reloadSession(); }
        });

        session.open(runtime);
        geckoView.setSession(session);
        session.loadUri(HOME);
    }

    private void reloadSession() {
        runOnUiThread(() -> {
            if (session != null && session.isOpen()) session.reload();
        });
    }

    @Override public void onBackPressed() {
        if (session != null && canGoBack) session.goBack();
        else super.onBackPressed();
    }

    @Override protected void onResume() {
        super.onResume();
        if (session != null) session.setActive(true);
    }

    @Override protected void onPause() {
        if (session != null) session.setActive(false);
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (session != null) {
            session.close();
            session = null;
        }
        super.onDestroy();
    }
}
