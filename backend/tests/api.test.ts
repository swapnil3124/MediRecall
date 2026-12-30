import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { AdminUser } from '../src/models/AdminUser';
import { generateEd25519Keypair } from '../src/services/datasetSigning';

let mongoServer: MongoMemoryServer;
const app = createApp();

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());

  const { privateKeyHex } = generateEd25519Keypair();
  env.datasetSigningPrivateKeyHex = privateKeyHex;
  env.datasetStorageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medirecall-ds-'));

  const passwordHash = await bcrypt.hash('StrongAdminPass2027!', 10);
  await AdminUser.create({
    email: 'admin@teamhelios.test',
    name: 'Test Admin',
    passwordHash,
    role: 'ADMIN',
    isActive: true,
  });
});

afterAll(async () => {
  await mongoose.connection.close();
  await mongoServer.stop();
  fs.rmSync(env.datasetStorageDir, { recursive: true, force: true });
});

describe('MediRecall Backend API Integration Tests', () => {
  let token = '';

  it('GET /api/v1/health returns connected status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.mongodb).toBe('connected');
  });

  it('rejects unauthenticated access to admin endpoints', async () => {
    const res = await request(app).get('/api/v1/admin/reviews');
    expect(res.status).toBe(401);
  });

  it('rejects invalid admin credentials', async () => {
    const res = await request(app).post('/api/v1/admin/login').send({
      email: 'admin@teamhelios.test',
      password: 'WrongPassword123',
    });
    expect(res.status).toBe(401);
  });

  it('authenticates valid admin credentials and returns JWT', async () => {
    const res = await request(app).post('/api/v1/admin/login').send({
      email: 'admin@teamhelios.test',
      password: 'StrongAdminPass2027!',
    });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    token = res.body.token;
  });

  it('imports records into PENDING_REVIEW and keeps them hidden from public /alerts', async () => {
    const importRes = await request(app)
      .post('/api/v1/admin/import')
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceDocument: {
          sourceId: 'cdsco_test_01',
          title: 'Test CDSCO Alert May 2025',
          url: 'https://cdsco.gov.in/test.pdf',
          publicationDate: '2025-06-20',
          alertCategory: 'CENTRAL_NSQ',
          sha256: 'a'.repeat(64),
          pageCount: 2,
        },
        records: [
          {
            recordId: 'rec_approved_01',
            sourceId: 'cdsco_test_01',
            medicineName: 'Paracetamol Tablets IP 650 mg',
            manufacturerName: 'M/s Test Pharma Pvt Ltd',
            batchNumber: 'PCT24034',
            expiryDate: '01/2026',
            alertCategory: 'CENTRAL_NSQ',
            failureReason: 'Dissolution',
            alertPublicationDate: '2025-06-20',
            sourceDocumentTitle: 'Test CDSCO Alert May 2025',
            sourcePdfUrl: 'https://cdsco.gov.in/test.pdf',
            sourcePageNumber: 1,
          },
          {
            recordId: 'rec_rejected_02',
            sourceId: 'cdsco_test_01',
            medicineName: 'Bad OCR Row',
            batchNumber: '0000',
            alertCategory: 'STATE_NSQ',
            sourceDocumentTitle: 'Test CDSCO Alert May 2025',
            sourcePdfUrl: 'https://cdsco.gov.in/test.pdf',
            sourcePageNumber: 2,
          },
        ],
      });

    expect(importRes.status).toBe(201);
    expect(importRes.body.inserted).toBe(2);

    const publicRes = await request(app).get('/api/v1/alerts');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.total).toBe(0);
  });

  it('rejects invalid payloads cleanly via Zod validation', async () => {
    const res = await request(app)
      .post('/api/v1/admin/datasets/publish')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetVersion: 'invalid-version' });
    expect(res.status).toBe(400);
  });

  it('approves one record, rejects another, publishes signed dataset, and exposes only approved records', async () => {
    const approveRes = await request(app)
      .post('/api/v1/admin/alerts/rec_approved_01/approve')
      .set('Authorization', `Bearer ${token}`)
      .send({ notes: 'Verified against official PDF' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.reviewStatus).toBe('APPROVED');

    const rejectRes = await request(app)
      .patch('/api/v1/admin/alerts/rec_rejected_02')
      .set('Authorization', `Bearer ${token}`)
      .send({ reviewStatus: 'REJECTED', reviewerNotes: 'Noise row' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.reviewStatus).toBe('REJECTED');

    const pubRes = await request(app)
      .post('/api/v1/admin/datasets/publish')
      .set('Authorization', `Bearer ${token}`)
      .send({ datasetVersion: '2025.05.1' });
    expect(pubRes.status).toBe(201);
    expect(pubRes.body.recordCount).toBe(1);
    expect(pubRes.body.signature).toHaveLength(128);

    const publicAlerts = await request(app).get('/api/v1/alerts');
    expect(publicAlerts.status).toBe(200);
    expect(publicAlerts.body.total).toBe(1);
    expect(publicAlerts.body.items[0].recordId).toBe('rec_approved_01');

    const latestRes = await request(app).get('/api/v1/datasets/latest');
    expect(latestRes.status).toBe(200);
    expect(latestRes.body.datasetVersion).toBe('2025.05.1');

    const dlRes = await request(app).get('/api/v1/datasets/2025.05.1/download');
    expect(dlRes.status).toBe(200);
    const sha = crypto.createHash('sha256').update(dlRes.text, 'utf8').digest('hex');
    expect(sha).toBe(latestRes.body.sha256);

    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${token}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.total).toBeGreaterThanOrEqual(4);
  });
});
