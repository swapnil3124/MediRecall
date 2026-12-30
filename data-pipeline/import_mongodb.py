"""Import reviewed CDSCO records and source documents into MongoDB Atlas/local."""

from __future__ import annotations

import argparse
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from pymongo import MongoClient

from clean_records import strip_batch_punctuation


def import_to_mongodb(
    ledger_path: Path,
    manifest_path: Path,
    mongo_uri: str,
    db_name: str | None = None,
) -> dict:
    ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    client = MongoClient(mongo_uri)
    db = client[db_name] if db_name else client.get_default_database()

    sources_col = db["sourcedocuments"]
    alerts_col = db["medicinealerts"]

    sources_upserted = 0
    for d in manifest.get("documents", []):
        if d.get("split") != "ledger":
            continue
        sources_col.update_one(
            {"sourceId": d["source_id"]},
            {
                "$set": {
                    "sourceId": d["source_id"],
                    "title": d["title"],
                    "url": d["url"],
                    "publicationDate": d.get("publication_date"),
                    "alertCategory": d.get("alert_category", "OTHER"),
                    "sha256": d["sha256"],
                    "pageCount": d.get("page_count"),
                    "extractionStatus": d.get("extraction_status", "EXTRACTED"),
                    "updatedAt": datetime.now(timezone.utc),
                },
                "$setOnInsert": {"importedAt": datetime.now(timezone.utc)},
            },
            upsert=True,
        )
        sources_upserted += 1

    alerts_upserted = 0
    for r in ledger.get("records", []):
        alnum = strip_batch_punctuation(r.get("batch_number"))
        doc = {
            "recordId": r["record_id"],
            "sourceId": r["source_id"],
            "medicineName": r.get("medicine_name"),
            "normalizedMedicineName": r.get("normalized_medicine_name"),
            "genericName": r.get("generic_name"),
            "brandName": r.get("brand_name"),
            "strength": r.get("strength"),
            "dosageForm": r.get("dosage_form"),
            "manufacturerName": r.get("manufacturer_name"),
            "normalizedManufacturerName": r.get("normalized_manufacturer_name"),
            "manufacturerAddress": r.get("manufacturer_address"),
            "batchNumber": r.get("batch_number"),
            "normalizedBatchNumber": r.get("normalized_batch_number"),
            "alnumBatchNumber": alnum,
            "manufacturingDate": r.get("manufacturing_date"),
            "normalizedMfgDate": r.get("normalized_mfg_date"),
            "expiryDate": r.get("expiry_date"),
            "normalizedExpDate": r.get("normalized_exp_date"),
            "alertCategory": r.get("alert_category", "OTHER"),
            "failureReason": r.get("failure_reason"),
            "testingLab": r.get("testing_lab"),
            "alertPublicationDate": r.get("alert_publication_date"),
            "sourceDocumentTitle": r["source_document_title"],
            "sourcePdfUrl": r["source_pdf_url"],
            "sourcePageNumber": r["source_page_number"],
            "originalRawRecord": r.get("original_raw_record", {}),
            "reviewStatus": r.get("review_status", "PENDING_REVIEW"),
            "isPublished": False,
            "publishedVersion": None,
            "reviewedBy": r.get("reviewed_by"),
            "reviewerNotes": r.get("reviewer_notes"),
            "recordVersion": r.get("record_version", 1),
            "supersededBy": r.get("superseded_by"),
            "updatedAt": datetime.now(timezone.utc),
        }
        alerts_col.update_one(
            {"recordId": r["record_id"]},
            {"$set": doc, "$setOnInsert": {"createdAt": datetime.now(timezone.utc)}},
            upsert=True,
        )
        alerts_upserted += 1

    client.close()
    return {"sources_upserted": sources_upserted, "alerts_upserted": alerts_upserted}


def main() -> None:
    parser = argparse.ArgumentParser(description="Import CDSCO ledger into MongoDB.")
    parser.add_argument("--ledger", type=Path, default=Path("../datasets/review/reviewed_ledger.json"))
    parser.add_argument("--manifest", type=Path, default=Path("../datasets/raw_pdfs/source_manifest.json"))
    parser.add_argument("--mongo-uri", type=str, default=os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017/medirecall"))
    parser.add_argument("--db-name", type=str, default="medirecall")
    args = parser.parse_args()

    res = import_to_mongodb(args.ledger, args.manifest, args.mongo_uri, args.db_name)
    print("MongoDB import complete:", json.dumps(res))


if __name__ == "__main__":
    main()
