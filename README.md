# MediRecall — Offline Batch Check for Substandard Medicines

**Tagline:** Scan. Verify. Act.  
**Team:** Team Helios (Samarth Ghugare, Om Bhosle, Swapnil Pasalkar, Abujar Shaikh)  
**Hackathon:** INCURSION 2027 — Problem Statement FH-2

MediRecall is an offline-first Android mobile application, Python CDSCO PDF data pipeline, Express/MongoDB backend, and React administrator dashboard that enables pharmacists, ASHA workers, and healthcare professionals to scan medicine packaging and verify batches against official CDSCO NSQ and spurious drug alert ledgers without internet connectivity.

---

## System Architecture

```mermaid
flowchart LR
    PDF[Official CDSCO PDFs] --> PY[Python Pipeline<br/>pdfplumber + Pydantic]
    PY --> REV[Human Review]
    REV --> DB[(MongoDB Atlas)]
    REV --> SEED[(Bundled SQLite DB)]
    DB --> API[Express REST API<br/>Ed25519 Signed Datasets]
    API -. Optional Sync .-> APP_DB[(Mobile SQLite DB)]
    SEED --> APP_DB
    CAM[Expo Camera / Gallery] --> CV[OpenCV Android Prep]
    CV --> OCR[Bundled ML Kit OCR v2]
    OCR --> ENG[Multi-Level Verification Engine]
    APP_DB --> ENG
    ENG --> RES[MATCH / NEAR MATCH / NOT LISTED]
```

## Monorepo Structure

- `mobile-app/` — React Native + Expo SDK 58 + TypeScript app, custom local Kotlin Expo Modules (`medirecall-ocr` with bundled ML Kit v2, `medirecall-image-prep` with OpenCV 4.10.0), SQLite storage, Multi-Level Verification Engine, i18n (English, Hindi, Marathi).
- `backend/` — Node.js + Express + TypeScript + Mongoose REST API with JWT admin auth, Zod validation, Helmet, CORS, rate limiting, Swagger (`/api/docs`), and Ed25519 dataset manifest signing.
- `admin-dashboard/` — React + Vite + Tailwind CSS + Recharts web portal for importing, reviewing, approving, superseding, and publishing signed datasets.
- `data-pipeline/` — Python pipeline for official CDSCO alert PDF discovery/download, multi-layout extraction, cleaning, validation, human review, SQLite generation, MongoDB import, synthetic pack generation, and evaluation.
- `datasets/` — Raw official PDFs, processed JSON/CSV, reviewed ledger, held-out June 2025 PDFs, synthetic test images, and ground truth.
- `testing/` — Generated quantitative evaluation metrics, CSVs, and charts.
- `docs/` — Architecture, API, schema, OCR, verification, testing, evaluation, deployment, privacy, safety, and release checklists.

---

## Windows Development Setup

### Prerequisites
- Node.js v22+ & npm
- Python 3.12+
- OpenJDK 17 LTS (`JAVA_HOME` pointing to JDK 17)
- Android Studio / Android SDK (platforms 34–37, build-tools, NDK, CMake)

### Quick Setup (PowerShell)
```powershell
.\scripts\setup_windows.ps1
```

### 1. Python Data Pipeline
```powershell
cd data-pipeline
.\.venv\Scripts\python.exe download_alerts.py --limit 12 --held-out-month "June 2025"
.\.venv\Scripts\python.exe extract_pdf.py --split ledger
.\.venv\Scripts\python.exe validate_records.py
.\.venv\Scripts\python.exe review_records.py --reviewer "Reviewer Name" --mode interactive
.\.venv\Scripts\python.exe build_sqlite.py --version "2025.05.1"
.\.venv\Scripts\python.exe generate_synthetic_images.py --count 240 --seed 2027
.\.venv\Scripts\python.exe -m pytest -v
```

### 2. Backend REST API
```powershell
cd backend
copy .env.example .env
npm run keys:generate
npm run seed:admin
npm run dev
# Tests:
npm run typecheck
npm test
```

### 3. Admin Web Dashboard
```powershell
cd admin-dashboard
npm run dev
# Production build:
npm run build
```

### 4. Mobile App (Expo Development Build & APK/AAB)
> Do **not** use Expo Go; MediRecall uses bundled native ML Kit OCR and OpenCV Android modules.

```powershell
cd mobile-app
$env:JAVA_HOME = "C:\Users\Swapnil\.jdks\ms-17.0.18"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"

npx expo prebuild --platform android
npx expo run:android
npx expo start --dev-client

# Standalone Preview APK & Play Store AAB via EAS:
eas build --platform android --profile preview
eas build --platform android --profile production

# Typecheck & Unit Tests:
npm run typecheck
npm test
```

---

## Safety & Attribution

> "MediRecall helps identify medicine batches listed in available official alert records. It does not independently test medicines, guarantee authenticity or safety, replace laboratory testing, issue regulatory recall orders or replace professional judgment."

Official alert source: Central Drugs Standard Control Organisation ([cdsco.gov.in](https://cdsco.gov.in/)). MediRecall is an independent project by Team Helios and is not affiliated with CDSCO.
