package com.himapp;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Typeface;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * First native UI milestone. Kept separate from the legacy WebView entry point
 * until authentication and data repositories are migrated and verified.
 */
public final class NativeHomeActivity extends Activity {
    private static final int BG = Color.rgb(10, 12, 24);
    private static final int PANEL = Color.rgb(24, 28, 48);
    private static final int ACCENT = Color.rgb(190, 35, 70);
    private LinearLayout root;
    private LinearLayout content;
    private String selected = "FREE BATCHES";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        build();
        showTab(selected);
    }

    private void build() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);
        root.setPadding(dp(18), dp(18), dp(18), dp(12));

        TextView brand = new TextView(this);
        brand.setText("HIM APP");
        brand.setTextColor(Color.WHITE);
        brand.setTextSize(23);
        brand.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        brand.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(brand, new LinearLayout.LayoutParams(-1, dp(54)));

        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(-1, 0, 1);
        cp.topMargin = dp(12);
        cp.bottomMargin = dp(12);
        root.addView(content, cp);

        LinearLayout nav = new LinearLayout(this);
        nav.setOrientation(LinearLayout.HORIZONTAL);
        nav.setPadding(dp(5), dp(5), dp(5), dp(5));
        nav.setBackgroundColor(PANEL);
        nav.setGravity(Gravity.CENTER);
        String[] tabs = {"FREE BATCHES", "CHAT", "PROFILE"};
        for (String tab : tabs) {
            TextView item = new TextView(this);
            item.setText(tab);
            item.setTextColor(Color.WHITE);
            item.setTextSize(11);
            item.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            item.setGravity(Gravity.CENTER);
            item.setPadding(dp(4), dp(16), dp(4), dp(16));
            item.setOnClickListener(v -> showTab(tab));
            nav.addView(item, new LinearLayout.LayoutParams(0, -2, 1));
        }
        root.addView(nav, new LinearLayout.LayoutParams(-1, -2));
        setContentView(root);
    }

    private void showTab(String tab) {
        selected = tab;
        content.removeAllViews();
        TextView heading = new TextView(this);
        heading.setText(tab);
        heading.setTextColor(Color.WHITE);
        heading.setTextSize(21);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        content.addView(heading);

        TextView note = new TextView(this);
        note.setTextColor(Color.LTGRAY);
        note.setTextSize(14);
        note.setLineSpacing(dp(5), 1f);
        if ("FREE BATCHES".equals(tab)) {
            note.setText("Native Free Batches screen foundation\n\nThe secure account and batch-data connection is being migrated next. Your existing web app remains unchanged.");
        } else if ("CHAT".equals(tab)) {
            note.setText("Native Chat screen foundation\n\nPrivate Admin Chat, Group Discussion and AI need their authenticated data services connected before use.");
        } else {
            note.setText("Native Profile screen foundation\n\nProfile, photo upload, VIP and account settings will be connected after native sign-in is migrated.");
        }
        LinearLayout.LayoutParams np = new LinearLayout.LayoutParams(-1, -2);
        np.topMargin = dp(18);
        content.addView(note, np);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}