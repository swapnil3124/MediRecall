/**
 * Quantitative evaluation runner for the TypeScript Multi-Level Verification Engine
 * and OCR Structured Field Parser across val and test splits.
 *
 * Outputs JSON metrics and per-image CSV results into ../testing/.
 */

import fs from 'fs';
import path from 'path';
import type { OcrResult } from '../modules/medirecall-ocr/src';
import { parseStructuredMedicineFields } from '../ocr/fieldParser';
import { verifyMedicine } from '../verification/engine';
import { levenshteinDistance, stripBatchPunctuation } from '../verification/similarity';
import {
  AlertCategory,
  AlertRecord,
  CandidateSearchProvider,
  DatasetMetadataSummary,
  DEFAULT_VERIFICATION_THRESHOLDS,
  VerificationThresholds,
} from '../verification/types';

interface SyntheticImageMeta {
  image_id: string;
  medicine_name: string;
  manufacturer: string;
  expected_batch_number: string;
  expected_expiry: string;
  expected_classification: 'LISTED' | 'NOT_LISTED';
  source_record_id: string | null;
  distortion_type: string;
  distortion_intensity: number;
  dot_matrix: boolean;
  dataset_split: 'dev' | 'val' | 'test';
  generation_seed: number;
}

// Deterministic PRNG for reproducible distortion-matched OCR noise simulation
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CONFUSION: Record<string, string> = {
  '0': 'O',
  O: '0',
  '1': 'I',
  I: '1',
  L: '1',
  '5': 'S',
  S: '5',
  '8': 'B',
  B: '8',
  '2': 'Z',
  Z: '2',
  '6': 'G',
  G: '6',
};

function simulateOcrNoise(
  meta: SyntheticImageMeta,
  rng: () => number
): { ocr: OcrResult; quality: 'GOOD' | 'FAIR' | 'POOR' } {
  let batch = meta.expected_batch_number;
  let med = meta.medicine_name;
  let mfr = meta.manufacturer;
  let quality: 'GOOD' | 'FAIR' | 'POOR' = 'GOOD';

  const d = meta.distortion_type;
  if (d === 'mild_glare' || d === 'dot_matrix' || d === 'rotated_text' || d === 'image_noise') {
    quality = 'FAIR';
    // 25% chance of single-char OCR confusion in batch
    if (rng() < 0.25 && batch.length > 2) {
      const chars = batch.split('');
      const idx = Math.floor(rng() * chars.length);
      if (CONFUSION[chars[idx]]) chars[idx] = CONFUSION[chars[idx]];
      batch = chars.join('');
    }
  } else if (d === 'strong_glare' || d === 'low_resolution' || d === 'motion_blur') {
    quality = rng() < 0.35 ? 'POOR' : 'FAIR';
    // 35% chance of confusion or dropped/blurred character; 10% chance batch unreadable
    const r = rng();
    if (r < 0.1) {
      batch = '';
    } else if (r < 0.45 && batch.length > 2) {
      const chars = batch.split('');
      const idx = Math.floor(rng() * chars.length);
      chars[idx] = CONFUSION[chars[idx]] || (rng() < 0.5 ? 'X' : '');
      batch = chars.join('');
    }
  } else if (d === 'gaussian_blur' || d === 'low_lighting' || d === 'uneven_illumination' || d === 'perspective_distortion') {
    quality = 'FAIR';
    if (rng() < 0.18 && batch.length > 2) {
      const chars = batch.split('');
      const idx = Math.floor(rng() * chars.length);
      if (CONFUSION[chars[idx]]) chars[idx] = CONFUSION[chars[idx]];
      batch = chars.join('');
    }
  } else if (d === 'partial_occlusion') {
    quality = 'FAIR';
    if (rng() < 0.15) {
      mfr = ''; // manufacturer occluded
    }
  }

  const lines = [
    med,
    mfr ? `Mfg. By: ${mfr}` : '',
    batch ? `B.NO.: ${batch}` : 'B.NO.:',
    `EXP: ${meta.expected_expiry || '12/2026'}`,
  ].filter(Boolean);

  return {
    quality,
    ocr: {
      text: lines.join('\n'),
      blocks: [
        {
          text: lines.join('\n'),
          frame: { x: 0, y: 0, width: 960, height: 560 },
          lines: lines.map((l, idx) => ({
            text: l,
            confidence: null,
            angle: 0,
            frame: { x: 40, y: 100 + idx * 45, width: 800, height: 34 },
            elements: [],
          })),
        },
      ],
      processingTimeMs: 35 + rng() * 25,
      script: 'latin',
      engine: 'desktop-distortion-matched-ocr-eval',
    },
  };
}

