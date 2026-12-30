import crypto from 'crypto';
import { env } from '../config/env';

// Standard ASN.1 DER prefixes for raw 32-byte Ed25519 keys (RFC 8410)
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

export interface ManifestPayload {
  datasetVersion: string;
  createdAt: string;
  recordCount: number;
  schemaVersion: number;
  sourceCoverage: string;
  fileUrl: string;
  sha256: string;
  signingKeyId: string;
}

export function canonicalManifestBytes(manifest: ManifestPayload): Buffer {
  const sortedEntries = Object.entries(manifest).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0
  );
  const obj: Record<string, unknown> = {};
  for (const [k, v] of sortedEntries) {
    obj[k] = v;
  }
  return Buffer.from(JSON.stringify(obj), 'utf8');
}

function privateKeyFromRawHex(privHex: string): crypto.KeyObject {
  const raw = Buffer.from(privHex.trim(), 'hex');
  if (raw.length !== 32) {
    throw new Error('Expected 32-byte hex Ed25519 private key');
  }
  return crypto.createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, raw]),
    format: 'der',
    type: 'pkcs8',
  });
}

function publicKeyFromRawHex(pubHex: string): crypto.KeyObject {
  const raw = Buffer.from(pubHex.trim(), 'hex');
  if (raw.length !== 32) {
    throw new Error('Expected 32-byte hex Ed25519 public key');
  }
  return crypto.createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, raw]),
    format: 'der',
    type: 'spki',
  });
}

export function signDatasetManifest(
  manifest: ManifestPayload,
  overridePrivateKeyHex?: string
): { signature: string; publicKeyHex: string } {
  const privHex = overridePrivateKeyHex || env.datasetSigningPrivateKeyHex;
  if (!privHex || privHex.length !== 64) {
    throw new Error(
      'DATASET_SIGNING_PRIVATE_KEY_HEX is not configured (expected 64-char hex Ed25519 private key).'
    );
  }
  const privKey = privateKeyFromRawHex(privHex);
  const pubKey = crypto.createPublicKey(privKey);
  const pubDer = pubKey.export({ format: 'der', type: 'spki' });
  const rawPub = pubDer.subarray(pubDer.length - 32);

  const msg = canonicalManifestBytes(manifest);
  const sig = crypto.sign(null, msg, privKey);

  return {
    signature: sig.toString('hex'),
    publicKeyHex: rawPub.toString('hex'),
  };
}

export function verifyDatasetManifestSignature(
  manifest: ManifestPayload,
  signatureHex: string,
  publicKeyHex: string
): boolean {
  try {
    const pubKey = publicKeyFromRawHex(publicKeyHex);
    const msg = canonicalManifestBytes(manifest);
    const sig = Buffer.from(signatureHex, 'hex');
    return crypto.verify(null, msg, pubKey, sig);
  } catch {
    return false;
  }
}

export function generateEd25519Keypair(): { privateKeyHex: string; publicKeyHex: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const privDer = privateKey.export({ format: 'der', type: 'pkcs8' });
  const pubDer = publicKey.export({ format: 'der', type: 'spki' });
  return {
    privateKeyHex: privDer.subarray(privDer.length - 32).toString('hex'),
    publicKeyHex: pubDer.subarray(pubDer.length - 32).toString('hex'),
  };
}
