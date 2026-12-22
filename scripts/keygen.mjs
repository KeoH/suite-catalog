// scripts/keygen.mjs
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = new Set(process.argv.slice(2));
const writeDev = args.has('--write-dev');
const force = args.has('--force');

const keysDir = resolve('.keys');
const privPath = resolve(keysDir, 'dev-ed25519.pem');
const pubJsonPath = resolve(keysDir, 'dev-ed25519.pub.json');

if (writeDev && existsSync(privPath) && !force) {
  console.log(`La clave de desarrollo ya existe en ${privPath} (usa --force para sobrescribir).`);
  process.exit(0);
}

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
// SPKI DER for Ed25519 is always 44 bytes: 12-byte header + 32-byte raw public key
const pubRaw = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
const pubArray = [...pubRaw];

if (writeDev) {
  mkdirSync(keysDir, { recursive: true });
  writeFileSync(privPath, privPem, { mode: 0o600 });
  writeFileSync(pubJsonPath, JSON.stringify(pubArray, null, 2) + '\n', { mode: 0o644 });
  console.log(`Par de claves Ed25519 de desarrollo guardado en ${keysDir}/ (gitignored).`);
} else {
  console.log('=== CATALOG_SIGNING_PRIVATE_KEY (Guardar en GitHub Secrets) ===');
  console.log(privPem);
}

console.log('=== CATALOG_PUBLIC_KEY para launcher/src-tauri/src/catalog.rs ===');
console.log(`pub const CATALOG_PUBLIC_KEY: [u8; 32] = [${pubArray.join(', ')}];`);
