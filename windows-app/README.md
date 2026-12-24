# HIM APP for Windows

This desktop wrapper opens the existing HIM APP website without changing its website UI, Firebase data, login flow, or app features.

## Build locally

1. Install Node.js 20 or newer on Windows.
2. Open PowerShell in this folder.
3. Run:

```powershell
npm install
npm run dist:win
```

The installer and portable executable are written to `dist/`.

## GitHub Actions

The repository workflow **Build HIM APP Windows** builds both:
- `HIM-APP-Setup-1.0.0.exe` — installable Windows app
- `HIM-APP-Portable-1.0.0.exe` — portable app

The workflow uploads them as a downloadable Actions artifact. It does not modify or redeploy the Android APK or the website.


The packaged desktop target is intended for Windows 10 and Windows 11 (64-bit).
