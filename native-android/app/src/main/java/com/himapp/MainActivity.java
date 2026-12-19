package com.himapp;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.view.ViewGroup;
import java.util.ArrayList;

public class MainActivity extends Activity {
    private static final int PICK_FILE = 1001, WEB_PERMS = 1002, NOTIFY = 1003;
    private WebView web;
    private ValueCallback<Uri[]> fileResult;
    private PermissionRequest pendingWebPermission;
    private final ArrayList<String> pendingAndroidPermissions = new ArrayList<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(0xFF8B1028);
        getWindow().setNavigationBarColor(0xFF8B1028);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(getApplicationContext());
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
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

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u=request.getUrl();
                String scheme=u.getScheme()==null?"":u.getScheme().toLowerCase();
                if ("http".equals(scheme) || "https".equals(scheme)) return false;
                if ("about".equals(scheme) || "javascript".equals(scheme)) return false;
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u=Uri.parse(url); String scheme=u.getScheme()==null?"":u.getScheme().toLowerCase();
                return !("http".equals(scheme)||"https".equals(scheme)||"about".equals(scheme)||"javascript".equals(scheme));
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
        if (state==null) web.loadUrl("https://himapps000122.vercel.app/index.html");
        else if (web.restoreState(state)==null) web.loadUrl("https://himapps000122.vercel.app/index.html");
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data) {
        super.onActivityResult(requestCode,resultCode,data);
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
        if(web!=null) { web.stopLoading(); web.setWebChromeClient(null); web.setWebViewClient(null); web.destroy(); web=null; }
        super.onDestroy();
    }
}
