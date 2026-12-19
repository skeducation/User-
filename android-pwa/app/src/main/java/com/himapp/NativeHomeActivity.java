package com.himapp;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** Native HIM APP home screen, using a familiar video-app style layout. */
public final class NativeHomeActivity extends Activity {
    private static final int BG = Color.rgb(12, 13, 17);
    private static final int PANEL = Color.rgb(28, 29, 34);
    private static final int MUTED = Color.rgb(170, 172, 180);
    private static final int ACCENT = Color.rgb(190, 30, 58);
    private LinearLayout feed;
    private String filter = "All";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(BG);
        getWindow().getDecorView().setSystemUiVisibility(0);
        build();
    }

    private void build() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(10), dp(14), dp(8));
        TextView logo = new TextView(this);
        logo.setText("▶  HIM APP");
        logo.setTextColor(Color.WHITE);
        logo.setTextSize(22);
        logo.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        header.addView(logo, new LinearLayout.LayoutParams(0, dp(46), 1));
        TextView searchIcon = new TextView(this);
        searchIcon.setText("⌕");
        searchIcon.setTextSize(30);
        searchIcon.setTextColor(Color.WHITE);
        searchIcon.setGravity(Gravity.CENTER);
        header.addView(searchIcon, new LinearLayout.LayoutParams(dp(44), dp(46)));
        root.addView(header);

        EditText search = new EditText(this);
        search.setSingleLine(true);
        search.setTextSize(14);
        search.setTextColor(Color.WHITE);
        search.setHintTextColor(MUTED);
        search.setHint("Search batches, chat and help");
        search.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        search.setPadding(dp(15), 0, dp(15), 0);
        search.setBackground(round(PANEL, 24));
        LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(-1, dp(44));
        sp.setMargins(dp(14), 0, dp(14), dp(10));
        root.addView(search, sp);
        search.setOnEditorActionListener((v, action, event) -> {
            String q = search.getText().toString().trim();
            if (!q.isEmpty()) openPage("https://himapps000122.vercel.app/index.html");
            return true;
        });

        HorizontalScrollView chipsScroll = new HorizontalScrollView(this);
        chipsScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = new LinearLayout(this);
        chips.setPadding(dp(12), dp(2), dp(12), dp(10));
        String[] labels = {"All", "Free Batches", "AI Help", "Chat", "VIP"};
        for (String label : labels) {
            TextView chip = new TextView(this);
            chip.setText(label);
            chip.setTextSize(13);
            chip.setTextColor(Color.WHITE);
            chip.setGravity(Gravity.CENTER);
            chip.setPadding(dp(16), dp(9), dp(16), dp(9));
            chip.setBackground(round(label.equals(filter) ? ACCENT : PANEL, 22));
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2, -2);
            p.rightMargin = dp(8);
            chips.addView(chip, p);
            chip.setOnClickListener(v -> { filter = label; renderFeed(); });
        }
        chipsScroll.addView(chips);
        root.addView(chipsScroll);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        feed = new LinearLayout(this);
        feed.setOrientation(LinearLayout.VERTICAL);
        feed.setPadding(dp(14), dp(4), dp(14), dp(14));
        scroll.addView(feed);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout nav = new LinearLayout(this);
        nav.setGravity(Gravity.CENTER);
        nav.setBackgroundColor(Color.rgb(20, 21, 25));
        String[][] items = {{"⌂", "Home"}, {"▣", "Batches"}, {"✉", "Chat"}, {"●", "Profile"}};
        for (String[] item : items) {
            LinearLayout cell = new LinearLayout(this);
            cell.setOrientation(LinearLayout.VERTICAL);
            cell.setGravity(Gravity.CENTER);
            TextView glyph = new TextView(this);
            glyph.setText(item[0]); glyph.setTextSize(21); glyph.setTextColor(Color.WHITE);
            glyph.setGravity(Gravity.CENTER);
            TextView caption = new TextView(this);
            caption.setText(item[1]); caption.setTextSize(10); caption.setTextColor(MUTED);
            caption.setGravity(Gravity.CENTER);
            cell.addView(glyph); cell.addView(caption);
            cell.setPadding(0, dp(9), 0, dp(8));
            nav.addView(cell, new LinearLayout.LayoutParams(0, -2, 1));
            cell.setOnClickListener(v -> {
                if ("Home".equals(item[1])) { filter = "All"; renderFeed(); }
                else if ("Batches".equals(item[1])) openPage("https://himapps000122.vercel.app/index.html");
                else if ("Chat".equals(item[1])) openPage("https://himapps000122.vercel.app/chat.html");
                else openPage("https://himapps000122.vercel.app/profile.html");
            });
        }
        root.addView(nav);
        setContentView(root);
        renderFeed();
    }

    private void renderFeed() {
        feed.removeAllViews();
        if (filter.equals("All") || filter.equals("Free Batches")) addCard("FREE BATCHES", "Explore available learning batches", "Open Free Batches", "https://himapps000122.vercel.app/index.html", "▣");
        if (filter.equals("All") || filter.equals("AI Help")) addCard("AI STUDY ASSISTANT", "Ask questions, get explanations and study help", "Open AI Help", "https://himapps000122.vercel.app/ai-fast-solution.html", "✦");
        if (filter.equals("All") || filter.equals("Chat")) addCard("CHAT WITH HIM APP", "Continue your conversations and get support", "Open Chat", "https://himapps000122.vercel.app/chat.html", "✉");
        if (filter.equals("All") || filter.equals("VIP")) addCard("VIP ACCESS", "View available VIP access and plans", "View VIP", "https://himapps000122.vercel.app/vip.html", "★");
        if (filter.equals("All")) addCard("YOUR PROFILE", "Manage your account and preferences", "Open Profile", "https://himapps000122.vercel.app/profile.html", "●");
    }

    private void addCard(String title, String description, String action, String url, String symbol) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(14), dp(14), dp(14), dp(14));
        card.setBackground(round(PANEL, 16));
        LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(-1, -2);
        cp.bottomMargin = dp(12);
        feed.addView(card, cp);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        TextView icon = new TextView(this);
        icon.setText(symbol); icon.setTextSize(26); icon.setTextColor(Color.WHITE);
        icon.setGravity(Gravity.CENTER);
        icon.setBackground(round(ACCENT, 12));
        top.addView(icon, new LinearLayout.LayoutParams(dp(52), dp(52)));
        TextView name = new TextView(this);
        name.setText(title); name.setTextColor(Color.WHITE); name.setTextSize(16);
        name.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        name.setPadding(dp(12), 0, 0, 0);
        top.addView(name);
        card.addView(top);
        TextView desc = new TextView(this);
        desc.setText(description); desc.setTextColor(MUTED); desc.setTextSize(13);
        desc.setPadding(0, dp(12), 0, dp(12));
        card.addView(desc);
        TextView button = new TextView(this);
        button.setText(action + "  ›");
        button.setTextColor(Color.WHITE); button.setTextSize(13);
        button.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        button.setGravity(Gravity.CENTER);
        button.setBackground(round(ACCENT, 10));
        card.addView(button, new LinearLayout.LayoutParams(-1, dp(40)));
        card.setOnClickListener(v -> openPage(url));
        button.setOnClickListener(v -> openPage(url));
    }

    private void openPage(String url) {
        try {
            Intent intent = new Intent(this, MainActivity.class);
            intent.putExtra("himapp_start_url", url);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "Page could not be opened", Toast.LENGTH_SHORT).show();
        }
    }

    private GradientDrawable round(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radius));
        return d;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}