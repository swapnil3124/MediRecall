# MediRecall Evaluation Report (FH-2)

Generated from measured outputs in [evaluation_metrics.json](file:///C:/Projects/MediRecall/testing/evaluation_metrics.json) and [evaluation_results.csv](file:///C:/Projects/MediRecall/testing/evaluation_results.csv).

![Evaluation Charts](../testing/evaluation_charts.png)

## 1. Evaluation 1 — Airplane-Mode Demonstration (Pending Physical Android Device Re-Run)

Five updated demonstration pack images (`v2025.05.2`, labeled `"SYNTHETIC — FOR TESTING ONLY • NOT FOR DISPENSING"`) have been generated in `datasets/synthetic_images/demo_5_packs/`:
- **2 Listed Batches:** `demo_listed_1_T092439.jpg` (blister strip, mild glare) and `demo_listed_2_01BF2354.jpg` (tablet bottle, dot-matrix printing)
- **3 Non-Listed Batches:** `demo_non_listed_1_T022439.jpg` (same medicine, mutated safe batch), `demo_non_listed_2_MT88412SAFE.jpg` (blister strip, Gaussian blur), `demo_non_listed_3_AZ71034SAFE.jpg` (tablet bottle, dot-matrix printing)

> Physical Android APK installation, enabling Airplane Mode, and recording live on-device OCR fields and monotonic latency on the refreshed APK remain pending physical USB device reconnection (`adb devices` currently empty).

## 2. Evaluation 2 — Held-Out Ledger Field Accuracy (June 2025 Official CDSCO PDFs)

Evaluated on 3 held-out June 2025 PDFs never used during rule tuning:
- `CDSCO NSQ ALERT FOR THE MONTH OF June 2025`
- `STATE NSQ ALERT FOR THE MONTH OF June 2025`
- `List of spurious Drugs  for the month of June-2025`

| Metric | Measured Value |
|---|---|
| Raw numbered rows in held-out PDFs | 189 |
| Extracted records (after multi-batch split & prose exclusion) | 198 (capture ratio: 1.0476) |
| `medicine_name` completeness | 98.99% (missing rate: 1.01%) |
| `batch_number` completeness | 96.46% (missing rate: 3.54%) |
| `expiry_date` completeness | 96.46% (missing rate: 3.54%) |
| `manufacturer_name` completeness | 95.96% (missing rate: 4.04%) |
| `failure_reason` completeness | 96.46% |
| `alert_category` completeness | 100.00% |

## 3. Evaluation 3 — Recall at <= 1% False-Alert Rate Target (Test Split, n = 120)

Evaluated using the actual TypeScript `verifyMedicine` engine and spatial `parseStructuredMedicineFields` parser against distortion-matched simulated OCR outputs on the leak-free `test` split (40 listed positives, 80 non-listed negatives including visually similar 1-character mutated batches):

- **Exact Batch OCR Accuracy:** `85.83%`
- **Character Error Rate (CER):** `3.85%`
- **Manual Review Escalation Rate:** `38.33%`

### Confirmed `MATCH` Performance (Threshold: `exactNameConfirm = 0.45`, `exactMfrConfirm = 0.45` — val FAR = `0.00%`)

| Metric | Value |
|---|---|
| True Positives (TP) | 35 |
| False Positives (FP) | 1 |
| True Negatives (TN) | 79 |
| False Negatives (FN) | 5 |
| Precision | 97.22% |
| **Recall** | **87.50%** |
| Specificity | 98.75% |
| **False-Alert Rate (test split)** | **1.25%** (1 / 80 negatives) |
| F1 Score | 0.9211 |

> **Honest FP Root-Cause Analysis (`syn_test_0131`):** On `syn_test_0131` (`expected_batch: AEP5F5007`), the negative generator produced a 1-character visual mutation of listed batch `AXP5F5007` on the identical medicine/manufacturer, and simulated low-resolution OCR character corruption flipped `E` back to `X` (`extracted_batch: AXP5F5007`), creating an exact batch + product collision with the listed alert. Under random character corruption, visually 1-character-distant batches of the same product cannot be disambiguated without physical human verification.

### Combined `MATCH + NEAR_MATCH` Warning Performance

| Metric | Value |
|---|---|
| TP / FP / TN / FN | 38 / 38 / 42 / 2 |
| Recall | 95.00% |
| False-Alert Rate | 47.50% (cautious Level 2 escalation on visually similar hard negatives) |
| Precision / F1 | 50.00% / 0.6552 |

## 4. Evaluation 4 — Verification Speed (10 Real CDSCO Batches)

Measured TypeScript verification engine match latency across 10 real CDSCO batches (`medirecall_seed.db` v`2025.05.2`):
- **Median Engine Match Time:** `0.1365 ms` (range: `0.115 ms` – `0.372 ms`)
- **Manual PDF Lookup Comparison:** Manual participant timing against the multi-page PDFs requires a live human participant session; see [HACKATHON_DEMO.md](file:///C:/Projects/MediRecall/docs/HACKATHON_DEMO.md).

## 5. Known Limitations

- Desktop Evaluation 3 used distortion-matched simulated OCR inputs; end-to-end physical Android ML Kit OCR accuracy must be measured directly on-device when a phone is connected.
- Under extreme glare or 1-character batch corruption between two identical-product batches (`syn_test_0131`), OCR errors cannot be disambiguated automatically without human inspection of the label.
