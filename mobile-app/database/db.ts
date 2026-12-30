import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import {
  AlertCategory,
  AlertRecord,
  CandidateSearchProvider,
  DatasetMetadataSummary,
} from '../verification/types';
import { normalizeEntityName } from '../verification/similarity';

const DB_NAME = 'medirecall.db';

export interface ScanHistoryEntry {
  id: number;
  scanUuid: string;
  scannedAt: string;
  medicineName: string | null;
  batchNumber: string | null;
  manufacturerName: string | null;
  expiryDate: string | null;
  verificationOutcome: string;
  matchedRecordId: string | null;
  datasetVersion: string;
  ocrTimeMs: number;
  matchTimeMs: number;
  totalTimeMs: number;
  rawOcrText: string | null;
  manualCorrected: boolean;
}

export interface QuarantineLogEntry {
  id: number;
  logUuid: string;
  createdAt: string;
  medicineName: string;
  batchNumber: string;
  manufacturerName: string | null;
  quantity: string | null;
  reason: string;
  reviewStatus: string;
  notes: string | null;
  linkedAlertRecordId: string | null;
}

export interface AlertFilterOptions {
  search?: string;
  category?: AlertCategory | 'ALL';
  month?: string;
  manufacturer?: string;
  limit?: number;
  offset?: number;
}

export interface SourceDocumentSummary {
  sourceId: string;
  title: string;
  url: string;
  publicationDate: string | null;
  alertCategory: AlertCategory;
  sha256: string;
  pageCount: number | null;
}

