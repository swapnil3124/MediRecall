import { findDatabaseCandidates, verifyMedicine } from '../verification/engine';
import {
  compareExpiryDates,
  levenshteinDistance,
  weightedBatchEditDistance,
} from '../verification/similarity';
import {
  AlertRecord,
  CandidateSearchProvider,
  DatasetMetadataSummary,
  ExtractedMedicineFields,
} from '../verification/types';

const SAMPLE_RECORDS: AlertRecord[] = [
  {
    recordId: 'rec_gtl_1317',
    sourceId: 'cdsco_may25',
    medicineName: 'Calcium Carbonate 500 mg + VIT. D3 250 IU Tablets IP (CALXIA-500)',
    normalizedMedicineName: 'CALCIUM CARBONATE 500 MG VIT D3 250 IU TABLETS IP CALXIA 500',
    genericName: null,
    brandName: null,
    strength: '500 mg',
    dosageForm: 'Tablet',
    manufacturerName: 'M/s. Gidsha Pharmaceuticals',
    normalizedManufacturerName: 'M S GIDSHA PHARMACEUTICALS',
    manufacturerAddress: 'Plot No. 611, Mega GIDC, Dahod',
    batchNumber: 'GTL1317',
    normalizedBatchNumber: 'GTL1317',
    alnumBatchNumber: 'GTL1317',
    manufacturingDate: '12/2024',
    normalizedMfgDate: '2024-12',
    expiryDate: '11/2026',
    normalizedExpDate: '2026-11',
    alertCategory: 'CENTRAL_NSQ',
    failureReason: 'Dissolution (for Calcium)',
    testingLab: 'CDL, Kolkata',
    alertPublicationDate: '2025-Jun-20',
    sourceDocumentTitle: 'NSQ ALERT FOR THE MONTH OF MAY-2025',
    sourcePdfUrl: 'https://cdsco.gov.in/test.pdf',
    sourcePageNumber: 1,
    reviewStatus: 'APPROVED',
    recordVersion: 1,
    supersededBy: null,
  },
  {
    recordId: 'rec_leading_zero',
    sourceId: 'cdsco_may25',
    medicineName: 'Telmisartan Tablets I.P. 40mg (Telma 40)',
    normalizedMedicineName: 'TELMISARTAN TABLETS I P 40MG TELMA 40',
    genericName: null,
    brandName: null,
    strength: '40mg',
    dosageForm: 'Tablet',
    manufacturerName: 'M/s. Glenmark Pharmaceuticals',
    normalizedManufacturerName: 'M S GLENMARK PHARMACEUTICALS',
    manufacturerAddress: null,
    batchNumber: '05240226',
    normalizedBatchNumber: '05240226',
    alnumBatchNumber: '05240226',
    manufacturingDate: 'Feb-2024',
    normalizedMfgDate: '2024-02',
    expiryDate: 'Jan-2027',
    normalizedExpDate: '2027-01',
    alertCategory: 'SPURIOUS',
    failureReason: 'Dissolution / Purported Spurious',
    testingLab: 'Drugs Inspector, Bihar',
    alertPublicationDate: '2025-Jun-20',
    sourceDocumentTitle: 'List of Spurious Drugs May-2025',
    sourcePdfUrl: 'https://cdsco.gov.in/spurious.pdf',
    sourcePageNumber: 1,
    reviewStatus: 'APPROVED',
    recordVersion: 1,
    supersededBy: null,
  },
  {
    recordId: 'rec_punct_batch_1',
    sourceId: 'cdsco_apr25',
    medicineName: 'Paracetamol Tablets IP 650 mg',
    normalizedMedicineName: 'PARACETAMOL TABLETS IP 650 MG',
    genericName: null,
    brandName: null,
    strength: '650 mg',
    dosageForm: 'Tablet',
    manufacturerName: 'M/s. Vivek Pharmachem (India) Ltd.',
    normalizedManufacturerName: 'M S VIVEK PHARMACHEM INDIA LTD',
    manufacturerAddress: 'Jaipur',
    batchNumber: 'PCT-24/034',
    normalizedBatchNumber: 'PCT-24/034',
    alnumBatchNumber: 'PCT24034',
    manufacturingDate: 'Feb-24',
    normalizedMfgDate: '2024-02',
    expiryDate: 'Jan-26',
    normalizedExpDate: '2026-01',
    alertCategory: 'STATE_NSQ',
    failureReason: 'Dissolution',
    testingLab: 'Karnataka',
    alertPublicationDate: '2025-May-20',
    sourceDocumentTitle: 'State NSQ Alert April-2025',
    sourcePdfUrl: 'https://cdsco.gov.in/apr25.pdf',
    sourcePageNumber: 1,
    reviewStatus: 'APPROVED',
    recordVersion: 1,
    supersededBy: null,
  },
  {
    recordId: 'rec_dup_batch_a',
    sourceId: 'cdsco_apr25',
    medicineName: 'Amoxicillin Capsules IP 500 mg',
    normalizedMedicineName: 'AMOXICILLIN CAPSULES IP 500 MG',
    genericName: null,
    brandName: null,
    strength: '500 mg',
    dosageForm: 'Capsule',
    manufacturerName: 'M/s. Alpha Bio Ltd.',
    normalizedManufacturerName: 'M S ALPHA BIO LTD',
    manufacturerAddress: null,
    batchNumber: 'AB1024',
    normalizedBatchNumber: 'AB1024',
    alnumBatchNumber: 'AB1024',
    manufacturingDate: '01/2024',
    normalizedMfgDate: '2024-01',
    expiryDate: '12/2025',
    normalizedExpDate: '2025-12',
    alertCategory: 'STATE_NSQ',
    failureReason: 'Assay',
    testingLab: 'RDTL',
    alertPublicationDate: '2025-May-20',
    sourceDocumentTitle: 'State NSQ Alert April-2025',
    sourcePdfUrl: 'https://cdsco.gov.in/apr25.pdf',
    sourcePageNumber: 2,
    reviewStatus: 'APPROVED',
    recordVersion: 1,
    supersededBy: null,
  },
  {
    recordId: 'rec_dup_batch_b',
    sourceId: 'cdsco_apr25',
    medicineName: 'Amoxicillin Capsules IP 500 mg',
    normalizedMedicineName: 'AMOXICILLIN CAPSULES IP 500 MG',
    genericName: null,
    brandName: null,
    strength: '500 mg',
    dosageForm: 'Capsule',
    manufacturerName: 'M/s. Alpha Bio Ltd.',
    normalizedManufacturerName: 'M S ALPHA BIO LTD',
    manufacturerAddress: null,
    batchNumber: 'AB1024',
    normalizedBatchNumber: 'AB1024',
    alnumBatchNumber: 'AB1024',
    manufacturingDate: '01/2024',
    normalizedMfgDate: '2024-01',
    expiryDate: '12/2025',
    normalizedExpDate: '2025-12',
    alertCategory: 'CENTRAL_NSQ',
    failureReason: 'Disintegration',
    testingLab: 'CDL',
    alertPublicationDate: '2025-Jun-20',
    sourceDocumentTitle: 'NSQ Alert May-2025',
    sourcePdfUrl: 'https://cdsco.gov.in/may25.pdf',
    sourcePageNumber: 3,
    reviewStatus: 'APPROVED',
    recordVersion: 1,
    supersededBy: null,
  },
];

