# MediRecall Deployment Guide

## 1. Android Mobile Application (Expo EAS Build)

Profiles in `mobile-app/eas.json`:
- `development`: Development client APK
- `preview`: Standalone internal-distribution APK (for offline/airplane-mode testing)
- `production`: Play Store Android App Bundle (`.aab`)

Commands (run in `mobile-app/`):
```powershell
eas login
eas build --platform android --profile preview
eas build --platform android --profile production
```

For local Android native builds on Windows:
```powershell
$env:JAVA_HOME = "C:\Users\Swapnil\.jdks\ms-17.0.18"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleDebug
```

## 2. Backend REST API (Render + MongoDB Atlas)

- Configuration file: `backend/render.yaml`
- Build command: `npm ci && npm run build`
- Start command: `npm start` (reads `process.env.PORT`)
- Health endpoint: `GET /api/v1/health`

Required environment variables on Render:
- `MONGODB_URI` (MongoDB Atlas connection string)
- `JWT_SECRET` (64+ char random secret)
- `CORS_ORIGINS` (Vercel admin dashboard URL)
- `DATASET_SIGNING_PRIVATE_KEY_HEX` (generated via `npm run keys:generate` — keep strictly secret)
- `DATASET_SIGNING_KEY_ID` (`medirecall-ed25519-v1`)

Provision initial administrator securely:
```powershell
$env:SEED_ADMIN_EMAIL = "admin@yourdomain.org"
$env:SEED_ADMIN_PASSWORD = "StrongUniquePassword!"
npm run seed:admin
```

## 3. Admin Web Dashboard (Vercel)

- Root directory: `admin-dashboard`
- Build command: `npm run build` (`dist/`)
- SPA routing configured in `admin-dashboard/vercel.json`
- Environment variable: `VITE_API_BASE_URL=https://<your-render-api>/api/v1`
