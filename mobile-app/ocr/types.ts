export type FieldReliabilityState =
  | 'RELIABLY_DETECTED'
  | 'NEEDS_REVIEW'
  | 'NOT_DETECTED'
  | 'MANUALLY_ENTERED'
  | 'MANUALLY_CONFIRMED';

export type FieldSource = 'OCR_LABELED' | 'OCR_CONTEXTUAL' | 'MANUAL' | 'DB_SUGGESTION';

export type ExtractedFieldKey =
  | 'batchNumber'
  | 'medicineName'
  | 'manufacturerName'
  | 'expiryDate'
  | 'manufacturingDate';

export interface FieldEvidence {
  value: string | null;
  reliability: FieldReliabilityState;
  source: FieldSource;
  ocrConfidence: number | null;
  matchedLabel?: string;
  reason: string;
}

export type FieldEvidenceMap = Record<ExtractedFieldKey, FieldEvidence>;
