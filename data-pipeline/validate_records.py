"""Validation, suspicious-row detection, deduplication, and quality reporting."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path
from typing import Dict, List, Tuple

from pydantic import ValidationError

from clean_records import normalize_date, strip_batch_punctuation
from models import AlertRecord, ReviewStatus

_PROSE_SUSPICIOUS_RX = re.compile(
    r"(?i)(?:shall\s*be\s*deemed|section\s*16|section\s*17|standard\s*quality|drugs\s*&\s*cosmetics|already\s*listed\s*in|licensing\s*authorit|data\s*received\s*from|uality\s*\(nsq\)|nsq\s*data\s*re)"
)


def detect_suspicious_issues(rec: AlertRecord) -> List[str]:
    issues: List[str] = list(rec.extraction_warnings)
    combined_no_gap = re.sub(r"\s+", "", f"{rec.medicine_name or ''}{rec.batch_number or ''}")
    if not rec.batch_number:
        if "MISSING_BATCH_NUMBER" not in issues:
            issues.append("MISSING_BATCH_NUMBER")
    else:
        if len(rec.batch_number.strip()) > 30:
            issues.append("SUSPICIOUS_LONG_BATCH")
        if _PROSE_SUSPICIOUS_RX.search(rec.batch_number) or "(NSQ)" in rec.batch_number:
            issues.append("PROSE_IN_BATCH")

    if not rec.medicine_name:
        if "MISSING_MEDICINE_NAME" not in issues:
            issues.append("MISSING_MEDICINE_NAME")
    else:
        if len(rec.medicine_name.strip()) < 4:
            issues.append("SUSPICIOUS_SHORT_MEDICINE")
        if _PROSE_SUSPICIOUS_RX.search(rec.medicine_name) or _PROSE_SUSPICIOUS_RX.search(combined_no_gap):
            issues.append("PROSE_IN_MEDICINE")

    return list(dict.fromkeys(issues))


def validate_and_deduplicate(records: List[dict]) -> Tuple[List[AlertRecord], List[dict], dict]:
    valid_records: List[AlertRecord] = []
    error_reports: List[dict] = []
    seen_keys: Dict[str, AlertRecord] = {}
    duplicate_count = 0

    for idx, raw in enumerate(records):
        try:
            rec = AlertRecord(**raw)
        except ValidationError as exc:
            error_reports.append({
                "index": idx,
                "source_id": raw.get("source_id"),
                "source_page_number": raw.get("source_page_number"),
                "errors": exc.errors(),
                "raw": raw,
            })
            continue

        # Enforce consistent ISO publication date
        if rec.alert_publication_date:
            iso_pub = normalize_date(rec.alert_publication_date)
            if iso_pub:
                rec.alert_publication_date = iso_pub

        # Never allow extraction output to auto-mark as APPROVED
        if rec.review_status == ReviewStatus.APPROVED and not rec.reviewed_by:
            rec.review_status = ReviewStatus.PENDING_REVIEW

        rec.extraction_warnings = detect_suspicious_issues(rec)

        # Reject/quarantine clear prose-fragment errors from valid ledger queue
        if any(w in rec.extraction_warnings for w in ("PROSE_IN_BATCH", "PROSE_IN_MEDICINE")):
            error_reports.append({
                "index": idx,
                "source_id": rec.source_id,
                "source_page_number": rec.source_page_number,
                "errors": [{"msg": "Rejected explanatory prose fragment"}],
                "raw": raw,
            })
            continue

        # Composite deduplication key preserving legitimate shared batches across products/sources
        dedup_key = "|".join([
            rec.source_id,
            str(strip_batch_punctuation(rec.batch_number) or ""),
            str(rec.normalized_medicine_name or ""),
            str(rec.normalized_manufacturer_name or ""),
        ])
        if rec.batch_number and dedup_key in seen_keys:
            duplicate_count += 1
            continue
        seen_keys[dedup_key] = rec
        valid_records.append(rec)

    unresolved = sum(1 for r in valid_records if not r.batch_number or not r.medicine_name)
    stats = {
        "total_input": len(records),
        "accepted_valid_count": len(valid_records),
        "rejected_error_count": len(error_reports),
        "duplicate_count": duplicate_count,
        "unresolved_incomplete_count": unresolved,
        "missing_batch_count": sum(1 for r in valid_records if not r.batch_number),
        "missing_manufacturer_count": sum(1 for r in valid_records if not r.manufacturer_name),
        "missing_expiry_count": sum(1 for r in valid_records if not r.expiry_date),
        "by_category": dict(Counter(r.alert_category.value for r in valid_records)),
    }
    return valid_records, error_reports, stats


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate extracted CDSCO alert JSON records.")
    parser.add_argument("--input", type=Path, default=Path("../datasets/processed/extracted_records.json"))
    parser.add_argument("--output", type=Path, default=Path("../datasets/review/pending_review.json"))
    parser.add_argument("--errors-output", type=Path, default=Path("../datasets/processed/extraction_errors.json"))
    parser.add_argument("--report-output", type=Path, default=Path("../datasets/processed/database_quality_report.json"))
    args = parser.parse_args()

    payload = json.loads(args.input.read_text(encoding="utf-8"))
    raw_records = payload.get("records", payload if isinstance(payload, list) else [])
    valid, errors, stats = validate_and_deduplicate(raw_records)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps({"stats": stats, "records": [r.model_dump() for r in valid]}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    args.errors_output.parent.mkdir(parents=True, exist_ok=True)
    args.errors_output.write_text(
        json.dumps({"error_count": len(errors), "errors": errors}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    args.report_output.parent.mkdir(parents=True, exist_ok=True)
    args.report_output.write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print("Database quality report:", json.dumps(stats, indent=2))


if __name__ == "__main__":
    main()
