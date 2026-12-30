import mongoose, { Document, Schema } from 'mongoose';

export type AlertCategory = 'CENTRAL_NSQ' | 'STATE_NSQ' | 'SPURIOUS' | 'REVISED_NSQ' | 'OTHER';
export type ReviewStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED';

export interface IMedicineAlert extends Document {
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
  originalRawRecord: Record<string, unknown>;
  reviewStatus: ReviewStatus;
  isPublished: boolean;
  publishedVersion: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  reviewerNotes: string | null;
  recordVersion: number;
  supersededBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const MedicineAlertSchema = new Schema<IMedicineAlert>(
  {
    recordId: { type: String, required: true, unique: true, index: true },
    sourceId: { type: String, required: true, index: true },
    medicineName: { type: String, default: null },
    normalizedMedicineName: { type: String, default: null, index: true },
    genericName: { type: String, default: null },
    brandName: { type: String, default: null },
    strength: { type: String, default: null },
    dosageForm: { type: String, default: null },
    manufacturerName: { type: String, default: null },
    normalizedManufacturerName: { type: String, default: null, index: true },
    manufacturerAddress: { type: String, default: null },
    batchNumber: { type: String, default: null, index: true },
    normalizedBatchNumber: { type: String, default: null, index: true },
    alnumBatchNumber: { type: String, default: null, index: true },
    manufacturingDate: { type: String, default: null },
    normalizedMfgDate: { type: String, default: null },
    expiryDate: { type: String, default: null },
    normalizedExpDate: { type: String, default: null },
    alertCategory: {
      type: String,
      enum: ['CENTRAL_NSQ', 'STATE_NSQ', 'SPURIOUS', 'REVISED_NSQ', 'OTHER'],
      required: true,
      index: true,
    },
    failureReason: { type: String, default: null },
    testingLab: { type: String, default: null },
    alertPublicationDate: { type: String, default: null, index: true },
    sourceDocumentTitle: { type: String, required: true },
    sourcePdfUrl: { type: String, required: true },
    sourcePageNumber: { type: Number, required: true, min: 1 },
    originalRawRecord: { type: Schema.Types.Mixed, default: {} },
    reviewStatus: {
      type: String,
      enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED'],
      default: 'PENDING_REVIEW',
      index: true,
    },
    isPublished: { type: Boolean, default: false, index: true },
    publishedVersion: { type: String, default: null },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    reviewerNotes: { type: String, default: null },
    recordVersion: { type: Number, default: 1 },
    supersededBy: { type: String, default: null },
  },
  { timestamps: true }
);

export const MedicineAlert = mongoose.model<IMedicineAlert>('MedicineAlert', MedicineAlertSchema);
