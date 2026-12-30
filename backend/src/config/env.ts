import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/medirecall',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  datasetSigningPrivateKeyHex: process.env.DATASET_SIGNING_PRIVATE_KEY_HEX || '',
  datasetSigningKeyId: process.env.DATASET_SIGNING_KEY_ID || 'medirecall-ed25519-v1',
  datasetStorageDir: path.resolve(process.cwd(), process.env.DATASET_STORAGE_DIR || './published_datasets'),
};
