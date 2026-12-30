import {
  compareExpiryDates,
  generateBatchConfusionVariants,
  normalizeBatch,
  normalizedBatchSimilarity,
  stripBatchPunctuation,
  tokenEntitySimilarity,
  weightedBatchSimilarity,
} from './similarity';
import {
  AlertRecord,
  CandidateMatch,
  CandidateSearchProvider,
  DatasetMetadataSummary,
  DEFAULT_VERIFICATION_THRESHOLDS,
  ExtractedMedicineFields,
  FieldComparison,
  VerificationResult,
  VerificationThresholds,
} from './types';

export const SAFETY_DISCLAIMER =
  'MediRecall helps identify medicine batches listed in available official alert records. It does not independently test medicines, guarantee authenticity or safety, replace laboratory testing, issue regulatory recall orders or replace professional judgment.';

function nowMs(): number {
  if (typeof globalThis.performance !== 'undefined' && typeof globalThis.performance.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

export function evaluateCandidate(
  fields: ExtractedMedicineFields,
  record: AlertRecord,
  thresholds: VerificationThresholds = DEFAULT_VERIFICATION_THRESHOLDS
): CandidateMatch {
  const scannedBatchNorm = normalizeBatch(fields.batchNumber);
  const scannedBatchAlnum = stripBatchPunctuation(fields.batchNumber);
  const officialBatchNorm = normalizeBatch(record.normalizedBatchNumber || record.batchNumber);
  const officialBatchAlnum = stripBatchPunctuation(record.alnumBatchNumber || record.batchNumber);

  const exactBatchMatch = Boolean(scannedBatchNorm && officialBatchNorm && scannedBatchNorm === officialBatchNorm);
  const alnumBatchMatch = Boolean(scannedBatchAlnum && officialBatchAlnum && scannedBatchAlnum === officialBatchAlnum);

  const batchSimilarity = normalizedBatchSimilarity(scannedBatchNorm, officialBatchNorm);
  const weighted = weightedBatchSimilarity(scannedBatchNorm, officialBatchNorm);

  const nameSimilarity = tokenEntitySimilarity(fields.medicineName, record.medicineName);
  const manufacturerSimilarity = tokenEntitySimilarity(fields.manufacturerName, record.manufacturerName);
  const expiryConsistent = compareExpiryDates(
    fields.expiryDate,
    record.normalizedExpDate || record.expiryDate
  );

  const conflictReasons: string[] = [];
  const hasScannedName = Boolean(fields.medicineName && fields.medicineName.trim().length >= 3);
  const hasOfficialName = Boolean(record.medicineName && record.medicineName.trim().length >= 3);
  const hasScannedMfr = Boolean(fields.manufacturerName && fields.manufacturerName.trim().length >= 3);
  const hasOfficialMfr = Boolean(record.manufacturerName && record.manufacturerName.trim().length >= 3);

  if (hasScannedName && hasOfficialName && nameSimilarity < thresholds.nameConflictThreshold) {
    conflictReasons.push('Medicine name does not match the alert record.');
  }
  if (hasScannedMfr && hasOfficialMfr && manufacturerSimilarity < thresholds.mfrConflictThreshold) {
    conflictReasons.push('Manufacturer does not match the alert record.');
  }
  if (expiryConsistent === false) {
    conflictReasons.push('Expiry date differs from the official alert record.');
  }

  // Weighted composite ranking score (used strictly for candidate ranking, NOT as probability of harm)
  let weightSum = 0.55;
  let scoreSum = 0.55 * weighted.similarity;

  if (hasScannedName && hasOfficialName) {
    weightSum += 0.25;
    scoreSum += 0.25 * nameSimilarity;
  }
  if (hasScannedMfr && hasOfficialMfr) {
    weightSum += 0.15;
    scoreSum += 0.15 * manufacturerSimilarity;
  }
  if (expiryConsistent !== null) {
    weightSum += 0.05;
    scoreSum += 0.05 * (expiryConsistent ? 1 : 0);
  }
  const compositeScore = weightSum > 0 ? scoreSum / weightSum : 0;

  const comparisons: FieldComparison[] = [
    {
      field: 'batchNumber',
      scannedValue: fields.batchNumber,
      officialValue: record.batchNumber,
      status: !fields.batchNumber
        ? 'MISSING'
        : exactBatchMatch || alnumBatchMatch
          ? 'MATCH'
          : weighted.similarity >= thresholds.fuzzyBatchMin
            ? 'SIMILAR'
            : 'CONFLICT',
      similarity: batchSimilarity,
    },
    {
      field: 'medicineName',
      scannedValue: fields.medicineName,
      officialValue: record.medicineName,
      status: !fields.medicineName || !record.medicineName
        ? 'MISSING'
        : nameSimilarity >= thresholds.exactNameConfirm
          ? 'MATCH'
          : nameSimilarity >= thresholds.nameConflictThreshold
            ? 'SIMILAR'
            : 'CONFLICT',
      similarity: hasScannedName && hasOfficialName ? nameSimilarity : null,
    },
    {
      field: 'manufacturerName',
      scannedValue: fields.manufacturerName,
      officialValue: record.manufacturerName,
      status: !fields.manufacturerName || !record.manufacturerName
        ? 'MISSING'
        : manufacturerSimilarity >= thresholds.exactMfrConfirm
          ? 'MATCH'
          : manufacturerSimilarity >= thresholds.mfrConflictThreshold
            ? 'SIMILAR'
            : 'CONFLICT',
      similarity: hasScannedMfr && hasOfficialMfr ? manufacturerSimilarity : null,
    },
    {
      field: 'expiryDate',
      scannedValue: fields.expiryDate,
      officialValue: record.expiryDate,
      status: !fields.expiryDate || !record.expiryDate
        ? 'MISSING'
        : expiryConsistent === true
          ? 'MATCH'
          : expiryConsistent === false
            ? 'CONFLICT'
            : 'MISSING',
      similarity: expiryConsistent === null ? null : expiryConsistent ? 1 : 0,
    },
  ];

  return {
    record,
    exactBatchMatch,
    alnumBatchMatch,
    batchSimilarity,
    weightedBatchSimilarity: weighted.similarity,
    nameSimilarity,
    manufacturerSimilarity,
    expiryConsistent,
    compositeScore,
    ocrConfusionPairs: weighted.confusionPairs,
    comparisons,
    conflictReasons,
  };
}

export async function findDatabaseCandidates(
  fields: Pick<ExtractedMedicineFields, 'batchNumber' | 'medicineName' | 'manufacturerName' | 'expiryDate'>,
  searchProvider: CandidateSearchProvider,
  thresholds: VerificationThresholds = DEFAULT_VERIFICATION_THRESHOLDS,
  limit = 6
): Promise<CandidateMatch[]> {
  const normalizedBatch = normalizeBatch(fields.batchNumber);
  const alnumBatch = stripBatchPunctuation(fields.batchNumber);
  const seen = new Map<string, AlertRecord>();

  if (alnumBatch.length >= 2) {
    const exact = await searchProvider.findByExactBatch(normalizedBatch, alnumBatch);
    for (const r of exact) {
      if (!r.supersededBy) seen.set(r.recordId, r);
    }
    const variants = generateBatchConfusionVariants(normalizedBatch);
    const fuzzy = await searchProvider.findFuzzyBatchCandidates(variants, normalizedBatch, fields.medicineName);
    for (const r of fuzzy) {
      if (!r.supersededBy) seen.set(r.recordId, r);
    }
  } else if (fields.medicineName && fields.medicineName.trim().length >= 3) {
    const byName = await searchProvider.findFuzzyBatchCandidates([], '', fields.medicineName);
    for (const r of byName) {
      if (!r.supersededBy) seen.set(r.recordId, r);
    }
  }

  const evalFields: ExtractedMedicineFields = {
    medicineName: fields.medicineName,
    batchNumber: fields.batchNumber,
    manufacturerName: fields.manufacturerName,
    expiryDate: fields.expiryDate,
    manufacturingDate: null,
    strength: null,
    dosageForm: null,
    rawOcrText: '',
  };

  return Array.from(seen.values())
    .map((r) => evaluateCandidate(evalFields, r, thresholds))
    .sort((a, b) => {
      if (a.exactBatchMatch !== b.exactBatchMatch) return a.exactBatchMatch ? -1 : 1;
      return b.compositeScore - a.compositeScore;
    })
    .slice(0, limit);
}

export async function verifyMedicine(
  fields: ExtractedMedicineFields,
  searchProvider: CandidateSearchProvider,
  datasetMetadata: DatasetMetadataSummary,
  ocrTimeMs = 0,
  thresholds: VerificationThresholds = DEFAULT_VERIFICATION_THRESHOLDS
): Promise<VerificationResult> {
  const matchStart = nowMs();

  const normalizedBatch = normalizeBatch(fields.batchNumber);
  const alnumBatch = stripBatchPunctuation(fields.batchNumber);
  const manualReasons: string[] = [];
  const dbAssisted = new Set(fields.dbAssistedFields || []);

  // LEVEL 3 Guard: Missing or too-short batch number must NEVER become NOT_LISTED
  if (!alnumBatch || alnumBatch.length < 2) {
    manualReasons.push('Batch number could not be reliably extracted.');
    if (fields.imageQualityStatus === 'POOR') {
      manualReasons.push('Image quality is poor (blur, glare, or low contrast).');
    }

    // Still search by medicine name if available so user can inspect suggestive alerts manually
    const nameCandidatesRaw = fields.medicineName
      ? (await searchProvider.findFuzzyBatchCandidates([], '', fields.medicineName)).filter((r) => !r.supersededBy)
      : [];
    const candidates = nameCandidatesRaw
      .map((r) => evaluateCandidate(fields, r, thresholds))
      .sort((a, b) => b.compositeScore - a.compositeScore)
      .slice(0, 5);

    const matchTimeMs = nowMs() - matchStart;
    return {
      outcome: 'INCOMPLETE',
      triggeredLevel: 'LEVEL_3_MANUAL_CONFIRMATION',
      needsManualConfirmation: true,
      manualConfirmationReasons: manualReasons,
      primaryCandidate: candidates[0] || null,
      candidates,
      extractedFields: fields,
      ocrTimeMs,
      matchTimeMs,
      totalTimeMs: ocrTimeMs + matchTimeMs,
      datasetMetadata,
      disclaimer: SAFETY_DISCLAIMER,
    };
  }

  // LEVEL 1: Exact batch search (active / non-superseded records)
  const exactRecords = (await searchProvider.findByExactBatch(normalizedBatch, alnumBatch)).filter(
    (r) => !r.supersededBy
  );
  const exactEvaluated = exactRecords
    .map((r) => evaluateCandidate(fields, r, thresholds))
    .sort((a, b) => b.compositeScore - a.compositeScore);

  const validSupportingExact = exactEvaluated.filter((c) => {
    // Database-suggested values must NEVER act as independent confirmation of their own record.
    const independentNameOk =
      !dbAssisted.has('medicineName') && c.nameSimilarity >= thresholds.exactNameConfirm;
    const independentMfrOk =
      !dbAssisted.has('manufacturerName') && c.manufacturerSimilarity >= thresholds.exactMfrConfirm;
    const hasSupportingEvidence = !dbAssisted.has('batchNumber') && (independentNameOk || independentMfrOk);
    return (c.exactBatchMatch || c.alnumBatchMatch) && hasSupportingEvidence && c.conflictReasons.length === 0;
  });

  if (validSupportingExact.length === 1) {
    const matchTimeMs = nowMs() - matchStart;
    return {
      outcome: 'MATCH',
      triggeredLevel: 'LEVEL_1_EXACT',
      needsManualConfirmation: false,
      manualConfirmationReasons: [],
      primaryCandidate: validSupportingExact[0],
      candidates: exactEvaluated.slice(0, 5),
      extractedFields: fields,
      ocrTimeMs,
      matchTimeMs,
      totalTimeMs: ocrTimeMs + matchTimeMs,
      datasetMetadata,
      disclaimer: SAFETY_DISCLAIMER,
    };
  }

  // Ambiguous exact matches (multiple distinct records or missing independent product identity or field conflict)
  if (exactEvaluated.length > 0) {
    if (validSupportingExact.length > 1) {
      manualReasons.push('Multiple alert records match this batch number; verify manufacturer and product details.');
    } else {
      const top = exactEvaluated[0];
      if (top.conflictReasons.length > 0) {
        manualReasons.push(...top.conflictReasons);
      } else if (dbAssisted.size > 0) {
        manualReasons.push(
          'Database-suggested fields cannot confirm an alert on their own; verify medicine name and manufacturer directly on the packaging.'
        );
      } else {
        manualReasons.push(
          'Batch number matches an alert record, but medicine name or manufacturer could not be confirmed from the scan.'
        );
      }
    }

    const matchTimeMs = nowMs() - matchStart;
    return {
      outcome: 'NEAR_MATCH',
      triggeredLevel: 'LEVEL_3_MANUAL_CONFIRMATION',
      needsManualConfirmation: true,
      manualConfirmationReasons: manualReasons,
      primaryCandidate: exactEvaluated[0],
      candidates: exactEvaluated.slice(0, 5),
      extractedFields: fields,
      ocrTimeMs,
      matchTimeMs,
      totalTimeMs: ocrTimeMs + matchTimeMs,
      datasetMetadata,
      disclaimer: SAFETY_DISCLAIMER,
    };
  }

  // LEVEL 2: Cross-field and fuzzy verification (never produces MATCH automatically)
  const variants = generateBatchConfusionVariants(normalizedBatch);
  const fuzzyRaw = (
    await searchProvider.findFuzzyBatchCandidates(variants, normalizedBatch, fields.medicineName)
  ).filter((r) => !r.supersededBy);
  const fuzzyEvaluated = fuzzyRaw
    .map((r) => evaluateCandidate(fields, r, thresholds))
    .filter((c) => c.weightedBatchSimilarity >= thresholds.fuzzyBatchMin && c.compositeScore >= thresholds.nearMatchComposite)
    .sort((a, b) => b.compositeScore - a.compositeScore);

  if (fuzzyEvaluated.length > 0) {
    const top = fuzzyEvaluated[0];
    if (top.ocrConfusionPairs.length > 0) {
      manualReasons.push(`Possible OCR character confusion detected (${top.ocrConfusionPairs.join(', ')}).`);
    } else {
      manualReasons.push('Similar batch number and supporting product details found; manual confirmation required.');
    }
    if (top.conflictReasons.length > 0) {
      manualReasons.push(...top.conflictReasons);
    }

    const matchTimeMs = nowMs() - matchStart;
    return {
      outcome: 'NEAR_MATCH',
      triggeredLevel: 'LEVEL_2_FUZZY_CROSS_FIELD',
      needsManualConfirmation: true,
      manualConfirmationReasons: manualReasons,
      primaryCandidate: top,
      candidates: fuzzyEvaluated.slice(0, 5),
      extractedFields: fields,
      ocrTimeMs,
      matchTimeMs,
      totalTimeMs: ocrTimeMs + matchTimeMs,
      datasetMetadata,
      disclaimer: SAFETY_DISCLAIMER,
    };
  }

  // Poor image quality guard: if image was POOR and no match was found, warn user instead of definitive NOT_LISTED
  if (fields.imageQualityStatus === 'POOR' && !fields.manualCorrected) {
    manualReasons.push('Image quality is poor; please rescan or manually verify the batch number.');
    const matchTimeMs = nowMs() - matchStart;
    return {
      outcome: 'INCOMPLETE',
      triggeredLevel: 'LEVEL_3_MANUAL_CONFIRMATION',
      needsManualConfirmation: true,
      manualConfirmationReasons: manualReasons,
      primaryCandidate: null,
      candidates: [],
      extractedFields: fields,
      ocrTimeMs,
      matchTimeMs,
      totalTimeMs: ocrTimeMs + matchTimeMs,
      datasetMetadata,
      disclaimer: SAFETY_DISCLAIMER,
    };
  }

  const matchTimeMs = nowMs() - matchStart;
  return {
    outcome: 'NOT_LISTED',
    triggeredLevel: 'LEVEL_1_EXACT',
    needsManualConfirmation: false,
    manualConfirmationReasons: [],
    primaryCandidate: null,
    candidates: [],
    extractedFields: fields,
    ocrTimeMs,
    matchTimeMs,
    totalTimeMs: ocrTimeMs + matchTimeMs,
    datasetMetadata,
    disclaimer: SAFETY_DISCLAIMER,
  };
}
