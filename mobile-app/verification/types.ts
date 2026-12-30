import type { FieldEvidenceMap } from '../ocr/types';

export type AlertCategory =
  | 'CENTRAL_NSQ'
  | 'STATE_NSQ'
  | 'SPURIOUS'
  | 'REVISED_NSQ'
  | 'OTHER';

export interface AlertRecord {
  recordId: string;
  sourceId: string;
  medicineName: string | null;
  normalizedMedicineName: string | null;
  genericName: string | null;
  brandName: string | null;
  strength: string | null;
  dosageForm: string | null;
  manufacturerName: string | null;
  normalizedManufacturerName: string | null;
  manufacturerAddress: string | null;
  batchNumber: string | null;
  normalizedBatchNumber: string | null;
  alnumBatchNumber: string | null;
  manufacturingDate: string | null;
  normalizedMfgDate: string | null;
  expiryDate: string | null;
  normalizedExpDate: string | null;
  alertCategory: AlertCategory;
  failureReason: string | null;
  testingLab: string | null;
  alertPublicationDate: string | null;
  sourceDocumentTitle: string;
  sourcePdfUrl: string;
  sourcePageNumber: number;
  reviewStatus: string;
  recordVersion: number;
  supersededBy: string | null;
}

export interface ExtractedMedicineFields {
  medicineName: string | null;
  batchNumber: string | null;
  manufacturerName: string | null;
  expiryDate: string | null;
  manufacturingDate: string | null;
  strength: string | null;
  dosageForm: string | null;
  rawOcrText: string;
  imageQualityStatus?: 'GOOD' | 'FAIR' | 'POOR' | 'MANUAL';
  imageQualityWarnings?: string[];
  manualCorrected?: boolean;
  fieldEvidence?: FieldEvidenceMap;
  /** Fields prefilled or selected from database suggestions rather than independent packaging observation. */
  dbAssistedFields?: Array<'medicineName' | 'manufacturerName' | 'expiryDate' | 'batchNumber'>;
  /** Set true after user manually compares physical/captured pack against a DB candidate and confirms identity. */
  userConfirmedCandidateMatch?: boolean;
}

export type VerificationOutcome = 'MATCH' | 'NEAR_MATCH' | 'NOT_LISTED' | 'INCOMPLETE';

export type VerificationLevel =
  | 'LEVEL_1_EXACT'
  | 'LEVEL_2_FUZZY_CROSS_FIELD'
  | 'LEVEL_3_MANUAL_CONFIRMATION';

export interface FieldComparison {
  field: 'batchNumber' | 'medicineName' | 'manufacturerName' | 'expiryDate' | 'strength';
  scannedValue: string | null;
  officialValue: string | null;
  status: 'MATCH' | 'SIMILAR' | 'CONFLICT' | 'MISSING';
  similarity: number | null;
}

export interface CandidateMatch {
  record: AlertRecord;
  exactBatchMatch: boolean;
  alnumBatchMatch: boolean;
  batchSimilarity: number;
  weightedBatchSimilarity: number;
  nameSimilarity: number;
  manufacturerSimilarity: number;
  expiryConsistent: boolean | null;
  compositeScore: number;
  ocrConfusionPairs: string[];
  comparisons: FieldComparison[];
  conflictReasons: string[];
}

export interface VerificationThresholds {
  exactNameConfirm: number;
  exactMfrConfirm: number;
  nameConflictThreshold: number;
  mfrConflictThreshold: number;
  fuzzyBatchMin: number;
  nearMatchComposite: number;
}

export const DEFAULT_VERIFICATION_THRESHOLDS: VerificationThresholds = {
  exactNameConfirm: 0.55,
  exactMfrConfirm: 0.55,
  nameConflictThreshold: 0.32,
  mfrConflictThreshold: 0.32,
  fuzzyBatchMin: 0.68,
  nearMatchComposite: 0.56,
};

export interface DatasetMetadataSummary {
  datasetVersion: string;
  sourceCoverage: string;
  lastSyncedAt: string;
  recordCount: number;
}

export interface VerificationResult {
  outcome: VerificationOutcome;
  triggeredLevel: VerificationLevel;
  needsManualConfirmation: boolean;
  manualConfirmationReasons: string[];
  primaryCandidate: CandidateMatch | null;
  candidates: CandidateMatch[];
  extractedFields: ExtractedMedicineFields;
  ocrTimeMs: number;
  matchTimeMs: number;
  totalTimeMs: number;
  datasetMetadata: DatasetMetadataSummary;
  disclaimer: string;
}

export interface CandidateSearchProvider {
  findByExactBatch(normalizedBatch: string, alnumBatch: string): Promise<AlertRecord[]>;
  findFuzzyBatchCandidates(
    batchVariants: string[],
    normalizedBatch: string,
    medicineName: string | null
  ): Promise<AlertRecord[]>;
}
