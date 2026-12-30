# MediRecall Hackathon Demo Guide (INCURSION 2027 — FH-2)

## Pre-Demo Checklist

1. Install the standalone Release APK built from `mobile-app/android/app/build/outputs/apk/release/app-release.apk`.
2. Open MediRecall once and verify **516 official CDSCO alert records** appear on the Home dashboard (`v2025.05.2`, coverage `2025-03-29 to 2025-07-18`).
3. Turn **Airplane Mode ON** on the Android test phone (disabling Wi-Fi and mobile data) to prove 100% offline OpenCV preprocessing, Google ML Kit OCR, and SQLite multi-level verification.

## 5-Pack Airplane Mode Demonstration

Test images are in `datasets/synthetic_images/demo_5_packs/`:
1. `demo_listed_1_T092439.jpg` — Blister strip with mild glare -> Expect **MATCH** (Red) or **NEAR MATCH** (Amber) if glare obscures chars, showing official CDSCO alert, page reference, and failure reason.
2. `demo_listed_2_01BF2354.jpg` — Tablet bottle with dot-matrix printing -> Expect **MATCH** (Red).
3. `demo_non_listed_1_T022439.jpg` — Same medicine with mutated safe batch -> Expect **NOT LISTED** (Neutral Slate) or cautious **NEAR MATCH** if OCR confuses a digit (never false **MATCH**).
4. `demo_non_listed_2_MT88412SAFE.jpg` — Blister strip with Gaussian blur -> Expect **NOT LISTED** (or **INCOMPLETE** if severely blurred).
5. `demo_non_listed_3_AZ71034SAFE.jpg` — Tablet bottle with dot-matrix printing -> Expect **NOT LISTED**.

## Interactive Feature Highlights During Pitch

- **Interactive Cropping & Viewfinder Alignment:** Adjust the draggable crop corners on any label or photograph to isolate just the medicine name, batch, and expiry without downscaling pixels.
- **Spatial OCR & Field-Level Reliability:** Notice every extracted field shows its independent detection state (`Reliably Detected`, `Needs Review`, `Not Detected`, `Manually Entered`)—never guessing missing medicine names.
- **Multi-Level Verification & Safety:** Show **MATCH** (Red), **NEAR MATCH** (Amber, with side-by-side field comparison and DB-suggestion isolation), **NOT LISTED** (Neutral Slate with no false "Safe" claim), and **INCOMPLETE** (never mislabeled as safe).

## Manual PDF vs MediRecall Timing Protocol (10 Batches)

1. Time a participant locating 10 given batches across the CDSCO PDFs in `datasets/raw_pdfs/` using a standard PDF viewer.
2. Record each lookup duration in seconds and compute the median manual lookup time.
3. Scan/verify the same 10 batches in MediRecall and record the on-screen `Timings: OCR X ms • Match Y ms • Total Z ms` readout.