const USER_TABLES_DDL = `
CREATE TABLE IF NOT EXISTS dataset_metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_documents (
  source_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  publication_date TEXT,
  alert_category TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  page_count INTEGER
);

CREATE TABLE IF NOT EXISTS medicine_alerts (
  record_id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  medicine_name TEXT,
  normalized_medicine_name TEXT,
  generic_name TEXT,
  brand_name TEXT,
  strength TEXT,
  dosage_form TEXT,
  manufacturer_name TEXT,
  normalized_manufacturer_name TEXT,
  manufacturer_address TEXT,
  batch_number TEXT,
  normalized_batch_number TEXT,
  alnum_batch_number TEXT,
  manufacturing_date TEXT,
  normalized_mfg_date TEXT,
  expiry_date TEXT,
  normalized_exp_date TEXT,
  alert_category TEXT NOT NULL,
  failure_reason TEXT,
  testing_lab TEXT,
  alert_publication_date TEXT,
  source_document_title TEXT NOT NULL,
  source_pdf_url TEXT NOT NULL,
  source_page_number INTEGER NOT NULL,
  review_status TEXT NOT NULL,
  record_version INTEGER NOT NULL DEFAULT 1,
  superseded_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_alerts_batch_number ON medicine_alerts(batch_number);
CREATE INDEX IF NOT EXISTS idx_alerts_norm_batch ON medicine_alerts(normalized_batch_number);
CREATE INDEX IF NOT EXISTS idx_alerts_alnum_batch ON medicine_alerts(alnum_batch_number);
CREATE INDEX IF NOT EXISTS idx_alerts_med_name ON medicine_alerts(normalized_medicine_name);
CREATE INDEX IF NOT EXISTS idx_alerts_mfr_name ON medicine_alerts(normalized_manufacturer_name);
CREATE INDEX IF NOT EXISTS idx_alerts_category ON medicine_alerts(alert_category);
CREATE INDEX IF NOT EXISTS idx_alerts_pub_date ON medicine_alerts(alert_publication_date);

CREATE TABLE IF NOT EXISTS scan_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_uuid TEXT NOT NULL UNIQUE,
  scanned_at TEXT NOT NULL,
  medicine_name TEXT,
  batch_number TEXT,
  manufacturer_name TEXT,
  expiry_date TEXT,
  verification_outcome TEXT NOT NULL,
  matched_record_id TEXT,
  dataset_version TEXT NOT NULL,
  ocr_time_ms REAL NOT NULL DEFAULT 0,
  match_time_ms REAL NOT NULL DEFAULT 0,
  total_time_ms REAL NOT NULL DEFAULT 0,
  raw_ocr_text TEXT,
  manual_corrected INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quarantine_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_uuid TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  medicine_name TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  manufacturer_name TEXT,
  quantity TEXT,
  reason TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'HELD_FOR_REVIEW',
  notes TEXT,
  linked_alert_record_id TEXT
);
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

const BUNDLED_SEED_STAMP_KEY = 'bundled_seed_stamp';
// Update when medirecall_seed.db is rebuilt so existing installs upgrade the bundled ledger without losing history/quarantine logs.
const CURRENT_BUNDLED_SEED_STAMP = '2025.05.2';

async function ensureSeedDatabaseCopied(): Promise<void> {
  const sqliteDir = new Directory(Paths.document, 'SQLite');
  if (!sqliteDir.exists) {
    sqliteDir.create({ intermediates: true, idempotent: true });
  }
  const targetDbFile = new File(sqliteDir, DB_NAME);
  if (targetDbFile.exists && targetDbFile.size > 4096) {
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const asset = Asset.fromModule(require('../assets/db/medirecall_seed.db'));
    await asset.downloadAsync();
    if (asset.localUri) {
      const sourceFile = new File(asset.localUri);
      if (targetDbFile.exists) {
        targetDbFile.delete();
      }
      sourceFile.copy(targetDbFile);
    }
  } catch (err) {
    console.warn('Could not copy bundled seed DB; initializing empty schema:', err);
  }
}

async function refreshBundledSeedIfNeeded(db: SQLite.SQLiteDatabase): Promise<void> {
  try {
    const stampRow = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM user_preferences WHERE key = ?',
      [BUNDLED_SEED_STAMP_KEY]
    );
    const metaRows = await db.getAllAsync<{ key: string; value: string }>(
      'SELECT key, value FROM dataset_metadata WHERE key IN (?, ?)',
      ['dataset_version', 'last_synced_at']
    );
    const metaMap = new Map(metaRows.map((r) => [r.key, r.value]));
    const currentVersion = metaMap.get('dataset_version') || '';
    const lastSyncedAt = metaMap.get('last_synced_at') || '';

    // Do not overwrite if already upgraded to this bundled seed or synced remotely to a newer version
    if (
      stampRow?.value === CURRENT_BUNDLED_SEED_STAMP ||
      (lastSyncedAt && !lastSyncedAt.startsWith('Bundled') && currentVersion >= CURRENT_BUNDLED_SEED_STAMP)
    ) {
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const asset = Asset.fromModule(require('../assets/db/medirecall_seed.db'));
    await asset.downloadAsync();
    if (!asset.localUri) return;

    const sqliteDir = new Directory(Paths.document, 'SQLite');
    const seedTmpFile = new File(sqliteDir, 'medirecall_seed_upgrade.db');
    if (seedTmpFile.exists) seedTmpFile.delete();
    new File(asset.localUri).copy(seedTmpFile);

    const seedPath = seedTmpFile.uri.replace(/^file:\/\//, '');
    await db.execAsync(`ATTACH DATABASE '${seedPath.replace(/'/g, "''")}' AS seed_db;`);
    try {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM medicine_alerts');
        await db.runAsync('INSERT INTO medicine_alerts SELECT * FROM seed_db.medicine_alerts');
        await db.runAsync('DELETE FROM source_documents');
        await db.runAsync('INSERT INTO source_documents SELECT * FROM seed_db.source_documents');
        await db.runAsync('DELETE FROM dataset_metadata');
        await db.runAsync('INSERT INTO dataset_metadata SELECT * FROM seed_db.dataset_metadata');
        await db.runAsync('INSERT OR REPLACE INTO user_preferences (key, value) VALUES (?, ?)', [
          BUNDLED_SEED_STAMP_KEY,
          CURRENT_BUNDLED_SEED_STAMP,
        ]);
      });
    } finally {
      await db.execAsync('DETACH DATABASE seed_db;');
      if (seedTmpFile.exists) seedTmpFile.delete();
    }
  } catch (err) {
    console.warn('Non-fatal bundled seed refresh check skipped:', err);
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      await ensureSeedDatabaseCopied();
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await db.execAsync(USER_TABLES_DDL);
      await refreshBundledSeedIfNeeded(db);
      return db;
    })();
  }
  return dbPromise;
}