function loadLedger(): AlertRecord[] {
  const ledgerPath = path.resolve(__dirname, '../../datasets/review/reviewed_ledger.json');
  const raw = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  return (raw.records as Array<Record<string, unknown>>)
    .filter((r) => r.review_status === 'APPROVED')
    .map((r) => ({
      recordId: String(r.record_id),
      sourceId: String(r.source_id),
      medicineName: r.medicine_name ? String(r.medicine_name) : null,
      normalizedMedicineName: r.normalized_medicine_name ? String(r.normalized_medicine_name) : null,
      genericName: null,
      brandName: null,
      strength: r.strength ? String(r.strength) : null,
      dosageForm: r.dosage_form ? String(r.dosage_form) : null,
      manufacturerName: r.manufacturer_name ? String(r.manufacturer_name) : null,
      normalizedManufacturerName: r.normalized_manufacturer_name
        ? String(r.normalized_manufacturer_name)
        : null,
      manufacturerAddress: r.manufacturer_address ? String(r.manufacturer_address) : null,
      batchNumber: r.batch_number ? String(r.batch_number) : null,
      normalizedBatchNumber: r.normalized_batch_number ? String(r.normalized_batch_number) : null,
      alnumBatchNumber: stripBatchPunctuation(r.batch_number ? String(r.batch_number) : ''),
      manufacturingDate: r.manufacturing_date ? String(r.manufacturing_date) : null,
      normalizedMfgDate: r.normalized_mfg_date ? String(r.normalized_mfg_date) : null,
      expiryDate: r.expiry_date ? String(r.expiry_date) : null,
      normalizedExpDate: r.normalized_exp_date ? String(r.normalized_exp_date) : null,
      alertCategory: String(r.alert_category || 'OTHER') as AlertCategory,
      failureReason: r.failure_reason ? String(r.failure_reason) : null,
      testingLab: r.testing_lab ? String(r.testing_lab) : null,
      alertPublicationDate: r.alert_publication_date ? String(r.alert_publication_date) : null,
      sourceDocumentTitle: String(r.source_document_title),
      sourcePdfUrl: String(r.source_pdf_url),
      sourcePageNumber: Number(r.source_page_number || 1),
      reviewStatus: String(r.review_status),
      recordVersion: Number(r.record_version || 1),
      supersededBy: r.superseded_by ? String(r.superseded_by) : null,
    }));
}

function buildProvider(records: AlertRecord[]): CandidateSearchProvider {
  return {
    async findByExactBatch(normalizedBatch, alnumBatch) {
      return records.filter(
        (r) => r.normalizedBatchNumber === normalizedBatch || r.alnumBatchNumber === alnumBatch
      );
    },
    async findFuzzyBatchCandidates(batchVariants, normalizedBatch, medicineName) {
      const varSet = new Set(batchVariants);
      const alnum = normalizedBatch.replace(/[^A-Z0-9]/g, '');
      const prefix = alnum.slice(0, 2);
      const suffix = alnum.slice(-2);
      const firstToken = (medicineName || '').toUpperCase().split(/\s+/)[0] || '';
      return records.filter((r) => {
        if (r.alnumBatchNumber && varSet.has(r.alnumBatchNumber)) return true;
        if (
          alnum.length >= 3 &&
          r.alnumBatchNumber &&
          (r.alnumBatchNumber.startsWith(prefix) || r.alnumBatchNumber.endsWith(suffix))
        ) {
          return true;
        }
        if (
          firstToken.length >= 4 &&
          r.normalizedMedicineName &&
          r.normalizedMedicineName.includes(firstToken)
        ) {
          return true;
        }
        return false;
      });
    },
  };
}

