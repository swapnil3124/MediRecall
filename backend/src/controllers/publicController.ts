import { Request, Response } from 'express';
import fs from 'fs';
import mongoose from 'mongoose';
import { DatasetVersion } from '../models/DatasetVersion';
import { MedicineAlert } from '../models/MedicineAlert';
import { SourceDocumentModel } from '../models/SourceDocument';
import { HttpError } from '../middleware/errorHandler';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    service: 'medirecall-api',
    mongodb: dbReady ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
}

export async function listPublicAlerts(req: Request, res: Response): Promise<void> {
  const page = Number(req.query.page || 1);
  const limit = Number(req.query.limit || 25);
  const skip = (page - 1) * limit;

  // Public dataset endpoints expose ONLY approved, published, non-superseded records
  const filter: Record<string, unknown> = {
    reviewStatus: 'APPROVED',
    isPublished: true,
    supersededBy: null,
  };

  if (req.query.category) {
    filter.alertCategory = String(req.query.category);
  }
  if (req.query.month) {
    filter.alertPublicationDate = { $regex: `^${String(req.query.month)}` };
  }
  if (req.query.manufacturer) {
    filter.normalizedManufacturerName = {
      $regex: String(req.query.manufacturer).toUpperCase().replace(/[^A-Z0-9\s]/g, ''),
      $options: 'i',
    };
  }
  if (req.query.batch) {
    const b = String(req.query.batch).replace(/\s+/g, '').toUpperCase();
    filter.$or = [
      { normalizedBatchNumber: b },
      { alnumBatchNumber: b.replace(/[^A-Z0-9]/g, '') },
    ];
  }
  if (req.query.search) {
    const q = String(req.query.search).trim();
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { medicineName: rx },
      { batchNumber: rx },
      { manufacturerName: rx },
      { failureReason: rx },
    ];
  }

  const [items, total] = await Promise.all([
    MedicineAlert.find(filter)
      .select('-originalRawRecord')
      .sort({ alertPublicationDate: -1, medicineName: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    MedicineAlert.countDocuments(filter),
  ]);

  res.json({
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    items,
  });
}

export async function getPublicAlertById(req: Request, res: Response): Promise<void> {
  const alert = await MedicineAlert.findOne({
    recordId: String(req.params.id),
    reviewStatus: 'APPROVED',
    isPublished: true,
  })
    .select('-originalRawRecord')
    .lean();

  if (!alert) {
    throw new HttpError(404, 'Approved medicine alert record not found');
  }
  res.json(alert);
}

export async function listPublicSources(_req: Request, res: Response): Promise<void> {
  const sources = await SourceDocumentModel.find().sort({ publicationDate: -1 }).lean();
  res.json({ total: sources.length, items: sources });
}

export async function getLatestDataset(_req: Request, res: Response): Promise<void> {
  const latest = await DatasetVersion.findOne().sort({ publishedAt: -1 }).lean();
  if (!latest) {
    throw new HttpError(404, 'No published dataset version available yet');
  }
  res.json({
    datasetVersion: latest.datasetVersion,
    createdAt: latest.publishedAt.toISOString(),
    recordCount: latest.recordCount,
    schemaVersion: latest.schemaVersion,
    sourceCoverage: latest.sourceCoverage,
    fileUrl: latest.fileUrl,
    sha256: latest.sha256,
    signingKeyId: latest.signingKeyId,
    signature: latest.signature,
  });
}

export async function getDatasetManifest(req: Request, res: Response): Promise<void> {
  const version = String(req.params.version);
  const doc = await DatasetVersion.findOne({ datasetVersion: version }).lean();
  if (!doc) {
    throw new HttpError(404, `Dataset version ${version} not found`);
  }
  res.json({
    datasetVersion: doc.datasetVersion,
    createdAt: doc.publishedAt.toISOString(),
    recordCount: doc.recordCount,
    schemaVersion: doc.schemaVersion,
    sourceCoverage: doc.sourceCoverage,
    fileUrl: doc.fileUrl,
    sha256: doc.sha256,
    signingKeyId: doc.signingKeyId,
    signature: doc.signature,
  });
}

export async function downloadDatasetBundle(req: Request, res: Response): Promise<void> {
  const version = String(req.params.version);
  const doc = await DatasetVersion.findOne({ datasetVersion: version }).lean();
  if (!doc) {
    throw new HttpError(404, `Dataset version ${version} not found`);
  }
  if (!fs.existsSync(doc.bundleFilePath)) {
    throw new HttpError(500, 'Published dataset bundle file is missing on server');
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('X-Dataset-SHA256', doc.sha256);
  res.sendFile(doc.bundleFilePath);
}
