"""Normalization and cleaning helpers for MediRecall CDSCO alert records."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Optional, Tuple

_NOISE_TOKENS = {
    "na",
    "n/a",
    "nil",
    "none",
    "null",
    "-",
    "--",
    "---",
    "not mentioned",
    "not available",
    "not applicable",
    "not printed",
}

_DATE_PATTERNS = [
    ("%d-%m-%Y", re.compile(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$")),
    ("%Y-%m-%d", re.compile(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$")),
    ("%d-%m-%y", re.compile(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$")),
    ("%m-%Y", re.compile(r"^(\d{1,2})[-/.](\d{4})$")),
    ("%m-%y", re.compile(r"^(\d{1,2})[-/.](\d{2})$")),
]

_MONTH_NAMES = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


def clean_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    # Collapse internal newlines and repeated spaces
    s = re.sub(r"\s+", " ", str(value)).strip()
    if not s or s.lower() in _NOISE_TOKENS:
        return None
    return s


def normalize_name(value: Optional[str]) -> Optional[str]:
    cleaned = clean_text(value)
    if not cleaned:
        return None
    # Normalize uppercase/alphanumeric tokens while keeping meaningful words
    s = re.sub(r"[^a-zA-Z0-9\s]+", " ", cleaned.upper())
    s = re.sub(r"\s+", " ", s).strip()
    return s or None


def normalize_batch_number(batch: Optional[str]) -> Optional[str]:
    """Normalize batch number while preserving leading zeros and meaningful punctuation.

    Original batch_number is always retained verbatim; normalized_batch_number strips
    whitespace around delimiters and uppercases letters while keeping hyphens/slashes/dots
    that separate segments, plus provides an alphanumeric key when queried.
    """
    cleaned = clean_text(batch)
    if not cleaned:
        return None
    # Remove spaces only, keep leading zeros and punctuation like '-', '/', '.'
    s = re.sub(r"\s+", "", cleaned).upper()
    return s or None


def strip_batch_punctuation(batch: Optional[str]) -> Optional[str]:
    norm = normalize_batch_number(batch)
    if not norm:
        return None
    return re.sub(r"[^A-Z0-9]", "", norm) or None


def normalize_date(raw_date: Optional[str]) -> Optional[str]:
    """Parse diverse CDSCO date formats into ISO YYYY-MM or YYYY-MM-DD."""
    cleaned = clean_text(raw_date)
    if not cleaned:
        return None

    # Clean ordinal suffixes and extra text like "D/E:" or "(Exp)"
    s = re.sub(r"(?i)^(mfg|mfd|exp|expiry|date)\s*[:.-]?\s*", "", cleaned).strip()
    s = re.sub(r"(\d+)(st|nd|rd|th)", r"\1", s, flags=re.IGNORECASE)

    # Named month patterns: e.g. "Oct-2026", "Oct 2026", "15-Oct-2026", "Oct/26", "2025-Jul-18"
    m_ymd = re.match(r"^(\d{4})[-/\s.]([A-Za-z]+)[-/\s.](\d{1,2})$", s)
    if m_ymd:
        year = int(m_ymd.group(1))
        month = _MONTH_NAMES.get(m_ymd.group(2).lower())
        day = int(m_ymd.group(3))
        if month and 1 <= day <= 31:
            try:
                return datetime(year, month, day).strftime("%Y-%m-%d")
            except ValueError:
                pass

    m_dmy = re.match(r"^(\d{1,2})[-/\s.,]+([A-Za-z]+)[-/\s.,]+(\d{2,4})$", s)
    if m_dmy:
        day = int(m_dmy.group(1))
        month = _MONTH_NAMES.get(m_dmy.group(2).lower())
        year = int(m_dmy.group(3))
        if year < 100:
            year += 2000
        if month and 1 <= day <= 31:
            try:
                return datetime(year, month, day).strftime("%Y-%m-%d")
            except ValueError:
                pass

    m_my = re.match(r"^([A-Za-z]+)[-/\s.,]+(\d{2,4})$", s)
    if m_my:
        month = _MONTH_NAMES.get(m_my.group(1).lower())
        year = int(m_my.group(2))
        if year < 100:
            year += 2000
        if month:
            return f"{year:04d}-{month:02d}"

    # Numeric patterns
    for fmt, pattern in _DATE_PATTERNS:
        m = pattern.match(s)
        if not m:
            continue
        groups = [int(g) for g in m.groups()]
        if fmt == "%d-%m-%Y":
            d, mo, y = groups
        elif fmt == "%Y-%m-%d":
            y, mo, d = groups
        elif fmt == "%d-%m-%y":
            d, mo, y = groups
            y += 2000
        elif fmt == "%m-%Y":
            mo, y = groups
            if 1 <= mo <= 12:
                return f"{y:04d}-{mo:02d}"
            continue
        elif fmt == "%m-%y":
            mo, y = groups
            y += 2000
            if 1 <= mo <= 12:
                return f"{y:04d}-{mo:02d}"
            continue
        else:
            continue

        if 1 <= mo <= 12 and 1 <= d <= 31:
            try:
                return datetime(y, mo, d).strftime("%Y-%m-%d")
            except ValueError:
                continue

    return None


def split_strength_and_dosage(medicine_name: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    if not medicine_name:
        return None, None
    strength_match = re.search(
        r"\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|ml|iu|%|w/v|w/w|mg/ml|mg/5ml)(?:\s*/\s*\d+(?:\.\d+)?\s*(?:mg|ml|g))?)\b",
        medicine_name,
        flags=re.IGNORECASE,
    )
    strength = clean_text(strength_match.group(1)) if strength_match else None

    dosage_patterns = [
        ("Tablet", r"\b(tab(?:let)?s?)\b"),
        ("Capsule", r"\b(cap(?:sule)?s?)\b"),
        ("Injection", r"\b(inj(?:ection)?s?)\b"),
        ("Syrup", r"\b(syrup|susp(?:ension)?|oral\s+liquid)\b"),
        ("Ointment", r"\b(ointment|cream|gel)\b"),
        ("Drops", r"\b(drops|eye\s+drops|ear\s+drops)\b"),
        ("Powder", r"\b(powder|granules|sachet)\b"),
        ("IV Fluid", r"\b(i\.?v\.?\s+fluid|infusion|dextrose|saline)\b"),
    ]
    dosage = None
    for label, pat in dosage_patterns:
        if re.search(pat, medicine_name, flags=re.IGNORECASE):
            dosage = label
            break

    return strength, dosage


def split_manufacturer_and_address(raw_mfr: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    cleaned = clean_text(raw_mfr)
    if not cleaned:
        return None, None
    # Typical CDSCO format: "M/s ABC Pharma Ltd., Plot No. 12, Industrial Area, Baddi, HP"
    # Split on first comma after company suffix or first address keyword
    m = re.match(
        r"^(.*?(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Limited|LLP|Inc\.?|Pharma(?:ceuticals)?|Laboratories|Labs|Industries|Corporation|Corp\.?))\s*[,;-]\s*(.+)$",
        cleaned,
        flags=re.IGNORECASE,
    )
    if m:
        return clean_text(m.group(1)), clean_text(m.group(2))
    # Fallback: split on first comma if remaining looks like address
    if "," in cleaned:
        parts = cleaned.split(",", 1)
        if len(parts[1].strip()) >= 8:
            return clean_text(parts[0]), clean_text(parts[1])
    return cleaned, None
