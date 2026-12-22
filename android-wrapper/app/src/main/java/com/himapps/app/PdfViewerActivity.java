package com.himapps.app;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.view.Gravity;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.IOException;

public class PdfViewerActivity extends Activity {
    private ParcelFileDescriptor descriptor;
    private PdfRenderer renderer;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(242, 244, 248));
        TextView title = new TextView(this);
        title.setText("HIM APP PDF Viewer");
        title.setTextColor(Color.WHITE);
        title.setTextSize(17);
        title.setGravity(Gravity.CENTER_VERTICAL);
        title.setPadding(18, 14, 18, 14);
        title.setBackgroundColor(Color.rgb(25, 35, 55));
        root.addView(title, new LinearLayout.LayoutParams(-1, -2));
        ScrollView scroll = new ScrollView(this);
        LinearLayout pages = new LinearLayout(this);
        pages.setOrientation(LinearLayout.VERTICAL);
        pages.setPadding(8, 10, 8, 18);
        scroll.addView(pages);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        try {
            String raw = getIntent().getStringExtra("pdf_uri");
            if (raw == null) throw new IOException("PDF file is missing");
            descriptor = getContentResolver().openFileDescriptor(Uri.parse(raw), "r");
            if (descriptor == null) throw new IOException("Cannot open PDF file");
            renderer = new PdfRenderer(descriptor);
            int width = getResources().getDisplayMetrics().widthPixels - 24;
            for (int i = 0; i < renderer.getPageCount(); i++) {
                PdfRenderer.Page page = renderer.openPage(i);
                int bitmapWidth = Math.max(1, Math.min(width, 1400));
                int bitmapHeight = Math.max(1, Math.round(bitmapWidth * (float) page.getHeight() / page.getWidth()));
                Bitmap bitmap = Bitmap.createBitmap(bitmapWidth, bitmapHeight, Bitmap.Config.ARGB_8888);
                bitmap.eraseColor(Color.WHITE);
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                page.close();
                ImageView image = new ImageView(this);
                image.setImageBitmap(bitmap);
                image.setAdjustViewBounds(true);
                image.setBackgroundColor(Color.WHITE);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
                lp.setMargins(0, 5, 0, 12);
                pages.addView(image, lp);
            }
            if (renderer.getPageCount() == 0) throw new IOException("PDF has no pages");
        } catch (Exception error) {
            Toast.makeText(this, "PDF open nahi ho paya: " + error.getMessage(), Toast.LENGTH_LONG).show();
            finish();
        }
    }

    @Override protected void onDestroy() {
        try { if (renderer != null) renderer.close(); } catch (Exception ignored) {}
        try { if (descriptor != null) descriptor.close(); } catch (Exception ignored) {}
        super.onDestroy();
    }
}