const mockProvider: CandidateSearchProvider = {
  async findByExactBatch(normalizedBatch, alnumBatch) {
    return SAMPLE_RECORDS.filter(
      (r) => r.normalizedBatchNumber === normalizedBatch || r.alnumBatchNumber === alnumBatch
    );
  },
  async findFuzzyBatchCandidates(batchVariants, _normalizedBatch, medicineName) {
    const varSet = new Set(batchVariants);
    return SAMPLE_RECORDS.filter((r) => {
      if (r.alnumBatchNumber && varSet.has(r.alnumBatchNumber)) return true;
      if (
        medicineName &&
        r.medicineName &&
        r.medicineName.toLowerCase().includes(medicineName.split(' ')[0].toLowerCase())
      ) {
        return true;
      }
      return false;
    });
  },
};

const META: DatasetMetadataSummary = {
  datasetVersion: '2025.05.1',
  sourceCoverage: '2025-May to 2025-Jun',
  lastSyncedAt: '2025-06-20T00:00:00Z',
  recordCount: SAMPLE_RECORDS.length,
};

function makeFields(overrides: Partial<ExtractedMedicineFields>): ExtractedMedicineFields {
  return {
    medicineName: null,
    batchNumber: null,
    manufacturerName: null,
    expiryDate: null,
    manufacturingDate: null,
    strength: null,
    dosageForm: null,
    rawOcrText: '',
    imageQualityStatus: 'GOOD',
    ...overrides,
  };
}

