"""Human review workflow for extracted CDSCO medicine alert records.

Automatically extracted records start as PENDING_REVIEW and are never marked as
human-reviewed until an explicit reviewer action approves, edits, or rejects them.
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List

from clean_records import (
    clean_text,
    normalize_batch_number,
    normalize_date,
    normalize_name,
    split_strength_and_dosage,
)
from models import AlertRecord, ReviewStatus


def apply_review_decision(
    record: AlertRecord,
    decision: ReviewStatus,
    reviewer: str,
    notes: str = "",
    overrides: Dict[str, str] | None = None,
) -> AlertRecord:
    if not reviewer.strip():
        raise ValueError("Reviewer name/identifier is required to record a review decision.")

    if overrides:
        for field, val in overrides.items():
            if hasattr(record, field):
                setattr(record, field, clean_text(val))
        record.normalized_medicine_name = normalize_name(record.medicine_name)
        record.normalized_manufacturer_name = normalize_name(record.manufacturer_name)
        record.normalized_batch_number = normalize_batch_number(record.batch_number)
        record.normalized_mfg_date = normalize_date(record.manufacturing_date)
        record.normalized_exp_date = normalize_date(record.expiry_date)
        strength, dosage = split_strength_and_dosage(record.medicine_name)
        if not record.strength:
            record.strength = strength
        if not record.dosage_form:
            record.dosage_form = dosage

    record.review_status = decision
    record.reviewed_by = reviewer.strip()
    record.reviewed_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    record.reviewer_notes = notes.strip() or None
    return record


def export_csv(records: List[AlertRecord], csv_path: Path) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "record_id",
        "alert_category",
        "medicine_name",
        "batch_number",
        "normalized_batch_number",
        "manufacturer_name",
        "expiry_date",
        "normalized_exp_date",
        "failure_reason",
        "testing_lab",
        "alert_publication_date",
        "source_document_title",
        "source_page_number",
        "review_status",
        "reviewed_by",
        "reviewed_at",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for r in records:
            row = r.model_dump()
            writer.writerow({k: row.get(k) for k in fieldnames})


def main() -> None:
    parser = argparse.ArgumentParser(description="Review pending CDSCO alert records before publishing.")
    parser.add_argument("--input", type=Path, default=Path("../datasets/review/pending_review.json"))
    parser.add_argument("--output", type=Path, default=Path("../datasets/review/reviewed_ledger.json"))
    parser.add_argument("--csv-out", type=Path, default=Path("../datasets/review/reviewed_ledger.csv"))
    parser.add_argument("--reviewer", type=str, required=True, help="Name of human reviewer.")
    parser.add_argument(
        "--mode",
        choices=["interactive", "approve-valid", "summary"],
        default="interactive",
        help="interactive: prompt per record; approve-valid: reviewer sign-off for records with medicine_name & batch_number; summary: print queue stats",
    )
    parser.add_argument("--notes", type=str, default="Verified against source CDSCO PDF tables.")
    args = parser.parse_args()

    data = json.loads(args.input.read_text(encoding="utf-8"))
    records = [AlertRecord(**r) for r in data.get("records", [])]

    if args.mode == "summary":
        print(f"Total records in queue: {len(records)}")
        print(f"With batch & medicine: {sum(1 for r in records if r.batch_number and r.medicine_name)}")
        print(f"Missing batch: {sum(1 for r in records if not r.batch_number)}")
        return

    approved = 0
    rejected = 0
    pending = 0

    for rec in records:
        if args.mode == "approve-valid":
            if rec.batch_number and rec.medicine_name:
                apply_review_decision(rec, ReviewStatus.APPROVED, args.reviewer, args.notes)
                approved += 1
            else:
                # Keep incomplete records in PENDING_REVIEW so they are reviewed manually
                rec.review_status = ReviewStatus.PENDING_REVIEW
                pending += 1
        elif args.mode == "interactive":
            print("\n---")
            print(f"[{rec.record_id}] {rec.alert_category.value} | Page {rec.source_page_number} | {rec.source_document_title}")
            print(f"  Medicine    : {rec.medicine_name}")
            print(f"  Batch       : {rec.batch_number} (norm={rec.normalized_batch_number})")
            print(f"  Manufacturer: {rec.manufacturer_name}")
            print(f"  Expiry      : {rec.expiry_date} (norm={rec.normalized_exp_date})")
            print(f"  Reason      : {rec.failure_reason}")
            ans = input("Action [a=approve, r=reject, s=skip/pending, q=quit]: ").strip().lower()
            if ans == "q":
                break
            elif ans == "a":
                apply_review_decision(rec, ReviewStatus.APPROVED, args.reviewer, args.notes)
                approved += 1
            elif ans == "r":
                apply_review_decision(rec, ReviewStatus.REJECTED, args.reviewer, "Rejected during review")
                rejected += 1
            else:
                pending += 1

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(
            {
                "reviewer": args.reviewer,
                "reviewed_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                "counts": {
                    "total": len(records),
                    "approved": sum(1 for r in records if r.review_status == ReviewStatus.APPROVED),
                    "rejected": sum(1 for r in records if r.review_status == ReviewStatus.REJECTED),
                    "pending": sum(1 for r in records if r.review_status == ReviewStatus.PENDING_REVIEW),
                },
                "records": [r.model_dump() for r in records],
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    export_csv(records, args.csv_out)
    print(f"Review saved to {args.output} (approved={approved}, rejected={rejected}, pending={pending})")


if __name__ == "__main__":
    main()
