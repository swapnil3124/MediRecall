"""Pydantic schemas for MediRecall CDSCO alert extraction and validation pipeline."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator


class AlertCategory(str, Enum):
    CENTRAL_NSQ = "CENTRAL_NSQ"
    STATE_NSQ = "STATE_NSQ"
    SPURIOUS = "SPURIOUS"
    REVISED_NSQ = "REVISED_NSQ"
    OTHER = "OTHER"


class ReviewStatus(str, Enum):
    PENDING_REVIEW = "PENDING_REVIEW"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"
    SUPERSEDED = "SUPERSEDED"


class SourceDocument(BaseModel):
    source_id: str
    title: str
    url: str
    local_path: str
    filename: str
    publication_date: Optional[str] = None
    alert_category: AlertCategory = AlertCategory.OTHER
    sha256: str
    file_size_bytes: int = 0
    downloaded_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    )
    page_count: Optional[int] = None
    split: str = "ledger"  # "ledger" or "held_out"
    extraction_status: str = "DOWNLOADED"


class AlertRecord(BaseModel):
    record_id: str
    source_id: str
    medicine_name: Optional[str] = None
    normalized_medicine_name: Optional[str] = None
    generic_name: Optional[str] = None
    brand_name: Optional[str] = None
    strength: Optional[str] = None
    dosage_form: Optional[str] = None
    manufacturer_name: Optional[str] = None
    normalized_manufacturer_name: Optional[str] = None
    manufacturer_address: Optional[str] = None
    batch_number: Optional[str] = None
    normalized_batch_number: Optional[str] = None
    manufacturing_date: Optional[str] = None
    normalized_mfg_date: Optional[str] = None
    expiry_date: Optional[str] = None
    normalized_exp_date: Optional[str] = None
    alert_category: AlertCategory = AlertCategory.CENTRAL_NSQ
    failure_reason: Optional[str] = None
    testing_lab: Optional[str] = None
    alert_publication_date: Optional[str] = None
    source_document_title: str
    source_pdf_url: str
    source_page_number: int = Field(ge=1)
    source_serial_no: Optional[str] = None
    original_raw_record: Dict[str, Any] = Field(default_factory=dict)
    review_status: ReviewStatus = ReviewStatus.PENDING_REVIEW
    reviewer_notes: Optional[str] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[str] = None
    record_version: int = Field(default=1, ge=1)
    superseded_by: Optional[str] = None
    extraction_warnings: List[str] = Field(default_factory=list)

    @field_validator("batch_number", "medicine_name", "manufacturer_name", mode="before")
    @classmethod
    def blank_to_none(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        if not s or s.lower() in {"na", "n/a", "nil", "-", "--", "none", "not mentioned", "not available"}:
            return None
        return s

    @field_validator("review_status")
    @classmethod
    def never_auto_approve_placeholder(cls, v: ReviewStatus) -> ReviewStatus:
        return v
