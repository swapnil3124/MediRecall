import Constants from 'expo-constants';
import {
  applyDatasetUpdateAtomically,
  getDatasetMetadata,
} from '../database/db';
import { AlertCategory, AlertRecord } from '../verification/types';
import {
  computeSha256Hex,
  SignedDatasetManifest,
  verifyManifestSignature,
} from './cryptoVerify';

export const BUNDLED_PUBLIC_SIGNING_KEY_HEX =
  process.env.EXPO_PUBLIC_SIGNING_PUBLIC_KEY_HEX ||
  '8b4c92a5d7f3e014c2a69081b7e53f29a4d608c1e3b5f7024968a1c3e5d7b901';

export const SUPPORTED_SCHEMA_VERSION = 1;

export interface SyncStatusResult {
  status:
    | 'UPDATED'
    | 'UP_TO_DATE'
    | 'NO_NETWORK'
    | 'SERVER_UNAVAILABLE'
    | 'INVALID_SIGNATURE'
    | 'CHECKSUM_MISMATCH'
    | 'UNSUPPORTED_SCHEMA'
    | 'VALIDATION_FAILED';
  message: string;
  previousVersion: string;
  newVersion?: string;
  recordCount?: number;
}

export function getApiBaseUrl(): string | null {
  const extraUrl = Constants.expoConfig?.extra?.apiBaseUrl;
  if (typeof extraUrl === 'string' && extraUrl.trim().length > 0) {
    return extraUrl.trim().replace(/\/+$/, '');
  }
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    return 'http://10.0.2.2:4000/api/v1';
  }
  return null;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function validateDownloadedRecords(rawRecords: unknown): AlertRecord[] | null {
  if (!Array.isArray(rawRecords) || rawRecords.length === 0) return null;
  const validated: AlertRecord[] = [];
  for (const item of rawRecords) {
    if (!item || typeof item !== 'object') return null;
    const r = item as Record<string, unknown>;
    if (!r.recordId || !r.sourceDocumentTitle) return null;
    validated.push({
      recordId: String(r.recordId),
      sourceId: String(r.sourceId || ''),
      medicineName: r.medicineName ? String(r.medicineName) : null,
      normalizedMedicineName: r.normalizedMedicineName ? String(r.normalizedMedicineName) : null,
      genericName: r.genericName ? String(r.genericName) : null,
      brandName: r.brandName ? String(r.brandName) : null,
      strength: r.strength ? String(r.strength) : null,
      dosageForm: r.dosageForm ? String(r.dosageForm) : null,
      manufacturerName: r.manufacturerName ? String(r.manufacturerName) : null,
      normalizedManufacturerName: r.normalizedManufacturerName
        ? String(r.normalizedManufacturerName)
        : null,
      manufacturerAddress: r.manufacturerAddress ? String(r.manufacturerAddress) : null,
      batchNumber: r.batchNumber ? String(r.batchNumber) : null,
      normalizedBatchNumber: r.normalizedBatchNumber ? String(r.normalizedBatchNumber) : null,
      alnumBatchNumber: r.alnumBatchNumber ? String(r.alnumBatchNumber) : null,
      manufacturingDate: r.manufacturingDate ? String(r.manufacturingDate) : null,
      normalizedMfgDate: r.normalizedMfgDate ? String(r.normalizedMfgDate) : null,
      expiryDate: r.expiryDate ? String(r.expiryDate) : null,
      normalizedExpDate: r.normalizedExpDate ? String(r.normalizedExpDate) : null,
      alertCategory: String(r.alertCategory || 'OTHER') as AlertCategory,
      failureReason: r.failureReason ? String(r.failureReason) : null,
      testingLab: r.testingLab ? String(r.testingLab) : null,
      alertPublicationDate: r.alertPublicationDate ? String(r.alertPublicationDate) : null,
      sourceDocumentTitle: String(r.sourceDocumentTitle),
      sourcePdfUrl: String(r.sourcePdfUrl || ''),
      sourcePageNumber: Number(r.sourcePageNumber || 1),
      reviewStatus: String(r.reviewStatus || 'APPROVED'),
      recordVersion: Number(r.recordVersion || 1),
      supersededBy: r.supersededBy ? String(r.supersededBy) : null,
    });
  }
  return validated;
}

