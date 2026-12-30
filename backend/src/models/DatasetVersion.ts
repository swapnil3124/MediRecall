import mongoose, { Document, Schema } from 'mongoose';

export interface IDatasetVersion extends Document {
  datasetVersion: string;
  schemaVersion: number;
  recordCount: number;
  sourceCoverage: string;
  fileUrl: string;
  bundleFilePath: string;
  sha256: string;
  signingKeyId: string;
  signature: string;
  publishedBy: string;
  publishedAt: Date;
}

const DatasetVersionSchema = new Schema<IDatasetVersion>(
  {
    datasetVersion: { type: String, required: true, unique: true, index: true },
    schemaVersion: { type: Number, required: true, default: 1 },
    recordCount: { type: Number, required: true },
    sourceCoverage: { type: String, required: true },
    fileUrl: { type: String, required: true },
    bundleFilePath: { type: String, required: true },
    sha256: { type: String, required: true },
    signingKeyId: { type: String, required: true },
    signature: { type: String, required: true },
    publishedBy: { type: String, required: true },
    publishedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

export const DatasetVersion = mongoose.model<IDatasetVersion>(
  'DatasetVersion',
  DatasetVersionSchema
);
