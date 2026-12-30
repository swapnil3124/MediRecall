import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(6).max(128),
});

export const publicAlertsQuerySchema = z.object({
  search: z.string().max(120).optional(),
  batch: z.string().max(64).optional(),
  category: z.enum(['CENTRAL_NSQ', 'STATE_NSQ', 'SPURIOUS', 'REVISED_NSQ', 'OTHER']).optional(),
  month: z.string().max(16).optional(),
  manufacturer: z.string().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const importRecordsSchema = z.object({
  sourceDocument: z
    .object({
      sourceId: z.string().min(2).max(80),
      title: z.string().min(2).max(300),
      url: z.string().min(4).max(500),
      publicationDate: z.string().nullable().optional(),
      alertCategory: z.string().default('OTHER'),
      sha256: z.string().min(16).max(128),
      pageCount: z.number().int().positive().nullable().optional(),
    })
    .optional(),
  records: z
    .array(
      z.object({
        recordId: z.string().min(2).max(80),
        sourceId: z.string().min(2).max(80),
        medicineName: z.string().nullable().optional(),
        normalizedMedicineName: z.string().nullable().optional(),
        genericName: z.string().nullable().optional(),
        brandName: z.string().nullable().optional(),
        strength: z.string().nullable().optional(),
        dosageForm: z.string().nullable().optional(),
        manufacturerName: z.string().nullable().optional(),
        normalizedManufacturerName: z.string().nullable().optional(),
        manufacturerAddress: z.string().nullable().optional(),
        batchNumber: z.string().nullable().optional(),
        normalizedBatchNumber: z.string().nullable().optional(),
        manufacturingDate: z.string().nullable().optional(),
        normalizedMfgDate: z.string().nullable().optional(),
        expiryDate: z.string().nullable().optional(),
        normalizedExpDate: z.string().nullable().optional(),
        alertCategory: z.enum(['CENTRAL_NSQ', 'STATE_NSQ', 'SPURIOUS', 'REVISED_NSQ', 'OTHER']),
        failureReason: z.string().nullable().optional(),
        testingLab: z.string().nullable().optional(),
        alertPublicationDate: z.string().nullable().optional(),
        sourceDocumentTitle: z.string().min(2),
        sourcePdfUrl: z.string().min(4),
        sourcePageNumber: z.number().int().min(1),
        originalRawRecord: z.record(z.unknown()).optional(),
      })
    )
    .min(1)
    .max(2000),
});

export const updateAlertSchema = z.object({
  medicineName: z.string().nullable().optional(),
  manufacturerName: z.string().nullable().optional(),
  manufacturerAddress: z.string().nullable().optional(),
  batchNumber: z.string().nullable().optional(),
  manufacturingDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
  failureReason: z.string().nullable().optional(),
  testingLab: z.string().nullable().optional(),
  alertCategory: z.enum(['CENTRAL_NSQ', 'STATE_NSQ', 'SPURIOUS', 'REVISED_NSQ', 'OTHER']).optional(),
  reviewStatus: z.enum(['PENDING_REVIEW', 'REJECTED', 'SUPERSEDED']).optional(),
  supersededBy: z.string().nullable().optional(),
  reviewerNotes: z.string().max(1000).nullable().optional(),
});

export const approveAlertSchema = z.object({
  notes: z.string().max(1000).optional(),
});

export const publishDatasetSchema = z.object({
  datasetVersion: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'datasetVersion must follow semver-like X.Y.Z format'),
  notes: z.string().max(500).optional(),
});