export async function synchronizeDataset(
  options: {
    publicKeyHex?: string;
    apiBaseUrl?: string;
    onProgress?: (progress: number, stage: string) => void;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<SyncStatusResult> {
  const fetchFn = options.fetchImpl || fetch;
  const resolvedBase = options.apiBaseUrl ? options.apiBaseUrl.trim().replace(/\/+$/, '') : getApiBaseUrl();
  const pubKey = options.publicKeyHex || BUNDLED_PUBLIC_SIGNING_KEY_HEX;
  const currentMeta = await getDatasetMetadata();

  if (!resolvedBase) {
    return {
      status: 'SERVER_UNAVAILABLE',
      message:
        'Remote update server URL is not configured in this standalone offline APK. Offline scanning and verification continue using the bundled CDSCO ledger.',
      previousVersion: currentMeta.datasetVersion,
    };
  }
  const baseUrl = resolvedBase;

  try {
    options.onProgress?.(0.1, 'Checking latest manifest');
    const latestResp = await fetchFn(`${baseUrl}/datasets/latest`, {
      headers: { Accept: 'application/json' },
    });
    if (!latestResp.ok) {
      return {
        status: 'SERVER_UNAVAILABLE',
        message: `Server returned HTTP ${latestResp.status}`,
        previousVersion: currentMeta.datasetVersion,
      };
    }

    const manifest = (await latestResp.json()) as SignedDatasetManifest;

    if (manifest.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
      return {
        status: 'UNSUPPORTED_SCHEMA',
        message: `Dataset schema v${manifest.schemaVersion} requires an app update.`,
        previousVersion: currentMeta.datasetVersion,
      };
    }

    options.onProgress?.(0.25, 'Verifying manifest signature');
    const sigValid = verifyManifestSignature(manifest, pubKey);
    if (!sigValid) {
      return {
        status: 'INVALID_SIGNATURE',
        message: 'Manifest cryptographic signature verification failed. Local dataset preserved.',
        previousVersion: currentMeta.datasetVersion,
      };
    }

    if (compareVersions(manifest.datasetVersion, currentMeta.datasetVersion) <= 0) {
      return {
        status: 'UP_TO_DATE',
        message: `Local database v${currentMeta.datasetVersion} is already up to date.`,
        previousVersion: currentMeta.datasetVersion,
      };
    }

    options.onProgress?.(0.45, 'Downloading signed dataset bundle');
    const downloadUrl = manifest.fileUrl.startsWith('http')
      ? manifest.fileUrl
      : `${baseUrl.replace(/\/api\/v1$/, '')}${manifest.fileUrl}`;

    const bundleResp = await fetchFn(downloadUrl, {
      headers: { Accept: 'application/json' },
    });
    if (!bundleResp.ok) {
      return {
        status: 'SERVER_UNAVAILABLE',
        message: `Bundle download failed with HTTP ${bundleResp.status}.`,
        previousVersion: currentMeta.datasetVersion,
      };
    }

    const bundleText = await bundleResp.text();
    options.onProgress?.(0.7, 'Verifying SHA-256 checksum');
    const computedSha = computeSha256Hex(bundleText);
    if (computedSha.toLowerCase() !== manifest.sha256.toLowerCase()) {
      return {
        status: 'CHECKSUM_MISMATCH',
        message: 'Downloaded dataset checksum mismatch. Existing local database preserved.',
        previousVersion: currentMeta.datasetVersion,
      };
    }

    options.onProgress?.(0.85, 'Validating schema and records');
    const parsed = JSON.parse(bundleText) as { schemaVersion?: number; records?: unknown };
    if ((parsed.schemaVersion ?? manifest.schemaVersion) > SUPPORTED_SCHEMA_VERSION) {
      return {
        status: 'UNSUPPORTED_SCHEMA',
        message: 'Downloaded bundle schema is unsupported.',
        previousVersion: currentMeta.datasetVersion,
      };
    }

    const validRecords = validateDownloadedRecords(parsed.records);
    if (!validRecords) {
      return {
        status: 'VALIDATION_FAILED',
        message: 'Downloaded records failed schema validation. Existing dataset preserved.',
        previousVersion: currentMeta.datasetVersion,
      };
    }

    options.onProgress?.(0.95, 'Applying atomic database update');
    await applyDatasetUpdateAtomically({
      datasetVersion: manifest.datasetVersion,
      sourceCoverage: manifest.sourceCoverage,
      records: validRecords,
    });

    options.onProgress?.(1.0, 'Synchronization complete');
    return {
      status: 'UPDATED',
      message: `Updated to dataset v${manifest.datasetVersion} (${validRecords.length} records).`,
      previousVersion: currentMeta.datasetVersion,
      newVersion: manifest.datasetVersion,
      recordCount: validRecords.length,
    };
  } catch (err) {
    return {
      status: 'SERVER_UNAVAILABLE',
      message: err instanceof Error ? err.message : 'Network or synchronization error.',
      previousVersion: currentMeta.datasetVersion,
    };
  }
}
