import type { OcrResult } from '../modules/medirecall-ocr/src';
import {
  parseStructuredMedicineFields,
  selectConsensusExtraction,
} from '../ocr/fieldParser';

function makeOcrResult(lines: string[]): OcrResult {
  return {
    text: lines.join('\n'),
    blocks: [
      {
        text: lines.join('\n'),
        frame: { x: 0, y: 0, width: 800, height: 400 },
        lines: lines.map((l, idx) => ({
          text: l,
          confidence: null,
          angle: 0,
          frame: { x: 10, y: 20 + idx * 35, width: 700, height: 28 },
          elements: [],
        })),
      },
    ],
    processingTimeMs: 42,
    script: 'latin',
    engine: 'mlkit-text-recognition-v2-bundled',
  };
}

describe('Structured OCR Field Parser', () => {
  it('extracts medicine, batch, manufacturer, mfg, exp, and avoids confusing MRP/license numbers', () => {
    const ocr = makeOcrResult([
      'Paracetamol Tablets IP 650 mg',
      'M.R.P. Rs. 32.50 Incl. of all taxes',
      'Mfg. Lic. No.: L/2021/456',
      'B.NO.: PCT24034',
      'MFG: Feb-2024   EXP: Jan-2026',
      'Mfg. By: M/s. Vivek Pharmachem (India) Ltd.',
    ]);

    const parsed = parseStructuredMedicineFields(ocr, 'GOOD', []);
    expect(parsed.fields.batchNumber).toBe('PCT24034');
    expect(parsed.fields.medicineName).toContain('Paracetamol');
    expect(parsed.fields.manufacturerName).toContain('Vivek Pharmachem');
    expect(parsed.fields.manufacturingDate).toBe('Feb-2024');
    expect(parsed.fields.expiryDate).toBe('Jan-2026');
    expect(parsed.fields.strength).toBe('650 mg');
    expect(parsed.fields.dosageForm).toBe('Tablet');
  });

  it('handles multiline batch label where batch code is on the next line', () => {
    const ocr = makeOcrResult([
      'Calcium Carbonate 500 mg + VIT D3',
      'BATCH NO.',
      'GTL1317',
      'EXP DATE: 11/2026',
    ]);
    const parsed = parseStructuredMedicineFields(ocr, 'FAIR', ['MODERATE_GLARE']);
    expect(parsed.fields.batchNumber).toBe('GTL1317');
    expect(parsed.fields.expiryDate).toBe('11/2026');
  });

  it('handles empty OCR output gracefully without throwing', () => {
    const ocr = makeOcrResult([]);
    const parsed = parseStructuredMedicineFields(ocr, 'POOR', ['BLURRY_IMAGE']);
    expect(parsed.fields.batchNumber).toBeNull();
    expect(parsed.fields.medicineName).toBeNull();
    expect(parsed.completenessScore).toBe(0);
  });

  it('selects consensus fields across original and preprocessed variants', () => {
    const v1 = parseStructuredMedicineFields(
      makeOcrResult(['Telma 40 Tablets', 'Mfg. By: Glenmark Pharmaceuticals']),
      'FAIR',
      ['MODERATE_GLARE']
    );
    const v2 = parseStructuredMedicineFields(
      makeOcrResult(['Telma 40 Tablets', 'B.NO: 05240226', 'EXP: Jan-2027']),
      'FAIR',
      ['MODERATE_GLARE']
    );
    const v3 = parseStructuredMedicineFields(
      makeOcrResult(['Telma 40 Tablets', 'B.NO: 05240226']),
      'FAIR',
      ['MODERATE_GLARE']
    );

    const consensus = selectConsensusExtraction([v1, v2, v3]);
    expect(consensus.fields.batchNumber).toBe('05240226');
    expect(consensus.fields.manufacturerName).toContain('Glenmark');
    expect(consensus.fields.expiryDate).toBe('Jan-2027');
  });

  it('rejects meaningless fragments and slogans instead of guessing medicine name (abstention rule)', () => {
    const ocr = makeOcrResult([
      'aptive',
      'SYNTHETIC — FOR TESTING ONLY',
      'Keep out of reach of children',
      'Store in a cool dry place',
      'BATCH NO: AZ71034SAFE',
      'EXP: 03/2027',
    ]);
    const parsed = parseStructuredMedicineFields(ocr, 'GOOD', []);
    expect(parsed.fields.batchNumber).toBe('AZ71034SAFE');
    expect(parsed.fields.medicineName).toBeNull();
    expect(parsed.fieldEvidence.batchNumber.reliability).toBe('RELIABLY_DETECTED');
    expect(parsed.fieldEvidence.medicineName.reliability).toBe('NOT_DETECTED');
  });

  it('combines multiline medicine product names and ignores marketed-by lines for manufacturer', () => {
    const ocr = makeOcrResult([
      'Azithromycin Tablets',
      'IP 500 mg',
      'Marketed by: Helios Marketing Division',
      'B.No: AZ9921',
    ]);
    const parsed = parseStructuredMedicineFields(ocr, 'GOOD', []);
    expect(parsed.fields.medicineName).toContain('Azithromycin');
    expect(parsed.fields.batchNumber).toBe('AZ9921');
    expect(parsed.fields.manufacturerName).toBeNull();
  });

  it('preserves OCR ambiguous characters O/0 and punctuation in original extracted batch number', () => {
    const ocr = makeOcrResult([
      'Telmisartan Tablets IP 40 mg',
      'LOT NO: O524-0226',
    ]);
    const parsed = parseStructuredMedicineFields(ocr, 'GOOD', []);
    expect(parsed.fields.batchNumber).toBe('O524-0226');
  });
});
