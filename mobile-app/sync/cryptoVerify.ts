import * as ed from '@noble/ed25519';
import { sha256, sha512 } from '@noble/hashes/sha2.js';

// Wire synchronous SHA-512 required by @noble/ed25519 v3 in React Native / JS environments
ed.hashes.sha512 = sha512;

export interface SignedDatasetManifest {
  datasetVersion: string;
  createdAt: string;
  recordCount: number;
  schemaVersion: number;
  sourceCoverage: string;
  fileUrl: string;
  sha256: string;
  signingKeyId: string;
  signature: string;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function canonicalManifestString(manifest: SignedDatasetManifest): string {
  const entries = Object.entries(manifest)
    .filter(([k]) => k !== 'signature')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const sortedObj: Record<string, unknown> = {};
  for (const [k, v] of entries) {
    sortedObj[k] = v;
  }
  return JSON.stringify(sortedObj);
}

export function verifyManifestSignature(
  manifest: SignedDatasetManifest,
  publicKeyHex: string
): boolean {
  try {
    if (!publicKeyHex || publicKeyHex.length !== 64) return false;
    if (!manifest.signature || manifest.signature.length !== 128) return false;
    const msgBytes = new TextEncoder().encode(canonicalManifestString(manifest));
    const sigBytes = hexToBytes(manifest.signature);
    const pubBytes = hexToBytes(publicKeyHex);
    return ed.verify(sigBytes, msgBytes, pubBytes);
  } catch {
    return false;
  }
}

export function computeSha256Hex(payload: string): string {
  const bytes = new TextEncoder().encode(payload);
  return bytesToHex(sha256(bytes));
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
