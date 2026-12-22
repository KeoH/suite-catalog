// scripts/verify-catalog.mjs
import { createPublicKey, verify } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CATALOG_PATH = resolve('public/catalog.json');
const SIG_PATH = resolve('public/catalog.json.sig');
const PUB_JSON_PATH = process.env.CATALOG_PUBKEY_JSON || resolve('.keys/dev-ed25519.pub.json');

if (!existsSync(CATALOG_PATH) || !existsSync(SIG_PATH)) {
  console.error('Faltan public/catalog.json o public/catalog.json.sig');
  process.exit(1);
}

if (!existsSync(PUB_JSON_PATH)) {
  console.error(`Falta la clave pública en ${PUB_JSON_PATH}`);
  process.exit(1);
}

// Ed25519 SPKI DER header (12 bytes) + 32-byte raw public key
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const pubBytes = Buffer.from(JSON.parse(readFileSync(PUB_JSON_PATH, 'utf8')));
if (pubBytes.length !== 32) {
  console.error(`Clave pública inválida: se esperaban 32 bytes, recibidos ${pubBytes.length}`);
  process.exit(1);
}

const publicKey = createPublicKey({
  key: Buffer.concat([ED25519_SPKI_PREFIX, pubBytes]),
  format: 'der',
  type: 'spki',
});

const rawCatalog = readFileSync(CATALOG_PATH);
const signature = readFileSync(SIG_PATH);

if (signature.length !== 64) {
  console.error(`Firma inválida: se esperaban 64 bytes, recibidos ${signature.length}`);
  process.exit(1);
}

const ok = verify(null, rawCatalog, publicKey, signature);
if (!ok) {
  console.error('ERROR: La firma Ed25519 de public/catalog.json NO es válida.');
  process.exit(1);
}

const parsed = JSON.parse(rawCatalog.toString('utf8'));
console.log(`OK: firma Ed25519 válida (${parsed.apps?.length ?? 0} apps, schema v${parsed.schema_version}).`);
