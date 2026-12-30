"""Reproducible synthetic medicine packaging image generator (Pillow + OpenCV).

Generates realistic educational test images (blister strip, tablet bottle, carton)
with glare, blur, dot-matrix fonts, perspective distortion, uneven lighting, and noise.
Every image is stamped: "SYNTHETIC TEST IMAGE — NOT FOR DISPENSING".
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import random
import textwrap
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from clean_records import strip_batch_punctuation

DISCLAIMER_STAMP = "SYNTHETIC — FOR TESTING ONLY • NOT FOR DISPENSING"


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = [
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
        "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size=size)
        except OSError:
            continue
    return ImageFont.load_default()


def _draw_dot_matrix_text(
    base_img: Image.Image,
    pos: Tuple[int, int],
    text: str,
    font: ImageFont.ImageFont,
    color: Tuple[int, int, int] = (20, 20, 20),
) -> None:
    """Render text and perforate it with a dot-matrix grid mask for realistic ink-jet dots."""
    w, h = base_img.size
    mask = Image.new("L", (w, h), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.text(pos, text, fill=255, font=font)

    mask_np = np.array(mask)
    # Create periodic dot-matrix grid (keep 3x3 dots every 4 pixels)
    dot_grid = np.zeros_like(mask_np)
    dot_grid[::3, ::3] = 255
    dot_grid[1::3, ::3] = 220
    dot_grid[::3, 1::3] = 220
    perforated = cv2.bitwise_and(mask_np, dot_grid)

    arr = np.array(base_img)
    idx = perforated > 80
    arr[idx] = color
    base_img.paste(Image.fromarray(arr))


def render_base_pack(
    layout: str,
    medicine_name: str,
    manufacturer: str,
    batch_number: str,
    mfg_date: str,
    exp_date: str,
    dot_matrix: bool = False,
) -> Image.Image:
    w, h = 960, 560
    font_title = _load_font(30, bold=True)
    font_sub = _load_font(20, bold=False)
    font_batch = _load_font(32, bold=True)
    font_small = _load_font(16, bold=False)

    if layout == "blister_strip":
        # Brushed metallic foil texture
        rng = np.random.default_rng(42)
        foil_base = np.full((h, w, 3), 205, dtype=np.uint8)
        streaks = rng.integers(-12, 13, size=(h, 1, 1), dtype=np.int16)
        foil = np.clip(foil_base.astype(np.int16) + streaks, 165, 238).astype(np.uint8)
        img = Image.fromarray(foil)
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle([24, 24, w - 24, h - 24], radius=26, outline=(120, 130, 140), width=4)
        # Blister pocket outlines on top/bottom
        for bx in range(90, w - 90, 150):
            draw.ellipse([bx, 55, bx + 95, 130], fill=(175, 185, 195), outline=(110, 120, 130), width=2)
            draw.ellipse([bx, h - 145, bx + 95, h - 70], fill=(175, 185, 195), outline=(110, 120, 130), width=2)
        text_y = 165
        text_color = (22, 26, 30)
    elif layout == "tablet_bottle":
        img = Image.new("RGB", (w, h), (242, 246, 248))
        draw = ImageDraw.Draw(img)
        # Bottle label frame with emerald clinical header band
        draw.rounded_rectangle([40, 36, w - 40, h - 36], radius=20, fill=(255, 255, 255), outline=(180, 195, 200), width=3)
        draw.rectangle([40, 36, w - 40, 108], fill=(8, 127, 91))
        draw.text((70, 58), "SYNTHETIC PHARMACEUTICAL LABEL", fill=(255, 255, 255), font=font_sub)
        text_y = 138
        text_color = (20, 32, 34)
    else:  # medicine_carton
        img = Image.new("RGB", (w, h), (252, 252, 250))
        draw = ImageDraw.Draw(img)
        draw.rectangle([30, 30, w - 30, h - 30], outline=(60, 80, 90), width=4)
        draw.rectangle([30, 30, 56, h - 30], fill=(15, 118, 110))
        text_y = 75
        text_color = (18, 28, 32)

    med_raw = medicine_name or "Generic Medicine"
    med_lines = textwrap.wrap(med_raw[:78], width=36)[:2] or ["Generic Medicine"]
    mfr_display = (manufacturer or "Synthetic Test Manufacturer")[:58]

    y_cursor = text_y
    for line in med_lines:
        draw.text((80, y_cursor), line, fill=text_color, font=font_title)
        y_cursor += 36

    draw.text((80, y_cursor + 10), f"Mfg. By: {mfr_display}", fill=(55, 65, 81), font=font_sub)

    batch_line = f"B.NO.: {batch_number}"
    date_line = f"MFG: {mfg_date}   EXP: {exp_date}"

    batch_y = y_cursor + 58
    date_y = y_cursor + 104

    if dot_matrix:
        _draw_dot_matrix_text(img, (80, batch_y), batch_line, font_batch, color=text_color)
        _draw_dot_matrix_text(img, (80, date_y), date_line, font_sub, color=text_color)
    else:
        draw = ImageDraw.Draw(img)
        draw.text((80, batch_y), batch_line, fill=text_color, font=font_batch)
        draw.text((80, date_y), date_line, fill=text_color, font=font_sub)

    draw = ImageDraw.Draw(img)
    draw.text((80, h - 56), DISCLAIMER_STAMP, fill=(180, 40, 40), font=font_small)
    return img


def apply_distortion(img: Image.Image, distortion: str, rng: random.Random) -> Tuple[Image.Image, float]:
    arr = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)
    h, w = arr.shape[:2]
    intensity = 0.0

    if distortion == "clean":
        intensity = 0.0
    elif distortion == "mild_glare":
        intensity = 0.35
        cx, cy = rng.randint(int(w * 0.25), int(w * 0.75)), rng.randint(int(h * 0.3), int(h * 0.7))
        Y, X = np.ogrid[:h, :w]
        dist = np.sqrt(((X - cx) / (w * 0.22)) ** 2 + ((Y - cy) / (h * 0.16)) ** 2)
        glare = np.clip(1.0 - dist, 0, 1) ** 2 * 130
        arr = np.clip(arr.astype(np.float32) + glare[..., None], 0, 255).astype(np.uint8)
    elif distortion == "strong_glare":
        intensity = 0.75
        cx, cy = rng.randint(int(w * 0.3), int(w * 0.7)), rng.randint(int(h * 0.35), int(h * 0.65))
        Y, X = np.ogrid[:h, :w]
        dist = np.sqrt(((X - cx) / (w * 0.28)) ** 2 + ((Y - cy) / (h * 0.20)) ** 2)
        glare = np.clip(1.0 - dist, 0, 1) ** 1.6 * 215
        arr = np.clip(arr.astype(np.float32) + glare[..., None], 0, 255).astype(np.uint8)
    elif distortion == "gaussian_blur":
        intensity = 0.5
        arr = cv2.GaussianBlur(arr, (7, 7), 1.8)
    elif distortion == "motion_blur":
        intensity = 0.6
        k = 9
        kernel = np.zeros((k, k), dtype=np.float32)
        kernel[k // 2, :] = np.ones(k) / k
        arr = cv2.filter2D(arr, -1, kernel)
    elif distortion == "low_lighting":
        intensity = 0.55
        arr = np.clip(arr.astype(np.float32) * 0.48, 0, 255).astype(np.uint8)
    elif distortion == "uneven_illumination":
        intensity = 0.5
        grad = np.linspace(0.42, 1.12, w, dtype=np.float32)[None, :, None]
        arr = np.clip(arr.astype(np.float32) * grad, 0, 255).astype(np.uint8)
    elif distortion == "rotated_text":
        intensity = 0.4
        angle = rng.choice([-7.5, -5.0, 5.0, 7.5])
        M = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 0.94)
        arr = cv2.warpAffine(arr, M, (w, h), borderValue=(220, 220, 220))
    elif distortion == "perspective_distortion":
        intensity = 0.5
        src = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
        dst = np.float32([[28, 18], [w - 15, 36], [w - 32, h - 14], [14, h - 30]])
        M = cv2.getPerspectiveTransform(src, dst)
        arr = cv2.warpPerspective(arr, M, (w, h), borderValue=(225, 225, 225))
    elif distortion == "image_noise":
        intensity = 0.45
        np_rng = np.random.default_rng(rng.randint(1, 99999))
        noise = np_rng.normal(0, 18, size=arr.shape)
        arr = np.clip(arr.astype(np.float32) + noise, 0, 255).astype(np.uint8)
    elif distortion == "low_resolution":
        intensity = 0.6
        small = cv2.resize(arr, (w // 3, h // 3), interpolation=cv2.INTER_LINEAR)
        arr = cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)
    elif distortion == "partial_occlusion":
        intensity = 0.35
        cv2.rectangle(arr, (w - 180, h - 170), (w - 40, h - 60), (200, 200, 200), -1)
    elif distortion == "dot_matrix":
        intensity = 0.4

    out_rgb = cv2.cvtColor(arr, cv2.COLOR_BGR2RGB)
    return Image.fromarray(out_rgb), intensity


def mutate_batch_not_listed(batch: str, existing_alnum: set[str], rng: random.Random) -> str:
    """Create a visually similar batch guaranteed NOT to exist in the reviewed ledger."""
    for _ in range(50):
        chars = list(batch)
        idx = rng.randrange(len(chars))
        if chars[idx].isdigit():
            chars[idx] = str((int(chars[idx]) + rng.randint(1, 8)) % 10)
        elif chars[idx].isalpha():
            chars[idx] = rng.choice("ABCDEFGHJKLMNPQRSTUVWXYZ")
        candidate = "".join(chars)
        alnum = strip_batch_punctuation(candidate) or ""
        if alnum and alnum not in existing_alnum and candidate != batch:
            return candidate
    return f"NL{rng.randint(10000, 99999)}"


def generate_dataset(
    reviewed_ledger_path: Path,
    out_images_dir: Path,
    ground_truth_dir: Path,
    total_images: int = 240,
    seed: int = 2027,
) -> dict:
    rng = random.Random(seed)
    ledger = json.loads(reviewed_ledger_path.read_text(encoding="utf-8"))
    approved = [
        r for r in ledger.get("records", [])
        if r.get("review_status") == "APPROVED" and r.get("batch_number") and r.get("medicine_name")
    ]
    if not approved:
        raise ValueError("No approved records available in reviewed ledger.")

    existing_alnum = {
        strip_batch_punctuation(r["batch_number"]) or "" for r in approved if r.get("batch_number")
    }

    # Split base approved records strictly across dev (25%), val (25%), test (50%) to prevent leakage
    shuffled = list(approved)
    rng.shuffle(shuffled)
    n = len(shuffled)
    dev_recs = shuffled[: max(1, int(n * 0.25))]
    val_recs = shuffled[max(1, int(n * 0.25)) : max(2, int(n * 0.50))]
    test_recs = shuffled[max(2, int(n * 0.50)) :]

    split_pools = {
        "dev": dev_recs,
        "val": val_recs,
        "test": test_recs,
    }
    split_counts = {
        "dev": int(total_images * 0.25),
        "val": int(total_images * 0.25),
        "test": total_images - int(total_images * 0.25) - int(total_images * 0.25),
    }

    distortions = [
        "clean",
        "mild_glare",
        "strong_glare",
        "gaussian_blur",
        "motion_blur",
        "low_lighting",
        "uneven_illumination",
        "rotated_text",
        "perspective_distortion",
        "image_noise",
        "low_resolution",
        "dot_matrix",
        "partial_occlusion",
    ]
    layouts = ["blister_strip", "tablet_bottle", "medicine_carton"]

    safe_non_listed_catalog = [
        ("Amoxicillin Capsules IP 500 mg", "M/s. Helios Test Pharmaceuticals Pvt. Ltd.", "AX25991"),
        ("Metformin Hydrochloride Tablets IP 500 mg", "M/s. Deccan Synthetic Labs", "MT88412"),
        ("Azithromycin Tablets IP 500 mg", "M/s. Sahyadri Pharma Ltd.", "AZ71034"),
        ("Atorvastatin Tablets IP 10 mg", "M/s. Western Health Formulations", "AT40921"),
        ("Pantoprazole Sodium Tablets IP 40 mg", "M/s. Pune BioCare Pvt. Ltd.", "PN61205"),
    ]

    metadata_rows: List[dict] = []
    out_images_dir.mkdir(parents=True, exist_ok=True)
    ground_truth_dir.mkdir(parents=True, exist_ok=True)

    img_counter = 0
    for split_name, count in split_counts.items():
        pool = split_pools[split_name]
        split_dir = out_images_dir / split_name
        split_dir.mkdir(parents=True, exist_ok=True)

        for i in range(count):
            img_counter += 1
            is_listed = (i % 3 == 0)  # 1/3 listed positives, 2/3 diverse non-listed negatives
            layout = layouts[i % len(layouts)]
            distortion = distortions[i % len(distortions)]
            use_dot_matrix = distortion == "dot_matrix" or (i % 4 == 1)

            if is_listed:
                rec = pool[i % len(pool)]
                med_name = rec["medicine_name"]
                mfr_name = rec.get("manufacturer_name") or "M/s. Listed Pharma"
                batch = rec["batch_number"]
                mfg = rec.get("manufacturing_date") or "01/2025"
                exp = rec.get("expiry_date") or "12/2026"
                expected_class = "LISTED"
                source_rec_id = rec["record_id"]
            else:
                if i % 2 == 0:
                    # Hard negative: same real CDSCO medicine, visually similar but NON-LISTED batch
                    rec = pool[i % len(pool)]
                    med_name = rec["medicine_name"]
                    mfr_name = rec.get("manufacturer_name") or "M/s. Control Pharma"
                    batch = mutate_batch_not_listed(rec["batch_number"], existing_alnum, rng)
                    mfg = rec.get("manufacturing_date") or "02/2025"
                    exp = rec.get("expiry_date") or "01/2027"
                else:
                    base_med, base_mfr, base_b = safe_non_listed_catalog[i % len(safe_non_listed_catalog)]
                    med_name = base_med
                    mfr_name = base_mfr
                    batch = f"{base_b}{i % 97:02d}"
                    while (strip_batch_punctuation(batch) or "") in existing_alnum:
                        batch = f"SAFE{rng.randint(10000, 99999)}"
                    mfg = "03/2025"
                    exp = "02/2027"
                expected_class = "NOT_LISTED"
                source_rec_id = None

            base_img = render_base_pack(
                layout=layout,
                medicine_name=med_name,
                manufacturer=mfr_name,
                batch_number=batch,
                mfg_date=mfg,
                exp_date=exp,
                dot_matrix=use_dot_matrix,
            )
            dist_img, intensity = apply_distortion(base_img, distortion, rng)

            img_id = f"syn_{split_name}_{img_counter:04d}"
            img_path = split_dir / f"{img_id}.jpg"
            dist_img.save(img_path, quality=90)

            metadata_rows.append({
                "image_id": img_id,
                "image_path": str(img_path.resolve()),
                "medicine_name": med_name,
                "manufacturer": mfr_name,
                "expected_batch_number": batch,
                "expected_expiry": exp,
                "expected_classification": expected_class,
                "source_record_id": source_rec_id,
                "pack_layout": layout,
                "distortion_type": distortion,
                "distortion_intensity": intensity,
                "dot_matrix": use_dot_matrix,
                "dataset_split": split_name,
                "generation_seed": seed,
            })

    # Generate 5 official demonstration packs (2 listed, 3 non-listed)
    demo_dir = out_images_dir / "demo_5_packs"
    demo_dir.mkdir(parents=True, exist_ok=True)
    demo_specs = []
    listed_demo_recs = [r for r in test_recs if r.get("manufacturer_name")][:2]
    if len(listed_demo_recs) < 2:
        listed_demo_recs = approved[:2]

    for idx, rec in enumerate(listed_demo_recs, start=1):
        layout = "blister_strip" if idx == 1 else "tablet_bottle"
        dist = "mild_glare" if idx == 1 else "dot_matrix"
        img = render_base_pack(
            layout=layout,
            medicine_name=rec["medicine_name"],
            manufacturer=rec.get("manufacturer_name") or "M/s. Listed Manufacturer",
            batch_number=rec["batch_number"],
            mfg_date=rec.get("manufacturing_date") or "01/2025",
            exp_date=rec.get("expiry_date") or "12/2026",
            dot_matrix=(idx == 2),
        )
        img, intensity = apply_distortion(img, dist, rng)
        out_p = demo_dir / f"demo_listed_{idx}_{rec['batch_number'].replace('/', '_')}.jpg"
        img.save(out_p, quality=92)
        demo_specs.append({
            "image_id": f"demo_listed_{idx}",
            "image_path": str(out_p.resolve()),
            "medicine_name": rec["medicine_name"],
            "manufacturer": rec.get("manufacturer_name"),
            "expected_batch_number": rec["batch_number"],
            "expected_expiry": rec.get("expiry_date"),
            "expected_classification": "LISTED",
            "source_record_id": rec["record_id"],
            "distortion_type": dist,
            "distortion_intensity": intensity,
            "dataset_split": "demo",
            "generation_seed": seed,
        })

    for idx in range(1, 4):
        base_med, base_mfr, base_b = safe_non_listed_catalog[idx - 1]
        if idx == 1 and listed_demo_recs:
            # Same-medicine, safe non-listed batch
            base_med = listed_demo_recs[0]["medicine_name"]
            base_mfr = listed_demo_recs[0].get("manufacturer_name") or base_mfr
            batch = mutate_batch_not_listed(listed_demo_recs[0]["batch_number"], existing_alnum, rng)
        else:
            batch = f"{base_b}SAFE"
        dist = ["clean", "gaussian_blur", "dot_matrix"][idx - 1]
        layout = ["medicine_carton", "blister_strip", "tablet_bottle"][idx - 1]
        img = render_base_pack(
            layout=layout,
            medicine_name=base_med,
            manufacturer=base_mfr,
            batch_number=batch,
            mfg_date="04/2025",
            exp_date="03/2027",
            dot_matrix=(dist == "dot_matrix"),
        )
        img, intensity = apply_distortion(img, dist, rng)
        safe_b = "".join(c if c.isalnum() or c in "._-" else "_" for c in batch)
        out_p = demo_dir / f"demo_non_listed_{idx}_{safe_b}.jpg"
        img.save(out_p, quality=92)
        demo_specs.append({
            "image_id": f"demo_non_listed_{idx}",
            "image_path": str(out_p.resolve()),
            "medicine_name": base_med,
            "manufacturer": base_mfr,
            "expected_batch_number": batch,
            "expected_expiry": "03/2027",
            "expected_classification": "NOT_LISTED",
            "source_record_id": None,
            "distortion_type": dist,
            "distortion_intensity": intensity,
            "dataset_split": "demo",
            "generation_seed": seed,
        })

    gt_json = ground_truth_dir / "synthetic_metadata.json"
    gt_json.write_text(
        json.dumps({"total": len(metadata_rows), "demo_packs": demo_specs, "images": metadata_rows}, indent=2),
        encoding="utf-8",
    )

    gt_csv = ground_truth_dir / "synthetic_metadata.csv"
    fieldnames = list(metadata_rows[0].keys())
    with gt_csv.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        w.writerows(metadata_rows)

    return {
        "total_synthetic_images": len(metadata_rows),
        "splits": split_counts,
        "demo_packs": len(demo_specs),
        "metadata_json": str(gt_json),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate synthetic medicine packaging test images.")
    parser.add_argument("--ledger", type=Path, default=Path("../datasets/review/reviewed_ledger.json"))
    parser.add_argument("--out-dir", type=Path, default=Path("../datasets/synthetic_images"))
    parser.add_argument("--gt-dir", type=Path, default=Path("../datasets/ground_truth"))
    parser.add_argument("--count", type=int, default=240)
    parser.add_argument("--seed", type=int, default=2027)
    args = parser.parse_args()

    res = generate_dataset(args.ledger, args.out_dir, args.gt_dir, args.count, args.seed)
    print("Synthetic dataset generated:", json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
