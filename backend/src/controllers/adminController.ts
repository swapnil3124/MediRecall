import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AuthenticatedRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { AdminUser } from '../models/AdminUser';
import { AuditLog } from '../models/AuditLog';
import { DatasetVersion } from '../models/DatasetVersion';
import { MedicineAlert } from '../models/MedicineAlert';
import { ReviewRecord } from '../models/ReviewRecord';
import { SourceDocumentModel } from '../models/SourceDocument';
import { recordAuditLog } from '../services/auditService';
import { signDatasetManifest } from '../services/datasetSigning';

function normText(s: string | null | undefined): string | null {
  if (!s) return null;
  const cleaned = s
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || null;
}

function normBatch(s: string | null | undefined): string | null {
  if (!s) return null;
  const cleaned = s.replace(/\s+/g, '').toUpperCase();
  return cleaned || null;
}

export async function adminLogin(req: Request, res: Response): Promise<void> {
  const { email, password } = req.body as { email: string; password: string };
  const admin = await AdminUser.findOne({ email: email.toLowerCase(), isActive: true });
  if (!admin) {
    throw new HttpError(401, 'Invalid email or password');
  }
  const ok = await bcrypt.compare(password, admin.passwordHash);
  if (!ok) {
    throw new HttpError(401, 'Invalid email or password');
  }
  admin.lastLoginAt = new Date();
  await admin.save();

  const token = jwt.sign(
    {
      id: String(admin._id),
      email: admin.email,
      name: admin.name,
      role: admin.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'] }
  );

  await recordAuditLog({
    actorId: String(admin._id),
    actorEmail: admin.email,
    action: 'ADMIN_LOGIN',
    targetType: 'AdminUser',
    targetId: String(admin._id),
    ipAddress: req.ip || null,
  });

  res.json({
    token,
    admin: {
      id: String(admin._id),
      email: admin.email,
      name: admin.name,
      role: admin.role,
    },
  });
}

export async function adminLogout(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (req.admin) {
    await recordAuditLog({
      actorId: req.admin.id,
      actorEmail: req.admin.email,
      action: 'ADMIN_LOGOUT',
      targetType: 'AdminUser',
      targetId: req.admin.id,
      ipAddress: req.ip || null,
    });
  }
  res.json({ ok: true });
}

export async function getAdminDashboardStats(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const [
    totalRecords,
    approvedRecords,
    publishedRecords,
    pendingReviews,
    rejectedRecords,
    nsqCount,
    spuriousCount,
    sourceCount,
    latestDataset,
    monthlyBreakdown,
  ] = await Promise.all([
    MedicineAlert.countDocuments(),
    MedicineAlert.countDocuments({ reviewStatus: 'APPROVED' }),
    MedicineAlert.countDocuments({ reviewStatus: 'APPROVED', isPublished: true }),
    MedicineAlert.countDocuments({ reviewStatus: 'PENDING_REVIEW' }),
    MedicineAlert.countDocuments({ reviewStatus: 'REJECTED' }),
    MedicineAlert.countDocuments({
      alertCategory: { $in: ['CENTRAL_NSQ', 'STATE_NSQ', 'REVISED_NSQ'] },
      reviewStatus: 'APPROVED',
    }),
    MedicineAlert.countDocuments({ alertCategory: 'SPURIOUS', reviewStatus: 'APPROVED' }),
    SourceDocumentModel.countDocuments(),
    DatasetVersion.findOne().sort({ publishedAt: -1 }).lean(),
    MedicineAlert.aggregate([
      { $match: { alertPublicationDate: { $ne: null } } },
      {
        $group: {
          _id: { $substrBytes: ['$alertPublicationDate', 0, 7] },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  res.json({
    totalRecords,
    approvedRecords,
    publishedRecords,
    pendingReviews,
    rejectedRecords,
    nsqCount,
    spuriousCount,
    sourceCount,
    latestDatasetVersion: latestDataset?.datasetVersion || null,
    monthlyTrends: monthlyBreakdown.map((m) => ({ month: m._id, count: m.count })),
  });
}

export async function listAdminReviews(req: AuthenticatedRequest, res: Response): Promise<void> {
  const status = String(req.query.status || 'PENDING_REVIEW');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
  const search = req.query.search ? String(req.query.search).trim() : '';

  const filter: Record<string, unknown> = {};
  if (status !== 'ALL') {
    filter.reviewStatus = status;
  }
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ medicineName: rx }, { batchNumber: rx }, { manufacturerName: rx }];
  }

  const [items, total] = await Promise.all([
    MedicineAlert.find(filter)
      .sort({ createdAt: -1, sourcePageNumber: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    MedicineAlert.countDocuments(filter),
  ]);

  res.json({ page, limit, total, totalPages: Math.ceil(total / limit), items });
}

export async function importAlertRecords(req: AuthenticatedRequest, res: Response): Promise<void> {
  const admin = req.admin!;
  const { sourceDocument, records } = req.body as {
    sourceDocument?: Record<string, unknown>;
    records: Array<Record<string, unknown>>;
  };

  if (sourceDocument) {
    await SourceDocumentModel.findOneAndUpdate(
      { sourceId: String(sourceDocument.sourceId) },
      { ...sourceDocument, extractionStatus: 'IMPORTED' },
      { upsert: true, new: true }
    );
  }

  let inserted = 0;
  let updated = 0;
  for (const r of records) {
    const batch = r.batchNumber ? String(r.batchNumber) : null;
    const normB = normBatch(batch);
    const alnumB = normB ? normB.replace(/[^A-Z0-9]/g, '') : null;

    // Imported records ALWAYS start in PENDING_REVIEW and unpublished
    const existing = await MedicineAlert.findOne({ recordId: String(r.recordId) });
    if (existing) {
      updated++;
    } else {
      await MedicineAlert.create({
        ...r,
        normalizedMedicineName: r.normalizedMedicineName || normText(r.medicineName as string | null),
        normalizedManufacturerName:
          r.normalizedManufacturerName || normText(r.manufacturerName as string | null),
        normalizedBatchNumber: normB,
        alnumBatchNumber: alnumB,
        reviewStatus: 'PENDING_REVIEW',
        isPublished: false,
      });
      inserted++;
    }
  }

  await recordAuditLog({
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'IMPORT_ALERT_RECORDS',
    targetType: 'MedicineAlertBatch',
    targetId: String(sourceDocument?.sourceId || 'manual-import'),
    details: { inserted, skippedExisting: updated, totalSubmitted: records.length },
    ipAddress: req.ip || null,
  });

  res.status(201).json({ inserted, skippedExisting: updated });
}

export async function updateAlertRecord(req: AuthenticatedRequest, res: Response): Promise<void> {
  const admin = req.admin!;
  const id = String(req.params.id);
  const alert = await MedicineAlert.findOne({ recordId: id });
  if (!alert) {
    throw new HttpError(404, 'Alert record not found');
  }

  const updates = req.body as Record<string, unknown>;
  const changedFields: Record<string, { from: unknown; to: unknown }> = {};

  const editableKeys = [
    'medicineName',
    'manufacturerName',
    'manufacturerAddress',
    'batchNumber',
    'manufacturingDate',
    'expiryDate',
    'failureReason',
    'testingLab',
    'alertCategory',
    'reviewStatus',
    'supersededBy',
    'reviewerNotes',
  ];

  for (const key of editableKeys) {
    if (key in updates && updates[key] !== undefined) {
      changedFields[key] = { from: alert.get(key), to: updates[key] };
      alert.set(key, updates[key]);
    }
  }

  if ('medicineName' in updates) {
    alert.normalizedMedicineName = normText(alert.medicineName);
  }
  if ('manufacturerName' in updates) {
    alert.normalizedManufacturerName = normText(alert.manufacturerName);
  }
  if ('batchNumber' in updates) {
    alert.normalizedBatchNumber = normBatch(alert.batchNumber);
    alert.alnumBatchNumber = alert.normalizedBatchNumber
      ? alert.normalizedBatchNumber.replace(/[^A-Z0-9]/g, '')
      : null;
  }
  if (updates.reviewStatus === 'REJECTED' || updates.reviewStatus === 'SUPERSEDED') {
    alert.isPublished = false;
  }
  alert.recordVersion += 1;
  alert.reviewedBy = admin.email;
  alert.reviewedAt = new Date();
  await alert.save();

  const decision =
    updates.reviewStatus === 'REJECTED'
      ? 'REJECTED'
      : updates.reviewStatus === 'SUPERSEDED'
        ? 'SUPERSEDED'
        : 'EDITED';

  await ReviewRecord.create({
    alertRecordId: alert.recordId,
    reviewerId: admin.id,
    reviewerEmail: admin.email,
    decision,
    notes: (updates.reviewerNotes as string | null) || null,
    changedFields,
  });

  await recordAuditLog({
    actorId: admin.id,
    actorEmail: admin.email,
    action: `ALERT_${decision}`,
    targetType: 'MedicineAlert',
    targetId: alert.recordId,
    details: { changedFields },
    ipAddress: req.ip || null,
  });

  res.json(alert);
}

export async function approveAlertRecord(req: AuthenticatedRequest, res: Response): Promise<void> {
  const admin = req.admin!;
  const id = String(req.params.id);
  const alert = await MedicineAlert.findOne({ recordId: id });
  if (!alert) {
    throw new HttpError(404, 'Alert record not found');
  }

  if (!alert.medicineName || !alert.batchNumber) {
    throw new HttpError(400, 'Cannot approve alert record missing medicineName or batchNumber');
  }

  alert.reviewStatus = 'APPROVED';
  alert.reviewedBy = admin.email;
  alert.reviewedAt = new Date();
  if (req.body?.notes) {
    alert.reviewerNotes = String(req.body.notes);
  }
  await alert.save();

  await ReviewRecord.create({
    alertRecordId: alert.recordId,
    reviewerId: admin.id,
    reviewerEmail: admin.email,
    decision: 'APPROVED',
    notes: alert.reviewerNotes,
    changedFields: {},
  });

  await recordAuditLog({
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'ALERT_APPROVED',
    targetType: 'MedicineAlert',
    targetId: alert.recordId,
    details: { batchNumber: alert.batchNumber, medicineName: alert.medicineName },
    ipAddress: req.ip || null,
  });

  res.json(alert);
}

export async function publishDatasetVersion(req: AuthenticatedRequest, res: Response): Promise<void> {
  const admin = req.admin!;
  const { datasetVersion } = req.body as { datasetVersion: string };

  const existing = await DatasetVersion.findOne({ datasetVersion });
  if (existing) {
    throw new HttpError(409, `Dataset version ${datasetVersion} already exists`);
  }

  const approvedRecords = await MedicineAlert.find({
    reviewStatus: 'APPROVED',
    supersededBy: null,
  })
    .select('-originalRawRecord -_id -__v -createdAt -updatedAt')
    .sort({ alertPublicationDate: -1, recordId: 1 })
    .lean();

  if (approvedRecords.length === 0) {
    throw new HttpError(400, 'No approved alert records available to publish');
  }

  const createdAt = new Date().toISOString();
  const bundlePayload = {
    datasetVersion,
    schemaVersion: 1,
    createdAt,
    recordCount: approvedRecords.length,
    records: approvedRecords,
  };

  fs.mkdirSync(env.datasetStorageDir, { recursive: true });
  const bundleFilePath = path.join(env.datasetStorageDir, `dataset_${datasetVersion}.json`);
  const bundleString = JSON.stringify(bundlePayload);
  fs.writeFileSync(bundleFilePath, bundleString, 'utf8');

  const sha256 = crypto.createHash('sha256').update(bundleString, 'utf8').digest('hex');

  const dates = approvedRecords
    .map((r) => r.alertPublicationDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const sourceCoverage =
    dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : 'Official CDSCO Alerts';

  const manifestPayload = {
    datasetVersion,
    createdAt,
    recordCount: approvedRecords.length,
    schemaVersion: 1,
    sourceCoverage,
    fileUrl: `/api/v1/datasets/${datasetVersion}/download`,
    sha256,
    signingKeyId: env.datasetSigningKeyId,
  };

  const { signature } = signDatasetManifest(manifestPayload);

  const versionDoc = await DatasetVersion.create({
    ...manifestPayload,
    bundleFilePath,
    signature,
    publishedBy: admin.email,
    publishedAt: new Date(createdAt),
  });

  await MedicineAlert.updateMany(
    { reviewStatus: 'APPROVED', supersededBy: null },
    { $set: { isPublished: true, publishedVersion: datasetVersion } }
  );

  await recordAuditLog({
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'DATASET_PUBLISHED',
    targetType: 'DatasetVersion',
    targetId: datasetVersion,
    details: { recordCount: approvedRecords.length, sha256 },
    ipAddress: req.ip || null,
  });

  res.status(201).json(versionDoc);
}

export async function listDatasetVersions(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const versions = await DatasetVersion.find().sort({ publishedAt: -1 }).lean();
  res.json({ total: versions.length, items: versions });
}

export async function listAuditLogs(req: AuthenticatedRequest, res: Response): Promise<void> {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ total: logs.length, items: logs });
}

export async function listAdminSources(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const sources = await SourceDocumentModel.find().sort({ publicationDate: -1 }).lean();
  res.json({ total: sources.length, items: sources });
}
