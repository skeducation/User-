# HIM APP Android (PWA / Trusted Web Activity)

This Android project launches the existing HIM APP PWA at `https://himapps000122.vercel.app/apks.html` using Chrome Custom Tabs / Trusted Web Activity. The Android application ID is `com.himapp`.

## Web features

The web app remains the source of truth. Gallery/file selection, camera capture, microphone, speech, downloads and notifications are provided by the installed Chrome browser and the website's existing PWA implementation. The Android wrapper does not bypass Android or browser permission prompts; users must grant permissions when asked.

## Required for verified fullscreen

Add a Digital Asset Links file at `https://himapps000122.vercel.app/.well-known/assetlinks.json` with the Android app package name `com.himapp` and the SHA-256 fingerprint of the certificate that signs the distributed APK. Until the exact signing fingerprint is configured, Chrome may show browser chrome instead of verified fullscreen. Never publish a guessed fingerprint.

## Build

Open this `android-pwa` directory in Android Studio and build the `app` debug variant. Use a stable release keystore for distribution, then publish its SHA-256 certificate fingerprint in `assetlinks.json` and rebuild/release the APK.

## Important

The Android wrapper does not itself repair missing web permissions or broken upload/AI endpoints in the website. Those must be supported by the PWA running at the URL above. The web app's manifest/service worker and permission flows remain responsible for PWA behavior.
