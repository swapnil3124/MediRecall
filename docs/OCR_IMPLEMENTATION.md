# Offline OCR & OpenCV Image Preprocessing

## 1. Native Android Modules

MediRecall uses two custom local Expo Modules compiled directly into the Android binary:

1. **`modules/medirecall-image-prep`** (`org.opencv:opencv:4.10.0`)
   - Initializes OpenCV locally via `OpenCVLoader.initLocal()`.
   - Computes real objective quality metrics:
     - **Blur**: Variance of Laplacian (`Imgproc.Laplacian`)
     - **Glare**: Fraction of saturated pixels (`gray > 245`)
     - **Brightness & Contrast**: `Core.meanStdDev`
     - **Resolution**: Minimum image dimension check
   - Generates targeted preprocessed variants in `cacheDir` while retaining the original image:
     - `claheUri`: Bilateral denoise + CLAHE (`clipLimit=2.5`) + unsharp mask
     - `dotMatrixUri`: Cubic upscaling + CLAHE + morphological closing (`MORPH_CLOSE`) to reconnect perforated ink-jet dot-matrix characters
     - `adaptiveThresholdUri`: Gaussian blur + CLAHE + `ADAPTIVE_THRESH_GAUSSIAN_C` for uneven foil lighting
   - Cleans up temporary preprocessed files automatically after verification (`cleanupPreprocessedFiles`).

2. **`modules/medirecall-ocr`** (`com.google.mlkit:text-recognition:16.0.1` & `com.google.mlkit:text-recognition-devanagari:16.0.1`)
   - Bundled on-device ML Kit models inside the APK (zero initial Play Services download required).
   - Returns raw text, blocks, lines, elements, bounding boxes, and confidence **only when exposed by the native API** (otherwise `null` — never fabricated).
   - Measures actual monotonic processing duration with `SystemClock.elapsedRealtimeNanos()`.

## 2. Structured Field Extraction (`mobile-app/ocr/fieldParser.ts`)

- Recognizes `B.NO`, `BATCH NO`, `LOT NO`, `MFG`, `MFD`, `EXP`, `EXPIRY`, `USE BEFORE`, `MFG BY`.
- Supports multi-line labels (`BATCH NO.` followed by batch token on the next line).
- Explicitly rejects MRP/currency values, dates, and license numbers (`Mfg. Lic. No.`) from being misclassified as batch numbers.
- Multi-variant consensus (`selectConsensusExtraction`) compares structural completeness and cross-variant batch agreement without ever peeking at alert database matches.
