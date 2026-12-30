"""PDF extraction for official CDSCO NSQ, State NSQ, and Spurious alert PDFs."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import pdfplumber

from clean_records import (
    clean_text,
    normalize_batch_number,
    normalize_date,
    normalize_name,
    split_manufacturer_and_address,
    split_strength_and_dosage,
)
from models import AlertRecord, ReviewStatus, SourceDocument

HEADER_SYNONYMS: Dict[str, Tuple[str, ...]] = {
    "serial": ("s.no", "s. no", "sr.no", "sr no", "s no", "sl.no", "sl no", "sno"),
    "medicine_name": (
        "product/drug name",
        "product / drug name",
        "name of drugs/medical",
        "name of drug",
        "name of the drug",
        "name of drugs",
        "product name",
        "drug name",
        "medicine name",
        "name of sample",
        "name of formulation",
    ),
    "batch_number": (
        "batch no",
        "batch number",
        "b.no",
        "b. no",
        "batch/lot",
        "lot no",
    ),
    "mfg_date": (
        "date of manufacture",
        "manufacturing date",
        "mfg date",
        "mfg. date",
        "d/m",
        "mfd date",
        "manufacture date",
    ),
    "exp_date": (
        "date of expiry",
        "expiry date",
        "exp date",
        "exp. date",
        "d/e",
    ),
    "manufacturer": (
        "manufactured by",
        "name of manufacturer",
        "name & address of manufacturer",
        "name and address of manufacturer",
        "mfg. by",
        "purported manufacturer",
        "actual manufacturer",
        "manufacturer",
    ),
    "reason": (
        "nsq result",
        "reason for failure",
        "reason for declaring",
        "declared as nsq",
        "reason",
        "test failed",
    ),
    "testing_lab": (
        "reported by cdsco",
        "reported by state",
        "reported by",
        "tested by",
        "testing lab",
        "name of lab",
        "laboratory",
        "drawn by",
    ),
    "remarks": ("firm's reply", "firm’s reply", "remarks"),
}

_PROSE_MARKERS = (
    "shall be deemed",
    "section 16",
    "drugs & cosmetics act",
    "standards of quality",
    "second schedule",
    "already listed in cdsco",
    "licensing authorities",
    "spurious drugs:",
    "not of standard quality (nsq) drugs:",
)


def normalize_header_cell(cell: Optional[str]) -> str:
    if not cell:
        return ""
    s = re.sub(r"-\s*\n\s*", "", str(cell))
    s = re.sub(r"([a-z])\n([a-z])", r"\1\2", s)
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def map_header_columns(row: List[Optional[str]]) -> Dict[str, int]:
    mapping: Dict[str, int] = {}
    for idx, cell in enumerate(row):
        text = normalize_header_cell(cell)
        if not text or len(text) > 75:
            continue
        for field, keywords in HEADER_SYNONYMS.items():
            if field in mapping:
                continue
            if any(kw in text for kw in keywords):
                mapping[field] = idx
                break
    return mapping


def is_header_row(row: List[Optional[str]]) -> bool:
    if not row:
        return False
    first_cell = clean_text(row[0]) or ""
    if re.match(r"^\d+\.?$", first_cell):
        return False
    if any(len(clean_text(c) or "") > 80 for c in row):
        return False
    mapped = map_header_columns(row)
    return ("medicine_name" in mapped or "batch_number" in mapped) and len(mapped) >= 3


def is_explanatory_prose_page(page_text: str) -> bool:
    low = (page_text or "").lower()
    return any(marker in low for marker in _PROSE_MARKERS)


def clean_wrapped_batch(raw_cell: Optional[str]) -> Optional[str]:
    if not raw_cell:
        return None
    s = str(raw_cell).strip()
    # Rejoin line-wrapped segments inside a single batch cell before space collapsing
    # e.g. "MOXG-\n2404001" -> "MOXG-2404001", "RUM241100\n2" -> "RUM2411002"
    lines = [ln.strip() for ln in s.splitlines() if ln.strip()]
    if len(lines) > 1 and not any(sep in s for sep in (",", ";")):
        # If lines look like a wrapped single batch token (short second line or hyphen wrap), join tightly
        if lines[0].endswith(("-", "/")) or len(lines[-1]) <= 3:
            s = "".join(lines)
        else:
            s = "\n".join(lines)
    # Remove stray space directly after hyphen/slash inside a single batch token
    s = re.sub(r"([-/])\s+([A-Za-z0-9])", r"\1\2", s)
    return clean_text(s)


def clean_wrapped_medicine(raw_cell: Optional[str]) -> Optional[str]:
    if not raw_cell:
        return None
    s = re.sub(r"-\s*\n\s*", "-", str(raw_cell))
    return clean_text(s)


def parse_combined_mfg_exp(text: str) -> Tuple[Optional[str], Optional[str]]:
    mfg_m = re.search(r"(?i)(?:mfg|mfd|d/m)[:.\s-]*([A-Za-z0-9/.-]+)", text)
    exp_m = re.search(r"(?i)(?:exp|expiry|d/e)[:.\s-]*([A-Za-z0-9/.-]+)", text)
    if mfg_m or exp_m:
        return (mfg_m.group(1) if mfg_m else None, exp_m.group(1) if exp_m else None)
    return None, None


def extract_rows_from_pdf(doc: SourceDocument) -> Tuple[List[AlertRecord], int, List[str]]:
    pdf_path = Path(doc.local_path)
    records: List[AlertRecord] = []
    warnings: List[str] = []

    if not pdf_path.exists():
        return [], 0, [f"Missing PDF file: {pdf_path}"]

    active_col_map: Dict[str, int] = {}
    page_count = 0
    iso_pub_date = normalize_date(doc.publication_date) or doc.publication_date

    with pdfplumber.open(str(pdf_path)) as pdf:
        page_count = len(pdf.pages)
        for page_idx, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables() or []
            used_text_fallback = False

            if not tables:
                raw_text = (page.extract_text() or "").strip()
                if not raw_text:
                    warnings.append(
                        f"Page {page_idx}: no text or tables extracted (may require Tesseract OCR)"
                    )
                    continue
                # Never slice legal/explanatory prose pages into fake tables
                if is_explanatory_prose_page(raw_text):
                    warnings.append(f"Page {page_idx}: skipped explanatory/footnote prose page")
                    continue
                candidate_tables = (
                    page.extract_tables(
                        table_settings={"vertical_strategy": "text", "horizontal_strategy": "text"}
                    )
                    or []
                )
                # Accept text-strategy tables ONLY if they contain a real header or numbered rows
                valid_fallback = []
                for tbl in candidate_tables:
                    has_hdr = any(is_header_row(r) for r in tbl if r)
                    numbered_rows = sum(
                        1 for r in tbl if r and re.match(r"^\d{1,4}\.?$", clean_text(r[0]) or "")
                    )
                    if has_hdr or numbered_rows >= 2:
                        valid_fallback.append(tbl)
                tables = valid_fallback
                used_text_fallback = True
                if not tables:
                    continue

            for table in tables:
                for row in table:
                    if not row or all(not clean_text(c) for c in row):
                        continue

                    if is_header_row(row):
                        active_col_map = map_header_columns(row)
                        continue

                    if not active_col_map:
                        continue

                    def cell(key: str, raw: bool = False) -> Optional[str]:
                        col_i = active_col_map.get(key)
                        if col_i is None or col_i >= len(row):
                            return None
                        val = row[col_i]
                        return str(val) if raw and val is not None else clean_text(val)

                    serial_no = cell("serial")
                    if used_text_fallback and serial_no and not re.match(r"^\d{1,4}\.?$", serial_no):
                        continue

                    med_name = clean_wrapped_medicine(cell("medicine_name", raw=True))
                    batch_raw = clean_wrapped_batch(cell("batch_number", raw=True))
                    mfg_raw = cell("mfg_date")
                    exp_raw = cell("exp_date")
                    mfr_raw = cell("manufacturer")
                    reason_raw = cell("reason")
                    lab_raw = cell("testing_lab")
                    remarks_raw = cell("remarks")

                    if not med_name and not batch_raw:
                        continue
                    if med_name and med_name.lower().startswith(("note:", "page ", "list of ", "total ")):
                        continue
                    if is_explanatory_prose_page(f"{med_name or ''} {batch_raw or ''} {mfr_raw or ''}"):
                        continue

                    # Handle merged continuation rows where serial & med_name are empty
                    if not serial_no and not med_name and records and (reason_raw or mfr_raw):
                        prev = records[-1]
                        if reason_raw:
                            prev.failure_reason = clean_text(f"{prev.failure_reason or ''} {reason_raw}")
                        if mfr_raw and not prev.manufacturer_name:
                            mfr_name, mfr_addr = split_manufacturer_and_address(mfr_raw)
                            prev.manufacturer_name = mfr_name
                            prev.normalized_manufacturer_name = normalize_name(mfr_name)
                            prev.manufacturer_address = mfr_addr
                        continue

                    if mfg_raw and not exp_raw and ("exp" in mfg_raw.lower() or "d/e" in mfg_raw.lower()):
                        parsed_mfg, parsed_exp = parse_combined_mfg_exp(mfg_raw)
                        mfg_raw = parsed_mfg or mfg_raw
                        exp_raw = parsed_exp

                    # Split multiple batches only on explicit list delimiters (, ; newline)
                    batch_candidates: List[Optional[str]]
                    raw_batch_orig = cell("batch_number", raw=True) or ""
                    if re.search(r"[,;]", raw_batch_orig):
                        parts = [clean_wrapped_batch(p) for p in re.split(r"[,;]+", raw_batch_orig)]
                        parts = [p for p in parts if p]
                        batch_candidates = parts if parts else [batch_raw]
                    else:
                        batch_candidates = [batch_raw]

                    mfr_name, mfr_addr = split_manufacturer_and_address(mfr_raw)
                    strength, dosage = split_strength_and_dosage(med_name)

                    combined_reason = reason_raw
                    if remarks_raw and remarks_raw.lower() not in (combined_reason or "").lower():
                        if doc.alert_category.value == "SPURIOUS" or "spurious" in remarks_raw.lower():
                            combined_reason = clean_text(
                                f"{reason_raw} — {remarks_raw}" if reason_raw else remarks_raw
                            )

                    for b_idx, batch_val in enumerate(batch_candidates):
                        norm_batch = normalize_batch_number(batch_val)
                        uid_seed = f"{doc.source_id}|{page_idx}|{serial_no or ''}|{med_name or ''}|{norm_batch or ''}|{b_idx}"
                        record_id = hashlib.sha1(uid_seed.encode("utf-8")).hexdigest()[:16]

                        rec_warnings: List[str] = []
                        if not batch_val:
                            rec_warnings.append("MISSING_BATCH_NUMBER")
                        if not med_name:
                            rec_warnings.append("MISSING_MEDICINE_NAME")
                        if not mfr_name:
                            rec_warnings.append("MISSING_MANUFACTURER")

                        rec = AlertRecord(
                            record_id=record_id,
                            source_id=doc.source_id,
                            medicine_name=med_name,
                            normalized_medicine_name=normalize_name(med_name),
                            generic_name=None,
                            brand_name=None,
                            strength=strength,
                            dosage_form=dosage,
                            manufacturer_name=mfr_name,
                            normalized_manufacturer_name=normalize_name(mfr_name),
                            manufacturer_address=mfr_addr,
                            batch_number=batch_val,
                            normalized_batch_number=norm_batch,
                            manufacturing_date=mfg_raw,
                            normalized_mfg_date=normalize_date(mfg_raw),
                            expiry_date=exp_raw,
                            normalized_exp_date=normalize_date(exp_raw),
                            alert_category=doc.alert_category,
                            failure_reason=combined_reason,
                            testing_lab=lab_raw,
                            alert_publication_date=iso_pub_date,
                            source_document_title=doc.title,
                            source_pdf_url=doc.url,
                            source_page_number=page_idx,
                            source_serial_no=serial_no,
                            original_raw_record={
                                "row": [c for c in row],
                                "column_map": active_col_map,
                            },
                            review_status=ReviewStatus.PENDING_REVIEW,
                            record_version=1,
                            extraction_warnings=rec_warnings,
                        )
                        records.append(rec)

    return records, page_count, warnings


def export_records_csv(records: List[AlertRecord], csv_path: Path) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fields = [
        "record_id",
        "source_id",
        "alert_category",
        "medicine_name",
        "strength",
        "dosage_form",
        "batch_number",
        "normalized_batch_number",
        "manufacturer_name",
        "manufacturer_address",
        "manufacturing_date",
        "normalized_mfg_date",
        "expiry_date",
        "normalized_exp_date",
        "failure_reason",
        "testing_lab",
        "alert_publication_date",
        "source_document_title",
        "source_pdf_url",
        "source_page_number",
        "review_status",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for r in records:
            d = r.model_dump()
            w.writerow({k: d.get(k) for k in fields})


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract structured medicine alert records from CDSCO PDFs.")
    parser.add_argument("--manifest", type=Path, default=Path("../datasets/raw_pdfs/source_manifest.json"))
    parser.add_argument("--split", choices=["ledger", "held_out", "all"], default="ledger")
    parser.add_argument("--output-json", type=Path, default=Path("../datasets/processed/extracted_records.json"))
    parser.add_argument("--output-csv", type=Path, default=Path("../datasets/processed/extracted_records.csv"))
    args = parser.parse_args()

    manifest_raw = json.loads(args.manifest.read_text(encoding="utf-8"))
    docs = [SourceDocument(**d) for d in manifest_raw.get("documents", [])]
    if args.split != "all":
        docs = [d for d in docs if d.split == args.split]

    all_records: List[AlertRecord] = []
    doc_summaries: List[dict] = []

    for doc in docs:
        recs, pages, warns = extract_rows_from_pdf(doc)
        doc.page_count = pages
        doc.extraction_status = "EXTRACTED" if recs else "NO_RECORDS"
        all_records.extend(recs)
        doc_summaries.append({
            "source_id": doc.source_id,
            "title": doc.title,
            "split": doc.split,
            "pages": pages,
            "extracted_count": len(recs),
            "warnings": warns,
        })
        print(f"[{doc.split}] {doc.title}: {len(recs)} records across {pages} pages")

    args.output_json.parent.mkdir(parents=True, exist_ok=True)
    args.output_json.write_text(
        json.dumps(
            {
                "split": args.split,
                "document_summaries": doc_summaries,
                "total_extracted": len(all_records),
                "records": [r.model_dump() for r in all_records],
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    export_records_csv(all_records, args.output_csv)
    print(f"Wrote {len(all_records)} records to {args.output_json} and {args.output_csv}")


if __name__ == "__main__":
    main()
