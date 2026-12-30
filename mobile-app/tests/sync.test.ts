import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha2.js';
import {
  canonicalManifestString,
  compareVersions,
  computeSha256Hex,
  SignedDatasetManifest,
  verifyManifestSignature,
} from '../sync/cryptoVerify';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiBaseUrl: 'http://localhost:4000/api/v1' } } },
}));

const mockApplyAtomic = jest.fn(async (_arg?: unknown) => {});
jest.mock('../database/db', () => ({
  getDatasetMetadata: jest.fn(async () => ({
    datasetVersion: '2025.05.1',
    sourceCoverage: 'Apr-May 2025',
    lastSyncedAt: '2025-06-20T00:00:00Z',
    recordCount: 406,
  })),
  applyDatasetUpdateAtomically: (arg: unknown) => mockApplyAtomic(arg),
}));

import { synchronizeDataset } from '../sync/datasetSync';

ed.hashes.sha512 = sha512;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

describe('Dataset Sync Cryptographic Verification & Update Flow', () => {
  const privKey = ed.utils.randomSecretKey();
  const pubHex = toHex(ed.getPublicKey(privKey));

  function buildSignedManifestAndBundle(version = '2025.06.1', schemaVersion = 1) {
    const bundle = JSON.stringify({
      datasetVersion: version,
      schemaVersion,
      records: [
        {
          recordId: 'r1',
          sourceId: 's1',
          medicineName: 'Test Med',
          batchNumber: 'B123',
          alertCategory: 'CENTRAL_NSQ',
          sourceDocumentTitle: 'CDSCO June 2025',
          sourcePdfUrl: 'https://cdsco.gov.in/test.pdf',
          sourcePageNumber: 1,
        },
      ],
    });
    const manifest: SignedDatasetManifest = {
      datasetVersion: version,
      createdAt: '2025-07-01T00:00:00Z',
      recordCount: 1,
      schemaVersion,
      sourceCoverage: '2025-06',
      fileUrl: `/api/v1/datasets/${version}/download`,
      sha256: computeSha256Hex(bundle),
      signingKeyId: 'medirecall-ed25519-v1',
      signature: '',
    };
    const msgBytes = new TextEncoder().encode(canonicalManifestString(manifest));
    manifest.signature = toHex(ed.sign(msgBytes, privKey));
    return { manifest, bundle };
  }

  beforeEach(() => {
    mockApplyAtomic.mockClear();
  });

  it('verifies valid Ed25519 manifest signature and rejects tampered manifest or wrong key', () => {
    const { manifest } = buildSignedManifestAndBundle();
    expect(verifyManifestSignature(manifest, pubHex)).toBe(true);

    const tampered = { ...manifest, recordCount: 999 };
    expect(verifyManifestSignature(tampered, pubHex)).toBe(false);

    const wrongPubHex = toHex(ed.getPublicKey(ed.utils.randomSecretKey()));
    expect(verifyManifestSignature(manifest, wrongPubHex)).toBe(false);
  });

  it('compares semver dataset versions accurately', () => {
    expect(compareVersions('2025.06.1', '2025.05.1')).toBe(1);
    expect(compareVersions('2025.05.1', '2025.05.1')).toBe(0);
    expect(compareVersions('2025.04.2', '2025.05.1')).toBe(-1);
  });

  it('applies valid signed update atomically', async () => {
    const { manifest, bundle } = buildSignedManifestAndBundle('2025.06.1', 1);
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => manifest })
      .mockResolvedValueOnce({ ok: true, text: async () => bundle });

    const res = await synchronizeDataset({
      publicKeyHex: pubHex,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.status).toBe('UPDATED');
    expect(res.newVersion).toBe('2025.06.1');
    expect(mockApplyAtomic).toHaveBeenCalledTimes(1);
  });

  it('preserves local database on invalid signature, checksum mismatch, or server failure', async () => {
    const { manifest, bundle } = buildSignedManifestAndBundle('2025.06.1', 1);

    // 1. Invalid signature
    const badSigFetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ...manifest, signature: '0'.repeat(128) }),
    });
    const res1 = await synchronizeDataset({
      publicKeyHex: pubHex,
      fetchImpl: badSigFetch as unknown as typeof fetch,
    });
    expect(res1.status).toBe('INVALID_SIGNATURE');
    expect(mockApplyAtomic).not.toHaveBeenCalled();

    // 2. Corrupted bundle (checksum mismatch)
    const corruptFetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => manifest })
      .mockResolvedValueOnce({ ok: true, text: async () => bundle + 'corrupted' });
    const res2 = await synchronizeDataset({
      publicKeyHex: pubHex,
      fetchImpl: corruptFetch as unknown as typeof fetch,
    });
    expect(res2.status).toBe('CHECKSUM_MISMATCH');
    expect(mockApplyAtomic).not.toHaveBeenCalled();

    // 3. Server unreachable
    const offlineFetch = jest.fn().mockRejectedValueOnce(new Error('Network request failed'));
    const res3 = await synchronizeDataset({
      publicKeyHex: pubHex,
      fetchImpl: offlineFetch as unknown as typeof fetch,
    });
    expect(res3.status).toBe('SERVER_UNAVAILABLE');
    expect(mockApplyAtomic).not.toHaveBeenCalled();
  });

  it('returns SERVER_UNAVAILABLE cleanly without network calls when no remote URL is configured', async () => {
    const ConstantsMod = jest.requireMock('expo-constants').default;
    ConstantsMod.expoConfig.extra.apiBaseUrl = null;
    const mockFetch = jest.fn();
    const res = await synchronizeDataset({
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.status).toBe('SERVER_UNAVAILABLE');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockApplyAtomic).not.toHaveBeenCalled();
    ConstantsMod.expoConfig.extra.apiBaseUrl = 'http://localhost:4000/api/v1';
  });
});
