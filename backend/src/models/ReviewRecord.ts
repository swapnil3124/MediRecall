import mongoose, { Document, Schema } from 'mongoose';

export interface IReviewRecord extends Document {
  alertRecordId: string;
  reviewerId: string;
  reviewerEmail: string;
  decision: 'APPROVED' | 'REJECTED' | 'EDITED' | 'SUPERSEDED';
  notes: string | null;
  changedFields: Record<string, unknown>;
  createdAt: Date;
}

const ReviewRecordSchema = new Schema<IReviewRecord>(
  {
    alertRecordId: { type: String, required: true, index: true },
    reviewerId: { type: String, required: true },
    reviewerEmail: { type: String, required: true },
    decision: {
      type: String,
      enum: ['APPROVED', 'REJECTED', 'EDITED', 'SUPERSEDED'],
      required: true,
    },
    notes: { type: String, default: null },
    changedFields: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const ReviewRecord = mongoose.model<IReviewRecord>('ReviewRecord', ReviewRecordSchema);
