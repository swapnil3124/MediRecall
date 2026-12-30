import mongoose, { Document, Schema } from 'mongoose';

export interface ISourceDocument extends Document {
  sourceId: string;
  title: string;
  url: string;
  publicationDate: string | null;
  alertCategory: string;
  sha256: string;
  pageCount: number | null;
  extractionStatus: string;
  importedAt: Date;
}

const SourceDocumentSchema = new Schema<ISourceDocument>(
  {
    sourceId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    url: { type: String, required: true },
    publicationDate: { type: String, default: null },
    alertCategory: { type: String, default: 'OTHER' },
    sha256: { type: String, required: true },
    pageCount: { type: Number, default: null },
    extractionStatus: { type: String, default: 'IMPORTED' },
    importedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const SourceDocumentModel = mongoose.model<ISourceDocument>(
  'SourceDocument',
  SourceDocumentSchema
);
