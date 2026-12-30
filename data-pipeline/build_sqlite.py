"""Build the offline SQLite database bundled with MediRecall mobile app."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

from clean_records import normalize_date, strip_batch_punctuation
from models import AlertRecord, ReviewStatus, SourceDocument

SQLITE_SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS source_documents (
  source_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  publication_date TEXT,
  alert_category TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  page_count INTEGER
);

CREATE TABLE IF NOT EXISTS medicine_alerts (
  record_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  medicine_name TEXT,
  normalized_medicine_name TEXT,
  generic_name TEXT,
  brand_name TEXT,
  strength TEXT,
  dosage_form TEXT,
  manufacturer_name TEXT,
  normalized_manufacturer_name TEXT,
  manufacturer_address TEXT,
  batch_number TEXT,
  normalized_batch_number TEXT,
  alnum_batch_number TEXT,
  manufacturing_date TEXT,
  normalized_mfg_date TEXT,
  expiry_date TEXT,
  normalized_exp_date TEXT,
  alert_category TEXT NOT NULL,
  failure_reason TEXT,
  testing_lab TEXT,
  alert_publication_date TEXT,
  source_document_title TEXT NOT NULL,
  source_pdf_url TEXT NOT NULL,
  source_page_number INTEGER NOT NULL,
  review_status TEXT NOT NULL,
  record_version INTEGER NOT NULL DEFAULT 1,
  superseded_by TEXT,
  FOREIGN KEY (source_id) REFERENCES source_documents(source_id)
);

CREATE INDEX IF NOT EXISTS idx_alerts_batch_number ON medicine_alerts(batch_number);
CREATE INDEX IF NOT EXISTS idx_alerts_norm_batch ON medicine_alerts(normalized_batch_number);
CREATE INDEX IF NOT EXISTS idx_alerts_alnum_batch ON medicine_alerts(alnum_batch_number);
CREATE INDEX IF NOT EXISTS idx_alerts_med_name ON medicine_alerts(normalized_medicine_name);
CREATE INDEX IF NOT EXISTS idx_alerts_mfr_name ON medicine_alerts(normalized_manufacturer_name);
CREATE INDEX IF NOT EXISTS idx_alerts_category ON medicine_alerts(alert_category);
CREATE INDEX IF NOT EXISTS idx_alerts_pub_date ON medicine_alerts(alert_publication_date);

CREATE TABLE IF NOT EXISTS dataset_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scan_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_uuid TEXT NOT NULL UNIQUE,
  scanned_at TEXT NOT NULL,
  medicine_name TEXT,
  batch_number TEXT,
  manufacturer_name TEXT,
  expiry_date TEXT,
  verification_outcome TEXT NOT NULL,
  matched_record_id TEXT,
  dataset_version TEXT NOT NULL,
  ocr_time_ms REAL NOT NULL DEFAULT 0,
  match_time_ms REAL NOT NULL DEFAULT 0,
  total_time_ms REAL NOT NULL DEFAULT 0,
  raw_ocr_text TEXT,
  manual_corrected INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quarantine_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_uuid TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  medicine_name TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  manufacturer_name TEXT,
  quantity TEXT,
  reason TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'HELD_FOR_REVIEW',
  notes TEXT,
  linked_alert_record_id TEXT
);
"""


