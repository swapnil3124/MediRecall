# MediRecall — Prototype Optimization & Upgrade Report

## 1. Original Problems Identified

1. **OCR Field Assignment Bugs:** Plain-text fallback could assign stray words or fragments (e.g., `"aptive"`, slogans, UI text) to `medicine_name` instead of abstaining when evidence was weak.
2. **Malformed CDSCO SQLite Records (`v2025.05.1`):** 32 suspicious rows out of 406 existed—most notably ~24 paragraph-sliced garbage rows (`Standard Q` / `uality (NSQ)`, `NSQ data re` / `ceived from S`) caused by borderless prose pages falling back to `vertical_strategy="text"`, plus wrapped spaces inside batch codes (`MOXG- 2404001`, `RUM241100 2`) and non-ISO publication dates (`2025-Jul-18`).
3. **Production Endpoint & Manifest Leaks:** `app.config.ts` and `sync/datasetSync.ts` defaulted release builds to `http://10.0.2.2:4000/api/v1` (emulator-only URL), `android:allowBackup="true"` exposed local history/quarantine tables to cloud backup, and `SYSTEM_ALERT_WINDOW` was present.
4. **Cropping & Viewfinder Alignment:** Camera alignment box was fixed/disconnected from rotation-aware coordinates and lacked draggable interactive crop handles; deprecated RN `SafeAreaView` and missing `KeyboardAvoidingView` caused layout/keyboard issues on narrow Android screens.
5. **DB-Suggestion Confirmation Risk:** Verification engine needed explicit safeguards ensuring database-derived suggestions never self-confirm alert records and clean bundled-seed auto-upgrade logic preserving user logs.

## 2. Key Improvements Implemented

### Data Pipeline & SQLite Ledger (`data-pipeline/`, `mobile-app/database/db.ts`)
- Excluded explanatory prose pages and prose fragments in `extract_pdf.py` & `validate_records.py`; repaired line-wrapped batch/medicine joins; enforced ISO `YYYY-MM-DD` publication dates; separated `database_generated_at` from alert publication dates; logged quality reports (`database_quality_report.json`).
- Rebuilt clean **516-record** `medirecall_seed.db` (`v2025.05.2`, coverage `2025-03-29 to 2025-07-18`, 14 source PDFs, 0 prose-sliced rows, 0 non-ISO dates).
- Added `refreshBundledSeedIfNeeded()` in `db.ts` so upgrading an installed APK updates `medicine_alerts` / `source_documents` / `dataset_metadata` atomically while preserving `scan_history`, `user_preferences`, and `quarantine_logs`.

### Offline OCR, Preprocessing & Cropping (`mobile-app/ocr/`, `medirecall-image-prep`, `scan.tsx`)
- Replaced brittle flat extraction with spatial line reconstruction (`buildSpatialLines`), batch-first validation (rejecting MRP/Lic/PIN/dates/barcodes), scored medicine-name candidate ranking with strict abstention (`null` + `NOT_DETECTED` instead of guessing), manufacturer vs marketer separation, and per-field reliability metadata (`ocr/types.ts`).
- Enhanced native OpenCV (`MediRecallImagePrepModule.kt`) with rotation-then-normalized-crop execution (`normalized: true`), 2048px memory-safe capping after cropping, and illumination flattening for uneven foil glare; tuned `ocrPipeline.ts` to skip unnecessary passes on crisp scans.
- Built [InteractiveCropOverlay.tsx](file:///C:/Projects/MediRecall/mobile-app/components/InteractiveCropOverlay.tsx) with draggable corners synced to post-rotation preview dimensions plus tap-to-focus reticle and `?recrop=1` support.

### Verification Engine & Clinical UI/UX (`verification/engine.ts`, `review.tsx`, `result.tsx`, tabs)
- Exported `findDatabaseCandidates()` for read-only DB-assisted candidate inspection and enforced `dbAssistedFields` isolation in `verifyMedicine()` so DB hints can never count as independent evidence.
- Redesigned [review.tsx](file:///C:/Projects/MediRecall/mobile-app/app/review.tsx) with zoomable image inspection modal, field-level reliability badges, responsive narrow-screen date stacking, live DB candidate drawer, and `KeyboardAvoidingView`; updated [result.tsx](file:///C:/Projects/MediRecall/mobile-app/app/result.tsx) with icon+text outcome banners, full multi-candidate cards, and category labels.
- Migrated all screens to `react-native-safe-area-context`, added gesture-nav safe bottom tab padding (`(tabs)/_layout.tsx`), >=48dp touch targets, `KeyboardAvoidingView` on forms, and complete EN/HI/MR translations (`locales/*.json`).

### Security, Configuration & Cleanup
- Removed `SYSTEM_ALERT_WINDOW`, enforced `android:allowBackup="false"` via [withSecurityManifest.js](file:///C:/Projects/MediRecall/mobile-app/plugins/withSecurityManifest.js), removed `10.0.2.2` production fallback from [app.config.ts](file:///C:/Projects/MediRecall/mobile-app/app.config.ts) & [datasetSync.ts](file:///C:/Projects/MediRecall/mobile-app/sync/datasetSync.ts), and deleted unused template files (`App.tsx`, `index.ts`).

## 3. Automated Checks Executed (Latest Run)

- **Python Pipeline Pytest:** 8/8 passed (`data-pipeline/tests/test_pipeline.py`).
- **Mobile Typecheck (`tsc --noEmit`):** 0 errors.
- **Mobile Jest Unit Tests:** 26/26 passed (`fieldParser.test.ts`, `verification.test.ts`, `sync.test.ts`).
- **Backend Typecheck & Integration Tests:** `tsc --noEmit` clean; 7/7 passed (`backend/tests/api.test.ts`).
- **Admin Dashboard Production Build:** `tsc -b && vite build` clean (`admin-dashboard/dist/`).
- **Evaluations (`runEngineEval.ts`, `evaluate.py`):** Test split n=120 (`MATCH` recall 87.50%, precision 97.22%, FAR 1.25%, CER 3.85%); June 2025 held-out completeness: batch 96.46%, medicine 98.99%, manufacturer 95.96%.

## 4. Remaining Physical-Device & Cloud Steps

- Install `mobile-app/android/app/build/outputs/apk/release/app-release.apk` onto a physical Android device via USB/ADB, turn on **Airplane Mode**, and perform the 5-pack live demonstration + 10-batch manual lookup vs MediRecall timing comparison.
- Configure HTTPS `EXPO_PUBLIC_API_URL` and production secrets before Render/Vercel cloud rollout.
