// scripts/sync-catalog.test.mjs
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildCatalogAppEntry,
  extractSha256,
  matchArtifactsForRelease,
  signCatalogBytes,
} from './sync-catalog.mjs';

test('extractSha256 validates and normalizes GitHub release digest', () => {
  const validHex = 'A'.repeat(64);
  assert.equal(extractSha256({ digest: `sha256:${validHex}` }), 'a'.repeat(64));
  assert.equal(extractSha256({ digest: `SHA256:${validHex}` }), 'a'.repeat(64));
  assert.equal(extractSha256({ digest: 'md5:1234' }), null);
  assert.equal(extractSha256({ digest: null }), null);
  assert.equal(extractSha256({}), null);
});

test('signCatalogBytes produces valid Ed25519 signature and rejects 1-bit tamper', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const raw = Buffer.from(JSON.stringify({ schema_version: 1, apps: [] }) + '\n', 'utf8');

  const sig = signCatalogBytes(raw, privPem);
  assert.equal(sig.length, 64);
  assert.equal(verify(null, raw, publicKey, sig), true);

  const tampered = Buffer.from(raw);
  tampered[0] ^= 0x01;
  assert.equal(verify(null, tampered, publicKey, sig), false);
});

test('matchArtifactsForRelease holds partial releases and missing digests', () => {
  const appDef = {
    assets: {
      'linux-x86_64': {
        format: 'appimage',
        pattern: '_amd64\\.AppImage$',
        executable: 'App.AppImage',
      },
      'windows-x86_64': {
        format: 'zip',
        pattern: '_x64\\.zip$',
        executable: 'App.exe',
      },
    },
  };

  const validHash = 'b'.repeat(64);
  const partial = matchArtifactsForRelease(appDef, {
    assets: [
      {
        name: 'app_1.0.0_amd64.AppImage',
        digest: `sha256:${validHash}`,
        size: 123,
        browser_download_url: 'https://example.com/app.AppImage',
      },
    ],
  });
  assert.equal(partial.incomplete, true);

  const noDigest = matchArtifactsForRelease(appDef, {
    assets: [
      { name: 'app_1.0.0_amd64.AppImage', size: 123, browser_download_url: 'https://example.com/a' },
      { name: 'app_1.0.0_x64.zip', digest: `sha256:${validHash}`, size: 456, browser_download_url: 'https://example.com/b' },
    ],
  });
  assert.equal(noDigest.incomplete, true);

  const complete = matchArtifactsForRelease(appDef, {
    assets: [
      { name: 'app_1.0.0_amd64.AppImage', digest: `sha256:${validHash}`, size: 123, browser_download_url: 'https://example.com/a' },
      { name: 'app_1.0.0_x64.zip', digest: `sha256:${validHash}`, size: 456, browser_download_url: 'https://example.com/b' },
    ],
  });
  assert.equal(complete.incomplete, false);
  assert.equal(complete.artifacts['linux-x86_64'].sha256, validHash);
  assert.equal(complete.artifacts['windows-x86_64'].format, 'zip');
});

test('buildCatalogAppEntry preserves i18n when present and omits it when absent', () => {
  const baseDef = {
    id: 'demo',
    name: 'Demo',
    tagline: 'English tagline',
    description: 'English description',
    category: '2D Art',
    min_launcher_version: '0.1.0',
    user_data_identifier: 'dev.demo.app',
  };
  const common = {
    latestVersion: '1.0.0',
    changelogUrl: 'https://example.com/releases/v1.0.0',
    icon: { url: 'https://example.com/icon.png', sha256: 'a'.repeat(64) },
    artifacts: {},
  };

  const withoutI18n = buildCatalogAppEntry(baseDef, common);
  assert.equal('i18n' in withoutI18n, false);

  const esLocale = {
    tagline: 'Eslogan en español',
    description: 'Descripción en español',
    category: 'Arte 2D',
  };
  const withI18n = buildCatalogAppEntry({ ...baseDef, i18n: { es: esLocale } }, common);
  assert.deepEqual(withI18n.i18n, { es: esLocale });
});

test('apps-registry.json provides English defaults and Spanish i18n for every app', () => {
  const registry = JSON.parse(readFileSync('apps-registry.json', 'utf8'));
  assert.ok(Array.isArray(registry.apps) && registry.apps.length > 0);

  for (const app of registry.apps) {
    assert.ok(app.tagline?.trim(), `${app.id} missing English tagline`);
    assert.ok(app.description?.trim(), `${app.id} missing English description`);
    assert.ok(app.category?.trim(), `${app.id} missing English category`);
    assert.ok(app.i18n?.es?.tagline?.trim(), `${app.id} missing Spanish tagline`);
    assert.ok(app.i18n?.es?.description?.trim(), `${app.id} missing Spanish description`);
    assert.ok(app.i18n?.es?.category?.trim(), `${app.id} missing Spanish category`);
  }
});