def build_sqlite_db(
    reviewed_ledger_path: Path,
    manifest_path: Path,
    output_db_path: Path,
    dataset_version: str,
    copy_to_mobile_asset: Path | None = None,
) -> dict:
    ledger = json.loads(reviewed_ledger_path.read_text(encoding="utf-8"))
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    all_records = [AlertRecord(**r) for r in ledger.get("records", [])]
    # Public mobile ledger includes ONLY human-approved non-superseded records
    approved_records = [
        r for r in all_records
        if r.review_status == ReviewStatus.APPROVED and not r.superseded_by
    ]

    docs_by_id: Dict[str, SourceDocument] = {}
    for d in manifest.get("documents", []):
        doc = SourceDocument(**d)
        if doc.split == "ledger":
            docs_by_id[doc.source_id] = doc

    output_db_path.parent.mkdir(parents=True, exist_ok=True)
    if output_db_path.exists():
        output_db_path.unlink()

    conn = sqlite3.connect(str(output_db_path))
    try:
        conn.executescript(SQLITE_SCHEMA)

        # Insert source documents referenced by approved records
        referenced_source_ids = {r.source_id for r in approved_records}
        for sid in sorted(referenced_source_ids):
            doc = docs_by_id.get(sid)
            if doc:
                conn.execute(
                    """
                    INSERT OR REPLACE INTO source_documents
                    (source_id, title, url, publication_date, alert_category, sha256, page_count)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        doc.source_id,
                        doc.title,
                        doc.url,
                        doc.publication_date,
                        doc.alert_category.value,
                        doc.sha256,
                        doc.page_count,
                    ),
                )
            else:
                sample = next(r for r in approved_records if r.source_id == sid)
                conn.execute(
                    """
                    INSERT OR REPLACE INTO source_documents
                    (source_id, title, url, publication_date, alert_category, sha256, page_count)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sid,
                        sample.source_document_title,
                        sample.source_pdf_url,
                        sample.alert_publication_date,
                        sample.alert_category.value,
                        "",
                        None,
                    ),
                )

        # Insert approved medicine alerts
        for rec in approved_records:
            alnum_batch = strip_batch_punctuation(rec.batch_number)
            conn.execute(
                """
                INSERT OR REPLACE INTO medicine_alerts (
                  record_id, source_id, medicine_name, normalized_medicine_name,
                  generic_name, brand_name, strength, dosage_form,
                  manufacturer_name, normalized_manufacturer_name, manufacturer_address,
                  batch_number, normalized_batch_number, alnum_batch_number,
                  manufacturing_date, normalized_mfg_date, expiry_date, normalized_exp_date,
                  alert_category, failure_reason, testing_lab, alert_publication_date,
                  source_document_title, source_pdf_url, source_page_number,
                  review_status, record_version, superseded_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec.record_id,
                    rec.source_id,
                    rec.medicine_name,
                    rec.normalized_medicine_name,
                    rec.generic_name,
                    rec.brand_name,
                    rec.strength,
                    rec.dosage_form,
                    rec.manufacturer_name,
                    rec.normalized_manufacturer_name,
                    rec.manufacturer_address,
                    rec.batch_number,
                    rec.normalized_batch_number,
                    alnum_batch,
                    rec.manufacturing_date,
                    rec.normalized_mfg_date,
                    rec.expiry_date,
                    rec.normalized_exp_date,
                    rec.alert_category.value,
                    rec.failure_reason,
                    rec.testing_lab,
                    rec.alert_publication_date,
                    rec.source_document_title,
                    rec.source_pdf_url,
                    rec.source_page_number,
                    rec.review_status.value,
                    rec.record_version,
                    rec.superseded_by,
                ),
            )

        dates = sorted({
            normalize_date(r.alert_publication_date) or r.alert_publication_date
            for r in approved_records
            if r.alert_publication_date
        })
        coverage = f"{dates[0]} to {dates[-1]}" if dates else "CDSCO Alert Ledger"
        now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

        metadata_items = {
            "dataset_version": dataset_version,
            "schema_version": "1",
            "record_count": str(len(approved_records)),
            "source_count": str(len(referenced_source_ids)),
            "source_coverage": coverage,
            "database_generated_at": now_iso,
            "created_at": now_iso,
            "last_synced_at": now_iso,
        }
        for k, v in metadata_items.items():
            conn.execute(
                "INSERT OR REPLACE INTO dataset_metadata (key, value) VALUES (?, ?)",
                (k, v),
            )

        default_prefs = {
            "language": "en",
            "theme": "light",
            "save_scan_history": "true",
            "auto_sync": "true",
            "onboarding_completed": "false",
        }
        for k, v in default_prefs.items():
            conn.execute(
                "INSERT OR IGNORE INTO user_preferences (key, value) VALUES (?, ?)",
                (k, v),
            )

        conn.commit()
    finally:
        conn.close()

    # Compute SHA-256 of built SQLite file
    db_sha = hashlib.sha256(output_db_path.read_bytes()).hexdigest()

    if copy_to_mobile_asset:
        copy_to_mobile_asset.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(output_db_path, copy_to_mobile_asset)

    return {
        "output_db": str(output_db_path),
        "dataset_version": dataset_version,
        "approved_records": len(approved_records),
        "source_documents": len(referenced_source_ids),
        "sha256": db_sha,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build MediRecall offline SQLite database.")
    parser.add_argument("--ledger", type=Path, default=Path("../datasets/review/reviewed_ledger.json"))
    parser.add_argument("--manifest", type=Path, default=Path("../datasets/raw_pdfs/source_manifest.json"))
    parser.add_argument("--output", type=Path, default=Path("../datasets/processed/medirecall_seed.db"))
    parser.add_argument(
        "--mobile-asset",
        type=Path,
        default=Path("../mobile-app/assets/db/medirecall_seed.db"),
    )
    parser.add_argument("--version", type=str, default="2025.05.1")
    args = parser.parse_args()

    summary = build_sqlite_db(
        reviewed_ledger_path=args.ledger,
        manifest_path=args.manifest,
        output_db_path=args.output,
        dataset_version=args.version,
        copy_to_mobile_asset=args.mobile_asset,
    )
    print("SQLite DB built:", json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