function mapAlertRow(row: Record<string, unknown>): AlertRecord {
  return {
    recordId: String(row.record_id),
    sourceId: String(row.source_id),
    medicineName: row.medicine_name ? String(row.medicine_name) : null,
    normalizedMedicineName: row.normalized_medicine_name ? String(row.normalized_medicine_name) : null,
    genericName: row.generic_name ? String(row.generic_name) : null,
    brandName: row.brand_name ? String(row.brand_name) : null,
    strength: row.strength ? String(row.strength) : null,
    dosageForm: row.dosage_form ? String(row.dosage_form) : null,
    manufacturerName: row.manufacturer_name ? String(row.manufacturer_name) : null,
    normalizedManufacturerName: row.normalized_manufacturer_name
      ? String(row.normalized_manufacturer_name)
      : null,
    manufacturerAddress: row.manufacturer_address ? String(row.manufacturer_address) : null,
    batchNumber: row.batch_number ? String(row.batch_number) : null,
    normalizedBatchNumber: row.normalized_batch_number ? String(row.normalized_batch_number) : null,
    alnumBatchNumber: row.alnum_batch_number ? String(row.alnum_batch_number) : null,
    manufacturingDate: row.manufacturing_date ? String(row.manufacturing_date) : null,
    normalizedMfgDate: row.normalized_mfg_date ? String(row.normalized_mfg_date) : null,
    expiryDate: row.expiry_date ? String(row.expiry_date) : null,
    normalizedExpDate: row.normalized_exp_date ? String(row.normalized_exp_date) : null,
    alertCategory: String(row.alert_category || 'OTHER') as AlertCategory,
    failureReason: row.failure_reason ? String(row.failure_reason) : null,
    testingLab: row.testing_lab ? String(row.testing_lab) : null,
    alertPublicationDate: row.alert_publication_date ? String(row.alert_publication_date) : null,
    sourceDocumentTitle: String(row.source_document_title || ''),
    sourcePdfUrl: String(row.source_pdf_url || ''),
    sourcePageNumber: Number(row.source_page_number || 1),
    reviewStatus: String(row.review_status || 'APPROVED'),
    recordVersion: Number(row.record_version || 1),
    supersededBy: row.superseded_by ? String(row.superseded_by) : null,
  };
}

