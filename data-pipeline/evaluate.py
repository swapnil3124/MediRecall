"""Held-out CDSCO ledger accuracy evaluation & visualization report generator."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib.pyplot as plt
import pdfplumber


def evaluate_held_out_ledger(held_out_json: Path, manifest_path: Path) -> dict:
    extracted = json.loads(held_out_json.read_text(encoding="utf-8"))
    records = extracted.get("records", [])
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    held_docs = [d for d in manifest.get("documents", []) if d.get("split") == "held_out"]

    # Independently count actual numbered rows across the 3 June 2025 held-out PDFs
    raw_numbered_rows = 0
    for d in held_docs:
        with pdfplumber.open(d["local_path"]) as pdf:
            for page in pdf.pages:
                for table in page.extract_tables() or []:
                    for row in table:
                        if row and row[0] and str(row[0]).strip().rstrip(".").isdigit():
                            raw_numbered_rows += 1

    total = len(records)
    has_med = sum(1 for r in records if r.get("medicine_name"))
    has_batch = sum(1 for r in records if r.get("batch_number"))
    has_mfr = sum(1 for r in records if r.get("manufacturer_name"))
    has_exp = sum(1 for r in records if r.get("expiry_date"))
    has_reason = sum(1 for r in records if r.get("failure_reason"))
    has_cat = sum(1 for r in records if r.get("alert_category"))

    def rate(cnt: int) -> float:
        return round(cnt / max(1, total), 4)

    return {
        "held_out_documents": [d["title"] for d in held_docs],
        "raw_numbered_rows_in_pdfs": raw_numbered_rows,
        "extracted_records": total,
        "row_capture_ratio": round(total / max(1, raw_numbered_rows), 4),
        "field_completeness": {
            "medicine_name": rate(has_med),
            "batch_number": rate(has_batch),
            "manufacturer_name": rate(has_mfr),
            "expiry_date": rate(has_exp),
            "failure_reason": rate(has_reason),
            "alert_category": rate(has_cat),
        },
        "missing_field_rates": {
            "medicine_name": round(1 - rate(has_med), 4),
            "batch_number": round(1 - rate(has_batch), 4),
            "manufacturer_name": round(1 - rate(has_mfr), 4),
            "expiry_date": round(1 - rate(has_exp), 4),
        },
    }


def generate_charts(engine_metrics: dict, ledger_metrics: dict, out_png: Path) -> None:
    fig, axes = plt.subplots(1, 2, figsize=(12, 4.8))

    # Left chart: Held-out June 2025 Ledger Field Completeness
    fc = ledger_metrics["field_completeness"]
    labels = ["Medicine", "Batch", "Manufacturer", "Expiry", "Reason", "Category"]
    vals = [
        fc["medicine_name"] * 100,
        fc["batch_number"] * 100,
        fc["manufacturer_name"] * 100,
        fc["expiry_date"] * 100,
        fc["failure_reason"] * 100,
        fc["alert_category"] * 100,
    ]
    axes[0].bar(labels, vals, color="#087F5B", width=0.55)
    axes[0].set_ylim(0, 108)
    axes[0].set_ylabel("Completeness (%)")
    axes[0].set_title("Held-Out June 2025 CDSCO Ledger Extraction")
    axes[0].tick_params(axis="x", rotation=22)

    # Right chart: Confusion summary on independent test split
    cm = engine_metrics["test_evaluation"]["confirmed_match_metrics"]
    comb = engine_metrics["test_evaluation"]["combined_match_and_near_match_metrics"]
    cats = ["Recall\n(Confirmed)", "Precision\n(Confirmed)", "Specificity\n(Confirmed)", "Recall\n(Match+Near)"]
    mvals = [
        cm["recall"] * 100,
        cm["precision"] * 100,
        cm["specificity"] * 100,
        comb["recall"] * 100,
    ]
    colors = ["#087F5B", "#0F766E", "#475569", "#D97706"]
    axes[1].bar(cats, mvals, color=colors, width=0.55)
    axes[1].set_ylim(0, 108)
    axes[1].set_ylabel("Percentage (%)")
    axes[1].set_title("Verification Engine Metrics (Test Split, n=120)")

    plt.tight_layout()
    out_png.parent.mkdir(parents=True, exist_ok=True)
    plt.savefig(out_png, dpi=150)
    plt.close(fig)


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    held_out_json = root / "datasets" / "held_out" / "held_out_extracted.json"
    manifest_path = root / "datasets" / "raw_pdfs" / "source_manifest.json"
    engine_metrics_path = root / "testing" / "engine_eval_metrics.json"

    ledger_eval = evaluate_held_out_ledger(held_out_json, manifest_path)
    engine_eval = json.loads(engine_metrics_path.read_text(encoding="utf-8"))

    combined = {
        "evaluation_2_held_out_ledger": ledger_eval,
        "evaluation_3_verification_engine": engine_eval,
    }
    out_json = root / "testing" / "evaluation_metrics.json"
    out_json.write_text(json.dumps(combined, indent=2), encoding="utf-8")

    generate_charts(engine_eval, ledger_eval, root / "testing" / "evaluation_charts.png")
    print("Combined evaluation metrics written to", out_json)
    print(json.dumps(ledger_eval, indent=2))


if __name__ == "__main__":
    main()
