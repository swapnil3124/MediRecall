import { generateEd25519Keypair } from '../services/datasetSigning';

const { privateKeyHex, publicKeyHex } = generateEd25519Keypair();
console.log('Add to backend/.env (KEEP PRIVATE KEY SECRET):');
console.log(`DATASET_SIGNING_PRIVATE_KEY_HEX=${privateKeyHex}`);
console.log('\nAdd to mobile-app/.env or mobile-app/sync/datasetSync.ts:');
console.log(`EXPO_PUBLIC_SIGNING_PUBLIC_KEY_HEX=${publicKeyHex}`);
