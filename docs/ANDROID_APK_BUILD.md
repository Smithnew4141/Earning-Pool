# Earning Pool — Android APK Build Guide (User App Only)

This repository is configured with **Capacitor Android** so the **User App** runs as an installable Android **APK** while your **Backend (`server.ts` + Firestore)** and **Admin Panel** remain hosted on your web VPS.

---

## Option 1: Build the APK Automatically via GitHub Actions (No PC / Android Studio Needed)

1. Push the latest code to your GitHub repository.
2. Open your repository on GitHub → **Actions** tab → select **Build Earning Pool Android APK**.
3. Click **Run workflow**.
4. Enter **`server_url`** = your live VPS HTTPS URL (example: `https://earningpool.yourdomain.com`).
   - **Why `server_url` (Recommended)?**
     - Zero CORS issues.
     - Firebase Auth, Google Sign-In, P2P, Deposit/Withdraw, Camera & Microphone all work identically to the web.
     - Whenever you run `git pull && npm run build && pm2 restart` on your VPS, **the Android app updates automatically** without making users download a new APK.
5. Wait ~3–4 minutes for the green checkmark.
6. Open the finished run → download **`EarningPool-Android-APK`** → unzip it to get **`app-debug.apk`**.
7. Rename to `EarningPool.apk`, upload to your VPS/website (e.g. `public/download/EarningPool.apk`), and install on any Android phone!

---

## Option 2: Build Locally with Android Studio (Requires Node.js 24+)

```bash
# 1. Install packages
npm install

# 2. Build User-App-Only web bundle (Admin Panel disabled) & sync Android project
CAPACITOR_SERVER_URL="https://yourdomain.com" npm run build:android

# 3. Open in Android Studio to generate a signed release APK or AAB
npx cap open android
```

---

## Bundled Mode (Offline Web Assets + Remote VPS API)

If you prefer bundling the frontend JS inside the APK instead of loading `server_url`:
- Build with `VITE_API_BASE_URL="https://yourdomain.com"` and `VITE_APP_MODE=user`.
- `src/lib/appRuntime.ts` automatically prefixes all `/api/*` requests to your VPS.
- `server.ts` already allows CORS requests from Capacitor origins (`https://localhost`, `capacitor://localhost`, `ionic://localhost`) and any domain added to `ALLOWED_APP_ORIGINS`.

---

## User App vs Web Admin Separation

- Setting `VITE_APP_MODE=user` (or running inside the native Capacitor shell) enforces **User App Only** mode:
  - `#/admin` redirects to `#/play`.
  - The Admin/Maintenance button inside Profile is hidden.
  - Web browsers continue to serve both User App and Admin Panel normally.