export const sqliteCandidateProvider: CandidateSearchProvider = {
  async findByExactBatch(normalizedBatch: string, alnumBatch: string): Promise<AlertRecord[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<Record<string, unknown>>(
      `SELECT * FROM medicine_alerts
       WHERE (normalized_batch_number = ? OR alnum_batch_number = ?)
         AND (superseded_by IS NULL OR superseded_by = '')`,
      [normalizedBatch, alnumBatch]
    );
    return rows.map(mapAlertRow);
  },

  async findFuzzyBatchCandidates(
    batchVariants: string[],
    normalizedBatch: string,
    medicineName: string | null
  ): Promise<AlertRecord[]> {
    const db = await getDatabase();
    const candidatesById = new Map<string, AlertRecord>();

    if (batchVariants.length > 0) {
      const placeholders = batchVariants.map(() => '?').join(',');
      const variantRows = await db.getAllAsync<Record<string, unknown>>(
        `SELECT * FROM medicine_alerts
         WHERE alnum_batch_number IN (${placeholders})
           AND (superseded_by IS NULL OR superseded_by = '')
         LIMIT 50`,
        batchVariants
      );
      for (const r of variantRows) {
        const mapped = mapAlertRow(r);
        candidatesById.set(mapped.recordId, mapped);
      }
    }

    const alnum = normalizedBatch.replace(/[^A-Z0-9]/g, '');
    if (alnum.length >= 3) {
      const prefix = alnum.slice(0, 2) + '%';
      const suffix = '%' + alnum.slice(-2);
      const likeRows = await db.getAllAsync<Record<string, unknown>>(
        `SELECT * FROM medicine_alerts
         WHERE (alnum_batch_number LIKE ? OR alnum_batch_number LIKE ?)
           AND (superseded_by IS NULL OR superseded_by = '')
         LIMIT 80`,
        [prefix, suffix]
      );
      for (const r of likeRows) {
        const mapped = mapAlertRow(r);
        candidatesById.set(mapped.recordId, mapped);
      }
    }

    const normName = normalizeEntityName(medicineName);
    if (normName.length >= 4) {
      const firstToken = normName.split(' ')[0];
      if (firstToken && firstToken.length >= 3) {
        const nameRows = await db.getAllAsync<Record<string, unknown>>(
          `SELECT * FROM medicine_alerts
           WHERE normalized_medicine_name LIKE ?
             AND (superseded_by IS NULL OR superseded_by = '')
           LIMIT 40`,
          [`%${firstToken}%`]
        );
        for (const r of nameRows) {
          const mapped = mapAlertRow(r);
          candidatesById.set(mapped.recordId, mapped);
        }
      }
    }

    return Array.from(candidatesById.values());
  },
};

export async function getDatasetMetadata(): Promise<DatasetMetadataSummary> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM dataset_metadata'
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const countRow = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM medicine_alerts'
  );
  return {
    datasetVersion: map.get('dataset_version') || '0.0.0',
    sourceCoverage: map.get('source_coverage') || 'Local Bundled Ledger',
    lastSyncedAt: map.get('last_synced_at') || map.get('created_at') || 'Bundled at build',
    recordCount: countRow?.cnt ?? Number(map.get('record_count') || 0),
  };
}