describe('Multi-Level Verification Engine', () => {
  it('Level 1: confirms MATCH when exact batch and supporting medicine/manufacturer agree', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'GTL1317',
        medicineName: 'Calcium Carbonate 500 mg + VIT D3 Tablets (CALXIA-500)',
        manufacturerName: 'Gidsha Pharmaceuticals',
        expiryDate: '11/2026',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('MATCH');
    expect(res.triggeredLevel).toBe('LEVEL_1_EXACT');
    expect(res.needsManualConfirmation).toBe(false);
    expect(res.primaryCandidate?.record.recordId).toBe('rec_gtl_1317');
  });

  it('preserves leading zeros on exact batch verification', async () => {
    const withoutZero = await verifyMedicine(
      makeFields({
        batchNumber: '5240226',
        medicineName: 'Telmisartan Tablets IP 40mg',
        manufacturerName: 'Glenmark Pharmaceuticals',
      }),
      mockProvider,
      META
    );
    expect(withoutZero.outcome).not.toBe('MATCH');

    const withZero = await verifyMedicine(
      makeFields({
        batchNumber: '05240226',
        medicineName: 'Telmisartan Tablets IP 40mg',
        manufacturerName: 'Glenmark Pharmaceuticals',
      }),
      mockProvider,
      META
    );
    expect(withZero.outcome).toBe('MATCH');
  });

  it('handles meaningful punctuation in batch numbers cleanly', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'PCT-24/034',
        medicineName: 'Paracetamol Tablets IP 650 mg',
        manufacturerName: 'Vivek Pharmachem',
        expiryDate: 'Jan-26',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('MATCH');
  });

  it('never confirms MATCH for an incorrect medicine sharing the same batch number', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'GTL1317',
        medicineName: 'Azithromycin Suspension 200 mg',
        manufacturerName: 'Unrelated Pharma Ltd',
        expiryDate: '08/2028',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NEAR_MATCH');
    expect(res.needsManualConfirmation).toBe(true);
    expect(res.primaryCandidate?.conflictReasons.length).toBeGreaterThan(0);
  });

  it('escalates exact batch with conflicting expiry or manufacturer to NEAR_MATCH', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'GTL1317',
        medicineName: 'Calcium Carbonate 500 mg',
        manufacturerName: 'Different Labs Pvt Ltd',
        expiryDate: '01/2029',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NEAR_MATCH');
    expect(res.needsManualConfirmation).toBe(true);
  });

  it('escalates batch-only scan without medicine/manufacturer identity to NEAR_MATCH', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'GTL1317',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NEAR_MATCH');
    expect(res.needsManualConfirmation).toBe(true);
  });

  it('Level 2: catches OCR confusion pairs (O<->0, I<->1, S<->5) as NEAR_MATCH, never MATCH', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'O524O226', // O instead of 0
        medicineName: 'Telmisartan Tablets IP 40mg (Telma 40)',
        manufacturerName: 'Glenmark Pharmaceuticals',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NEAR_MATCH');
    expect(res.triggeredLevel).toBe('LEVEL_2_FUZZY_CROSS_FIELD');
    expect(res.needsManualConfirmation).toBe(true);
    expect(res.primaryCandidate?.ocrConfusionPairs.length).toBeGreaterThan(0);
  });

  it('escalates multiple indistinct matching candidates to NEAR_MATCH', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'AB1024',
        medicineName: 'Amoxicillin Capsules IP 500 mg',
        manufacturerName: 'Alpha Bio Ltd',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NEAR_MATCH');
    expect(res.candidates.length).toBe(2);
    expect(res.needsManualConfirmation).toBe(true);
  });

  it('Level 3: returns INCOMPLETE (never NOT_LISTED) when batch number is missing', async () => {
    const res = await verifyMedicine(
      makeFields({
        medicineName: 'Paracetamol Tablets IP 650 mg',
        batchNumber: null,
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('INCOMPLETE');
    expect(res.triggeredLevel).toBe('LEVEL_3_MANUAL_CONFIRMATION');
    expect(res.needsManualConfirmation).toBe(true);
  });

  it('returns INCOMPLETE (never NOT_LISTED) when image quality is POOR and no match found', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'XYZ99',
        medicineName: 'Unreadable Pack',
        imageQualityStatus: 'POOR',
        manualCorrected: false,
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('INCOMPLETE');
    expect(res.needsManualConfirmation).toBe(true);
  });

  it('returns NOT_LISTED for same medicine with a genuinely different non-listed batch', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'PCT99881',
        medicineName: 'Paracetamol Tablets IP 650 mg',
        manufacturerName: 'Vivek Pharmachem',
        expiryDate: '05/2028',
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NOT_LISTED');
    expect(res.needsManualConfirmation).toBe(false);
  });

  it('verifies similarity helpers accurately', () => {
    expect(levenshteinDistance('GTL1317', 'GTL1317')).toBe(0);
    const { distance, confusionPairs } = weightedBatchEditDistance('O5240', '05240');
    expect(distance).toBe(0.25);
    expect(confusionPairs).toContain('O<->0');
    expect(compareExpiryDates('11/2026', '2026-11')).toBe(true);
    expect(compareExpiryDates('11/2026', '2028-01')).toBe(false);
  });

  it('never counts database-suggested fields as independent confirmation evidence', async () => {
    const res = await verifyMedicine(
      makeFields({
        batchNumber: 'GTL1317',
        medicineName: 'Calcium Carbonate 500 mg + VIT. D3 250 IU Tablets IP',
        manufacturerName: null,
        dbAssistedFields: ['medicineName'],
      }),
      mockProvider,
      META
    );
    expect(res.outcome).toBe('NEAR_MATCH');
    expect(res.needsManualConfirmation).toBe(true);
    expect(res.manualConfirmationReasons.some((r) => r.toLowerCase().includes('database-suggested'))).toBe(true);
  });

  it('finds database candidates across shared batch numbers without mutating extracted fields', async () => {
    const candidates = await findDatabaseCandidates(
      {
        batchNumber: 'AB1024',
        medicineName: null,
        manufacturerName: null,
        expiryDate: null,
      },
      mockProvider
    );
    expect(candidates.length).toBe(2);
    expect(candidates[0].exactBatchMatch).toBe(true);
  });
});
