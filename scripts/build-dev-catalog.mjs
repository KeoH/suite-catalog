// scripts/build-dev-catalog.mjs
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { signCatalogBytes } from './sync-catalog.mjs';

const args = process.argv.slice(2);
const baseUrlIdx = args.indexOf('--base-url');
const baseUrl =
  baseUrlIdx >= 0 && args[baseUrlIdx + 1]
    ? args[baseUrlIdx + 1].replace(/\/$/, '')
    : 'https://keoh.github.io/keoh-game-suite-catalog';

const keyPath = process.env.DEV_KEY_PATH || resolve('.keys/dev-ed25519.pem');
if (!existsSync(keyPath)) {
  throw new Error(
    `No se encontró clave de desarrollo en ${keyPath}. Ejecuta primero: npm run keygen:dev`,
  );
}

const privateKeyPem = readFileSync(keyPath, 'utf8');
const registry = JSON.parse(readFileSync('apps-registry.json', 'utf8'));

const catalog = {
  schema_version: 1,
  generated_at: new Date().toISOString(),
  funding: registry.funding ?? [],
  apps: (registry.apps ?? []).map((appDef) => {
    const version = appDef.dev_version ?? '0.1.0';
    const iconFile = resolve('public/icons', `${appDef.id}.png`);
    const iconSha = existsSync(iconFile)
      ? createHash('sha256').update(readFileSync(iconFile)).digest('hex')
      : appDef.icon.sha256;

    const artifacts = {};
    for (const [platformKey, spec] of Object.entries(appDef.assets ?? {})) {
      const dummyName =
        appDef.id === 'celari'
          ? `Celari-${version}-x86_64.AppImage`
          : `${appDef.id}_${version}_amd64.AppImage`;
      const url = appDef.repo
        ? `https://github.com/${appDef.repo}/releases/download/v${version}/${dummyName}`
        : `https://github.com/KeoH/divyr/releases/download/v${version}/${dummyName}`;

      artifacts[platformKey] = {
        format: spec.format,
        url,
        sha256: '0'.repeat(64),
        size_bytes: 0,
        executable: spec.executable,
      };
    }

    return {
      id: appDef.id,
      name: appDef.name,
      tagline: appDef.tagline,
      description: appDef.description,
      category: appDef.category,
      latest_version: version,
      min_launcher_version: appDef.min_launcher_version ?? '0.1.0',
      changelog_url: appDef.repo
        ? `https://github.com/${appDef.repo}/releases/tag/v${version}`
        : 'https://github.com/KeoH',
      user_data_identifier: appDef.user_data_identifier,
      icon: {
        url: `${baseUrl}/icons/${appDef.id}.png`,
        sha256: iconSha,
      },
      ...(appDef.funding ? { funding: appDef.funding } : {}),
      artifacts,
    };
  }),
};

const rawBytes = Buffer.from(JSON.stringify(catalog, null, 2) + '\n', 'utf8');
const signature = signCatalogBytes(rawBytes, privateKeyPem);

mkdirSync('public', { recursive: true });
writeFileSync('public/catalog.json', rawBytes);
writeFileSync('public/catalog.json.sig', signature);
console.log(
  `Catálogo de desarrollo firmado generado (${catalog.apps.length} apps) -> public/catalog.json`,
);
