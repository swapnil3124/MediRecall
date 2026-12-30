# MediRecall Data Pipeline Documentation

## Pipeline Stages (`data-pipeline/`)

1. **`download_alerts.py`** — Scrapes `https://cdsco.gov.in/opencms/opencms/en/Alerts/`, unwraps `download_file_division.jsp?num_id=...` iframe PDF links, computes SHA-256 checksums, avoids duplicate downloads, respects 0.8s–1.0s request pacing, separates held-out month (`June 2025`) into `datasets/held_out/`, and writes `datasets/raw_pdfs/source_manifest.json`. Supports `--local-import-dir` for offline/manual PDF supply.
2. **`extract_pdf.py`** — Extracts multi-page tables using `pdfplumber`, handles hyphenated/multiline headers, skips repeated headers and body-row false headers, splits multi-batch cells, extracts strength/dosage form/manufacturer address, and writes structured JSON & CSV with `review_status = PENDING_REVIEW`.
3. **`clean_records.py`** — Normalizes whitespace and diverse date formats (`MM/YYYY`, `MMM-YYYY`, `DD-MM-YYYY`, `YYYY-MMM-DD`) while preserving leading zeros and meaningful punctuation in batch numbers.
4. **`validate_records.py`** — Validates every record with Pydantic (`models.py`), deduplicates within source documents, enforces that automatically extracted records are never auto-approved, and outputs `extraction_errors.json` and `pending_review.json`.
5. **`review_records.py`** — Interactive or sign-off human review workflow writing `datasets/review/reviewed_ledger.json` and `reviewed_ledger.csv`.
6. **`build_sqlite.py`** — Builds `medirecall_seed.db` containing only `APPROVED`, non-superseded records plus indexes and copies it to `mobile-app/assets/db/medirecall_seed.db`.
7. **`import_mongodb.py`** — Upserts source documents and ledger records into MongoDB Atlas/local.
8. **`publish_dataset.py`** — Generates Ed25519 keypairs or signs canonical dataset manifests alongside SHA-256 JSON bundles.
9. **`generate_synthetic_images.py`** — Generates leak-free `dev`/`val`/`test` synthetic pack images (blister strip, bottle, carton; dot-matrix fonts; glare, blur, noise, rotation, perspective) plus 5 demonstration packs stamped `SYNTHETIC TEST IMAGE — NOT FOR DISPENSING`.
