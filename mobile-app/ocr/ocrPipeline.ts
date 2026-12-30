import {
  analyzeAndPreprocessImage,
  cleanupPreprocessedFiles,
  PreprocessOptions,
  PreprocessedResult,
} from '../modules/medirecall-image-prep/src';
import { recognizeImage } from '../modules/medirecall-ocr/src';
import {
  ParsedFieldEvidence,
  parseStructuredMedicineFields,
  selectConsensusExtraction,
} from './fieldParser';

export interface OcrScanOutput {
  consensus: ParsedFieldEvidence;
  preprocessed: PreprocessedResult;
  variantCountRun: number;
  totalOcrTimeMs: number;
  preprocessTimeMs: number;
  tempUrisToCleanup: string[];
}

export async function runOfflineOcrPipeline(
  imageUri: string,
  options?: PreprocessOptions
): Promise<OcrScanOutput> {
  const prep = await analyzeAndPreprocessImage(imageUri, options);

  // Always run OCR on working original + CLAHE enhanced image.
  // Run dot-matrix & adaptive threshold variants as well when quality is FAIR/POOR or batch wasn't found yet.
  const evidences: ParsedFieldEvidence[] = [];
  let totalOcrMs = 0;

  const origOcr = await recognizeImage(prep.workingOriginalUri, 'latin');
  totalOcrMs += origOcr.processingTimeMs;
  evidences.push(
    parseStructuredMedicineFields(origOcr, prep.quality.qualityStatus, prep.quality.warnings)
  );

  const claheOcr = await recognizeImage(prep.variants.claheUri, 'latin');
  totalOcrMs += claheOcr.processingTimeMs;
  evidences.push(
    parseStructuredMedicineFields(claheOcr, prep.quality.qualityStatus, prep.quality.warnings)
  );

  const hasBatchAlready = evidences.some((e) => Boolean(e.fields.batchNumber));
  const hasNameAlready = evidences.some((e) => Boolean(e.fields.medicineName));
  const hasGlareOrLowContrast = prep.quality.warnings.some(
    (w) => w === 'SEVERE_GLARE' || w === 'MODERATE_GLARE' || w === 'LOW_CONTRAST' || w === 'LOW_LIGHTING'
  );

  // Adaptive image-characteristic preprocessing selection:
  // Run dot-matrix enhancement when batch/name is still incomplete or resolution/blur warrants dot reconnection.
  if (!hasBatchAlready || !hasNameAlready || prep.quality.qualityStatus !== 'GOOD') {
    const dotOcr = await recognizeImage(prep.variants.dotMatrixUri, 'latin');
    totalOcrMs += dotOcr.processingTimeMs;
    evidences.push(
      parseStructuredMedicineFields(dotOcr, prep.quality.qualityStatus, prep.quality.warnings)
    );
  }

  // Run adaptive threshold specifically when lighting/glare/contrast issues exist or batch is still missing.
  const hasBatchAfterDot = evidences.some((e) => Boolean(e.fields.batchNumber));
  if (!hasBatchAfterDot || hasGlareOrLowContrast) {
    const adaptOcr = await recognizeImage(prep.variants.adaptiveThresholdUri, 'latin');
    totalOcrMs += adaptOcr.processingTimeMs;
    evidences.push(
      parseStructuredMedicineFields(adaptOcr, prep.quality.qualityStatus, prep.quality.warnings)
    );
  }

  const consensus = selectConsensusExtraction(evidences);

  return {
    consensus,
    preprocessed: prep,
    variantCountRun: evidences.length,
    totalOcrTimeMs: totalOcrMs,
    preprocessTimeMs: prep.processingTimeMs,
    tempUrisToCleanup: [
      prep.workingOriginalUri,
      prep.variants.claheUri,
      prep.variants.dotMatrixUri,
      prep.variants.adaptiveThresholdUri,
    ],
  };
}

export async function disposeOcrTempFiles(uris: string[]): Promise<void> {
  if (uris.length === 0) return;
  try {
    await cleanupPreprocessedFiles(uris);
  } catch {
    // Non-fatal cleanup error
  }
}