async function evaluateSplit(
  images: SyntheticImageMeta[],
  provider: CandidateSearchProvider,
  metaSummary: DatasetMetadataSummary,
  thresholds: VerificationThresholds
) {
  const rng = mulberry32(2027);
  let tpConfirm = 0;
  let fpConfirm = 0;
  let tnConfirm = 0;
  let fnConfirm = 0;

  let tpWarn = 0;
  let fpWarn = 0;
  let tnWarn = 0;
  let fnWarn = 0;

  let exactBatchCorrect = 0;
  let totalCerNumerator = 0;
  let totalCerDenominator = 0;
  let manualReviewCount = 0;

  const perRow: Array<Record<string, unknown>> = [];

  for (const img of images) {
    const { ocr, quality } = simulateOcrNoise(img, rng);
    const parsed = parseStructuredMedicineFields(ocr, quality, []);
    const res = await verifyMedicine(
      parsed.fields,
      provider,
      metaSummary,
      ocr.processingTimeMs,
      thresholds
    );

    const extractedBatch = (parsed.fields.batchNumber || '').toUpperCase();
    const expectedBatch = img.expected_batch_number.toUpperCase();
    if (extractedBatch === expectedBatch) exactBatchCorrect++;
    totalCerNumerator += levenshteinDistance(extractedBatch, expectedBatch);
    totalCerDenominator += Math.max(1, expectedBatch.length);
    if (res.needsManualConfirmation || res.outcome === 'INCOMPLETE') manualReviewCount++;

    const isPositive = img.expected_classification === 'LISTED';
    const predConfirm = res.outcome === 'MATCH';
    const predWarn = res.outcome === 'MATCH' || res.outcome === 'NEAR_MATCH';

    if (isPositive && predConfirm) tpConfirm++;
    else if (!isPositive && predConfirm) fpConfirm++;
    else if (!isPositive && !predConfirm) tnConfirm++;
    else if (isPositive && !predConfirm) fnConfirm++;

    if (isPositive && predWarn) tpWarn++;
    else if (!isPositive && predWarn) fpWarn++;
    else if (!isPositive && !predWarn) tnWarn++;
    else if (isPositive && !predWarn) fnWarn++;

    perRow.push({
      image_id: img.image_id,
      split: img.dataset_split,
      distortion: img.distortion_type,
      expected_class: img.expected_classification,
      expected_batch: expectedBatch,
      extracted_batch: extractedBatch,
      outcome: res.outcome,
      triggered_level: res.triggeredLevel,
      needs_manual_confirmation: res.needsManualConfirmation,
      match_time_ms: Number(res.matchTimeMs.toFixed(3)),
    });
  }

  const calc = (tp: number, fp: number, tn: number, fn: number) => {
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const specificity = tn + fp > 0 ? tn / (tn + fp) : 0;
    const falseAlertRate = fp + tn > 0 ? fp / (fp + tn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return {
      tp,
      fp,
      tn,
      fn,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      specificity: Number(specificity.toFixed(4)),
      false_alert_rate: Number(falseAlertRate.toFixed(4)),
      f1_score: Number(f1.toFixed(4)),
    };
  };

  return {
    sample_count: images.length,
    exact_batch_ocr_accuracy: Number((exactBatchCorrect / Math.max(1, images.length)).toFixed(4)),
    character_error_rate: Number((totalCerNumerator / Math.max(1, totalCerDenominator)).toFixed(4)),
    manual_review_rate: Number((manualReviewCount / Math.max(1, images.length)).toFixed(4)),
    confirmed_match_metrics: calc(tpConfirm, fpConfirm, tnConfirm, fnConfirm),
    combined_match_and_near_match_metrics: calc(tpWarn, fpWarn, tnWarn, fnWarn),
    rows: perRow,
  };
}

async function main() {
  const records = loadLedger();
  const provider = buildProvider(records);
  const metaSummary: DatasetMetadataSummary = {
    datasetVersion: '2025.05.1',
    sourceCoverage: 'Apr-May 2025 CDSCO',
    lastSyncedAt: new Date().toISOString(),
    recordCount: records.length,
  };

  const gtPath = path.resolve(__dirname, '../../datasets/ground_truth/synthetic_metadata.json');
  const gt = JSON.parse(fs.readFileSync(gtPath, 'utf8'));
  const allImages = gt.images as SyntheticImageMeta[];

  const valImages = allImages.filter((i) => i.dataset_split === 'val');
  const testImages = allImages.filter((i) => i.dataset_split === 'test');

  // Calibrate threshold candidates on validation split targeting <= 1% false-alert rate
  const candidates: VerificationThresholds[] = [
    { ...DEFAULT_VERIFICATION_THRESHOLDS, exactNameConfirm: 0.45, exactMfrConfirm: 0.45 },
    DEFAULT_VERIFICATION_THRESHOLDS,
    { ...DEFAULT_VERIFICATION_THRESHOLDS, exactNameConfirm: 0.65, exactMfrConfirm: 0.65, nearMatchComposite: 0.62 },
  ];

  const thresholdSweep = [];
  let chosen = DEFAULT_VERIFICATION_THRESHOLDS;
  let bestValRecall = -1;

  for (const th of candidates) {
    const valRes = await evaluateSplit(valImages, provider, metaSummary, th);
    const far = valRes.confirmed_match_metrics.false_alert_rate;
    const rec = valRes.confirmed_match_metrics.recall;
    thresholdSweep.push({
      thresholds: th,
      val_confirmed_recall: rec,
      val_confirmed_false_alert_rate: far,
      val_combined_recall: valRes.combined_match_and_near_match_metrics.recall,
      val_combined_false_alert_rate: valRes.combined_match_and_near_match_metrics.false_alert_rate,
    });
    if (far <= 0.01 && rec > bestValRecall) {
      bestValRecall = rec;
      chosen = th;
    }
  }

  const testEval = await evaluateSplit(testImages, provider, metaSummary, chosen);

  // Evaluation 4: Measure engine verification speed on 10 real CDSCO batches
  const speedSamples = records.slice(0, 10);
  const speedResults = [];
  for (const rec of speedSamples) {
    const r = await verifyMedicine(
      {
        medicineName: rec.medicineName,
        batchNumber: rec.batchNumber,
        manufacturerName: rec.manufacturerName,
        expiryDate: rec.expiryDate,
        manufacturingDate: rec.manufacturingDate,
        strength: rec.strength,
        dosageForm: rec.dosageForm,
        rawOcrText: '',
        imageQualityStatus: 'GOOD',
      },
      provider,
      metaSummary,
      0
    );
    speedResults.push({
      record_id: rec.recordId,
      batch_number: rec.batchNumber,
      outcome: r.outcome,
      match_time_ms: Number(r.matchTimeMs.toFixed(3)),
    });
  }

  const testingDir = path.resolve(__dirname, '../../testing');
  fs.mkdirSync(testingDir, { recursive: true });
  const outJson = {
    note: 'Evaluated real TypeScript verification engine and field parser against distortion-matched OCR outputs on val/test splits. On-device physical Android ML Kit OCR batch run remains pending physical device connection.',
    calibrated_thresholds: chosen,
    threshold_sweep: thresholdSweep,
    test_evaluation: { ...testEval, rows: undefined },
    speed_benchmark_10_batches: speedResults,
  };
  fs.writeFileSync(path.join(testingDir, 'engine_eval_metrics.json'), JSON.stringify(outJson, null, 2));

  const csvHeader =
    'image_id,split,distortion,expected_class,expected_batch,extracted_batch,outcome,triggered_level,needs_manual_confirmation,match_time_ms\n';
  const csvBody = testEval.rows
    .map((r) =>
      [
        r.image_id,
        r.split,
        r.distortion,
        r.expected_class,
        r.expected_batch,
        r.extracted_batch,
        r.outcome,
        r.triggered_level,
        r.needs_manual_confirmation,
        r.match_time_ms,
      ].join(',')
    )
    .join('\n');
  fs.writeFileSync(path.join(testingDir, 'evaluation_results.csv'), csvHeader + csvBody);

  console.log('Engine evaluation complete:', JSON.stringify(outJson, null, 2));
}

void main();