export async function listAlerts(options: AlertFilterOptions = {}): Promise<{
  items: AlertRecord[];
  total: number;
}> {
  const db = await getDatabase();
  const clauses: string[] = ["(superseded_by IS NULL OR superseded_by = '')"];
  const params: (string | number)[] = [];

  if (options.category && options.category !== 'ALL') {
    clauses.push('alert_category = ?');
    params.push(options.category);
  }
  if (options.month) {
    clauses.push('alert_publication_date LIKE ?');
    params.push(`${options.month}%`);
  }
  if (options.manufacturer) {
    clauses.push('normalized_manufacturer_name LIKE ?');
    params.push(`%${normalizeEntityName(options.manufacturer)}%`);
  }
  if (options.search && options.search.trim()) {
    const q = `%${options.search.trim().toUpperCase()}%`;
    clauses.push(
      '(UPPER(medicine_name) LIKE ? OR UPPER(batch_number) LIKE ? OR UPPER(manufacturer_name) LIKE ? OR UPPER(failure_reason) LIKE ?)'
    );
    params.push(q, q, q, q);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const countRow = await db.getFirstAsync<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM medicine_alerts ${whereSql}`,
    params
  );

  const limit = options.limit ?? 30;
  const offset = options.offset ?? 0;
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM medicine_alerts ${whereSql}
     ORDER BY alert_publication_date DESC, medicine_name ASC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    items: rows.map(mapAlertRow),
    total: countRow?.cnt ?? 0,
  };
}

export async function getAlertById(recordId: string): Promise<AlertRecord | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<Record<string, unknown>>(
    'SELECT * FROM medicine_alerts WHERE record_id = ?',
    [recordId]
  );
  return row ? mapAlertRow(row) : null;
}

export async function listSourceDocuments(): Promise<SourceDocumentSummary[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM source_documents ORDER BY publication_date DESC, title ASC'
  );
  return rows.map((r) => ({
    sourceId: String(r.source_id),
    title: String(r.title),
    url: String(r.url),
    publicationDate: r.publication_date ? String(r.publication_date) : null,
    alertCategory: String(r.alert_category || 'OTHER') as AlertCategory,
    sha256: String(r.sha256 || ''),
    pageCount: r.page_count !== null && r.page_count !== undefined ? Number(r.page_count) : null,
  }));
}

export async function saveScanHistory(entry: Omit<ScanHistoryEntry, 'id'>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO scan_history (
      scan_uuid, scanned_at, medicine_name, batch_number, manufacturer_name, expiry_date,
      verification_outcome, matched_record_id, dataset_version,
      ocr_time_ms, match_time_ms, total_time_ms, raw_ocr_text, manual_corrected
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.scanUuid,
      entry.scannedAt,
      entry.medicineName,
      entry.batchNumber,
      entry.manufacturerName,
      entry.expiryDate,
      entry.verificationOutcome,
      entry.matchedRecordId,
      entry.datasetVersion,
      entry.ocrTimeMs,
      entry.matchTimeMs,
      entry.totalTimeMs,
      entry.rawOcrText,
      entry.manualCorrected ? 1 : 0,
    ]
  );
}

export async function listScanHistory(search = '', outcomeFilter = 'ALL'): Promise<ScanHistoryEntry[]> {
  const db = await getDatabase();
  const clauses: string[] = [];
  const params: string[] = [];
  if (outcomeFilter !== 'ALL') {
    clauses.push('verification_outcome = ?');
    params.push(outcomeFilter);
  }
  if (search.trim()) {
    const q = `%${search.trim().toUpperCase()}%`;
    clauses.push('(UPPER(medicine_name) LIKE ? OR UPPER(batch_number) LIKE ? OR UPPER(manufacturer_name) LIKE ?)');
    params.push(q, q, q);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.getAllAsync<Record<string, unknown>>(
    `SELECT * FROM scan_history ${where} ORDER BY scanned_at DESC LIMIT 200`,
    params
  );
  return rows.map((r) => ({
    id: Number(r.id),
    scanUuid: String(r.scan_uuid),
    scannedAt: String(r.scanned_at),
    medicineName: r.medicine_name ? String(r.medicine_name) : null,
    batchNumber: r.batch_number ? String(r.batch_number) : null,
    manufacturerName: r.manufacturer_name ? String(r.manufacturer_name) : null,
    expiryDate: r.expiry_date ? String(r.expiry_date) : null,
    verificationOutcome: String(r.verification_outcome),
    matchedRecordId: r.matched_record_id ? String(r.matched_record_id) : null,
    datasetVersion: String(r.dataset_version),
    ocrTimeMs: Number(r.ocr_time_ms || 0),
    matchTimeMs: Number(r.match_time_ms || 0),
    totalTimeMs: Number(r.total_time_ms || 0),
    rawOcrText: r.raw_ocr_text ? String(r.raw_ocr_text) : null,
    manualCorrected: Number(r.manual_corrected || 0) === 1,
  }));
}

export async function deleteScanHistoryItem(scanUuid: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM scan_history WHERE scan_uuid = ?', [scanUuid]);
}

export async function clearAllScanHistory(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM scan_history');
}

export async function addQuarantineLog(entry: Omit<QuarantineLogEntry, 'id'>): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO quarantine_logs (
      log_uuid, created_at, medicine_name, batch_number, manufacturer_name,
      quantity, reason, review_status, notes, linked_alert_record_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.logUuid,
      entry.createdAt,
      entry.medicineName,
      entry.batchNumber,
      entry.manufacturerName,
      entry.quantity,
      entry.reason,
      entry.reviewStatus,
      entry.notes,
      entry.linkedAlertRecordId,
    ]
  );
}

export async function listQuarantineLogs(): Promise<QuarantineLogEntry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM quarantine_logs ORDER BY created_at DESC'
  );
  return rows.map((r) => ({
    id: Number(r.id),
    logUuid: String(r.log_uuid),
    createdAt: String(r.created_at),
    medicineName: String(r.medicine_name),
    batchNumber: String(r.batch_number),
    manufacturerName: r.manufacturer_name ? String(r.manufacturer_name) : null,
    quantity: r.quantity ? String(r.quantity) : null,
    reason: String(r.reason),
    reviewStatus: String(r.review_status),
    notes: r.notes ? String(r.notes) : null,
    linkedAlertRecordId: r.linked_alert_record_id ? String(r.linked_alert_record_id) : null,
  }));
}

export async function updateQuarantineLogStatus(logUuid: string, status: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE quarantine_logs SET review_status = ? WHERE log_uuid = ?', [
    status,
    logUuid,
  ]);
}

export async function deleteQuarantineLog(logUuid: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM quarantine_logs WHERE log_uuid = ?', [logUuid]);
}

export async function getAllPreferences(): Promise<Record<string, string>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM user_preferences'
  );
  const res: Record<string, string> = {};
  for (const r of rows) res[r.key] = r.value;
  return res;
}

export async function setPreference(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT OR REPLACE INTO user_preferences (key, value) VALUES (?, ?)', [
    key,
    value,
  ]);
}

/**
 * Atomically replaces medicine_alerts and dataset_metadata inside a transaction
 * while preserving user-generated scan_history, quarantine_logs, and user_preferences.
 */
export async function applyDatasetUpdateAtomically(params: {
  datasetVersion: string;
  sourceCoverage: string;
  records: AlertRecord[];
}): Promise<void> {
  const db = await getDatabase();
  const nowIso = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM medicine_alerts');

    const stmt = await db.prepareAsync(`
      INSERT OR REPLACE INTO medicine_alerts (
        record_id, source_id, medicine_name, normalized_medicine_name,
        generic_name, brand_name, strength, dosage_form,
        manufacturer_name, normalized_manufacturer_name, manufacturer_address,
        batch_number, normalized_batch_number, alnum_batch_number,
        manufacturing_date, normalized_mfg_date, expiry_date, normalized_exp_date,
        alert_category, failure_reason, testing_lab, alert_publication_date,
        source_document_title, source_pdf_url, source_page_number,
        review_status, record_version, superseded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    try {
      for (const r of params.records) {
        const alnum = (r.normalizedBatchNumber || r.batchNumber || '')
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '');
        await stmt.executeAsync([
          r.recordId,
          r.sourceId,
          r.medicineName,
          r.normalizedMedicineName,
          r.genericName,
          r.brandName,
          r.strength,
          r.dosageForm,
          r.manufacturerName,
          r.normalizedManufacturerName,
          r.manufacturerAddress,
          r.batchNumber,
          r.normalizedBatchNumber,
          alnum || null,
          r.manufacturingDate,
          r.normalizedMfgDate,
          r.expiryDate,
          r.normalizedExpDate,
          r.alertCategory,
          r.failureReason,
          r.testingLab,
          r.alertPublicationDate,
          r.sourceDocumentTitle,
          r.sourcePdfUrl,
          r.sourcePageNumber,
          r.reviewStatus,
          r.recordVersion,
          r.supersededBy,
        ]);
      }
    } finally {
      await stmt.finalizeAsync();
    }

    const metaEntries: Array<[string, string]> = [
      ['dataset_version', params.datasetVersion],
      ['source_coverage', params.sourceCoverage],
      ['record_count', String(params.records.length)],
      ['last_synced_at', nowIso],
    ];
    for (const [k, v] of metaEntries) {
      await db.runAsync('INSERT OR REPLACE INTO dataset_metadata (key, value) VALUES (?, ?)', [
        k,
        v,
      ]);
    }
  });
}
