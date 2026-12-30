# MediRecall Database Schema

## 1. Local Offline SQLite (`medirecall.db` / `medirecall_seed.db`)

Managed via `expo-sqlite` (`mobile-app/database/db.ts`) and built via `data-pipeline/build_sqlite.py`.

### Tables

1. **`source_documents`** — `source_id (PK)`, `title`, `url`, `publication_date`, `alert_category`, `sha256`, `page_count`
2. **`medicine_alerts`** — `record_id (PK)`, `source_id (FK)`, `medicine_name`, `normalized_medicine_name`, `generic_name`, `brand_name`, `strength`, `dosage_form`, `manufacturer_name`, `normalized_manufacturer_name`, `manufacturer_address`, `batch_number`, `normalized_batch_number`, `alnum_batch_number`, `manufacturing_date`, `normalized_mfg_date`, `expiry_date`, `normalized_exp_date`, `alert_category`, `failure_reason`, `testing_lab`, `alert_publication_date`, `source_document_title`, `source_pdf_url`, `source_page_number`, `review_status`, `record_version`, `superseded_by`
   - Indexes: `idx_alerts_batch_number`, `idx_alerts_norm_batch`, `idx_alerts_alnum_batch`, `idx_alerts_med_name`, `idx_alerts_mfr_name`, `idx_alerts_category`, `idx_alerts_pub_date`
3. **`dataset_metadata`** — `key (PK)`, `value` (`dataset_version`, `schema_version`, `record_count`, `source_count`, `source_coverage`, `created_at`, `last_synced_at`)
4. **`scan_history`** — `id (PK)`, `scan_uuid (UNIQUE)`, `scanned_at`, `medicine_name`, `batch_number`, `manufacturer_name`, `expiry_date`, `verification_outcome`, `matched_record_id`, `dataset_version`, `ocr_time_ms`, `match_time_ms`, `total_time_ms`, `raw_ocr_text`, `manual_corrected`
5. **`user_preferences`** — `key (PK)`, `value` (`language`, `theme`, `save_scan_history`, `auto_sync`, `tts_enabled`, `onboarding_completed`)
6. **`quarantine_logs`** — `id (PK)`, `log_uuid (UNIQUE)`, `created_at`, `medicine_name`, `batch_number`, `manufacturer_name`, `quantity`, `reason`, `review_status`, `notes`, `linked_alert_record_id`

## 2. MongoDB Atlas Collections (`backend/src/models/`)

- `MedicineAlert` — Full original + normalized fields, `originalRawRecord`, `reviewStatus`, `isPublished`, `publishedVersion`, `recordVersion`, `supersededBy`
- `SourceDocument` — Official CDSCO PDF metadata, URL, SHA-256, page count
- `DatasetVersion` — Signed dataset manifest (`datasetVersion`, `sha256`, `signature`, `signingKeyId`, `bundleFilePath`)
- `AdminUser` — Salted bcrypt password hashes, `role` (`ADMIN` / `REVIEWER`)
- `ReviewRecord` — Per-record reviewer decisions and field diffs
- `AuditLog` — Immutable actor/action/target/IP log
