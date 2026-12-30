"""Automated Pytest suite for MediRecall data pipeline."""

from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from build_sqlite import build_sqlite_db
from clean_records import (
    clean_text,
    normalize_batch_number,
    normalize_date,
    split_manufacturer_and_address,
    strip_batch_punctuation,
)
from extract_pdf import (
    clean_wrapped_batch,
    is_explanatory_prose_page,
    is_header_row,
    map_header_columns,
)
from models import AlertCategory, AlertRecord, ReviewStatus
from validate_records import validate_and_deduplicate


def test_batch_normalization_preserves_leading_zeros_and_punctuation():
    assert normalize_batch_number("  0045-A/25 ") == "0045-A/25"
    assert strip_batch_punctuation("0045-A/25") == "0045A25"
    assert normalize_batch_number("  N/A ") is None


def test_date_parsing_formats():
    assert normalize_date("11/2026") == "2026-11"
    assert normalize_date("Jul-2027") == "2027-07"
    assert normalize_date("Feb-26") == "2026-02"
    assert normalize_date("15-08-2025") == "2025-08-15"
    assert normalize_date("2025-Jun-20") == "2025-06-20"
    assert normalize_date("Not printed") is None


def test_manufacturer_address_splitting():
    name, addr = split_manufacturer_and_address(
        "M/s. Gidsha Pharmaceuticals, Plot No. 611, Mega GIDC, Dahod - 389151, Gujarat."
    )
    assert name == "M/s. Gidsha Pharmaceuticals"
    assert "Dahod" in (addr or "")


def test_header_detection_rejects_body_rows():
    header = ["S.No", "Product/Drug Name", "Batch No.", "Manufacturing Date", "Expiry Date", "Manufactured By", "NSQ Result", "Reported by CDSCO Laboratory"]
    assert is_header_row(header) is True
    mapped = map_header_columns(header)
    assert mapped["medicine_name"] == 1
    assert mapped["batch_number"] == 2
    assert mapped["manufacturer"] == 5

    body_row = ["5.", "Ondansetron Injection IP", "ONA12515", "01/2025", "12/2026", "M/s. Nandani Medical Labs Pvt. Ltd., Plot No. 221/5, Indore", "Particulate matter", "CDL, Kolkata"]
    assert is_header_row(body_row) is False


def test_validation_never_auto_approves_and_deduplicates():
    raw = [
        {
            "record_id": "r1",
            "source_id": "s1",
            "medicine_name": "Paracetamol Tablets IP 650 mg",
            "normalized_medicine_name": "PARACETAMOL TABLETS IP 650 MG",
            "manufacturer_name": "Test Pharma",
            "normalized_manufacturer_name": "TEST PHARMA",
            "batch_number": "0012B",
            "normalized_batch_number": "0012B",
            "alert_category": AlertCategory.CENTRAL_NSQ.value,
            "source_document_title": "Test PDF",
            "source_pdf_url": "https://cdsco.gov.in/test.pdf",
            "source_page_number": 1,
            "review_status": ReviewStatus.APPROVED.value,  # without reviewed_by!
        },
        {
            "record_id": "r2",
            "source_id": "s1",
            "medicine_name": "Paracetamol Tablets IP 650 mg",
            "normalized_medicine_name": "PARACETAMOL TABLETS IP 650 MG",
            "manufacturer_name": "Test Pharma",
            "normalized_manufacturer_name": "TEST PHARMA",
            "batch_number": "0012B",
            "normalized_batch_number": "0012B",
            "alert_category": AlertCategory.CENTRAL_NSQ.value,
            "source_document_title": "Test PDF",
            "source_pdf_url": "https://cdsco.gov.in/test.pdf",
            "source_page_number": 1,
        },
    ]
    valid, errors, stats = validate_and_deduplicate(raw)
    assert len(errors) == 0
    assert len(valid) == 1
    assert stats["duplicate_count"] == 1
    assert valid[0].review_status == ReviewStatus.PENDING_REVIEW


def test_sqlite_generation_includes_only_approved_records(tmp_path: Path):
    ledger_path = tmp_path / "ledger.json"
    manifest_path = tmp_path / "manifest.json"
    db_path = tmp_path / "test.db"

    ledger_path.write_text(
        json.dumps({
            "records": [
                {
                    "record_id": "app1",
                    "source_id": "s1",
                    "medicine_name": "Telma 40",
                    "normalized_medicine_name": "TELMA 40",
                    "batch_number": "05240226",
                    "normalized_batch_number": "05240226",
                    "alert_category": "SPURIOUS",
                    "source_document_title": "Spurious May 2025",
                    "source_pdf_url": "https://cdsco.gov.in/a.pdf",
                    "source_page_number": 1,
                    "review_status": "APPROVED",
                    "reviewed_by": "Reviewer",
                },
                {
                    "record_id": "pend1",
                    "source_id": "s1",
                    "medicine_name": "Pending Drug",
                    "batch_number": "P999",
                    "alert_category": "CENTRAL_NSQ",
                    "source_document_title": "NSQ May 2025",
                    "source_pdf_url": "https://cdsco.gov.in/a.pdf",
                    "source_page_number": 1,
                    "review_status": "PENDING_REVIEW",
                },
            ]
        }),
        encoding="utf-8",
    )
    manifest_path.write_text(
        json.dumps({
            "documents": [
                {
                    "source_id": "s1",
                    "title": "Spurious May 2025",
                    "url": "https://cdsco.gov.in/a.pdf",
                    "local_path": "a.pdf",
                    "filename": "a.pdf",
                    "alert_category": "SPURIOUS",
                    "sha256": "abc123",
                    "split": "ledger",
                }
            ]
        }),
        encoding="utf-8",
    )

    res = build_sqlite_db(ledger_path, manifest_path, db_path, "2025.05.1")
    assert res["approved_records"] == 1

    conn = sqlite3.connect(str(db_path))
    rows = conn.execute("SELECT record_id, batch_number FROM medicine_alerts").fetchall()
    conn.close()
    assert rows == [("app1", "05240226")]


def test_prose_page_and_wrapped_batch_cleaning():
    assert is_explanatory_prose_page("Spurious drugs: Under Section 17B of Drugs & Cosmetics Act...") is True
    assert is_explanatory_prose_page("NSQ ALERT FOR MAY-2025\n1. Paracetamol Tablets Batch A123") is False
    assert clean_wrapped_batch("MOXG-\n2404001") == "MOXG-2404001"
    assert clean_wrapped_batch("RUM241100\n2") == "RUM2411002"


def test_validation_rejects_prose_fragment_rows():
    prose_garbage = [
        {
            "record_id": "bad1",
            "source_id": "s1",
            "medicine_name": "Standard Q",
            "batch_number": "uality (NSQ)",
            "alert_category": "SPURIOUS",
            "source_document_title": "Spurious May 2025",
            "source_pdf_url": "https://cdsco.gov.in/a.pdf",
            "source_page_number": 2,
        }
    ]
    valid, errors, stats = validate_and_deduplicate(prose_garbage)
    assert len(valid) == 0
    assert stats["rejected_error_count"] == 1
    assert any("prose" in err["msg"].lower() for e in errors for err in e["errors"])
