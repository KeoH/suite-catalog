// scripts/sync-catalog.mjs
import { createPrivateKey, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

export function extractSha256(asset) {
  if (!asset?.digest || typeof asset.digest !== 'string') return null;
  const hash = asset.digest.replace(/^sha256:/i, '').toLowerCase();
  return /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

export function signCatalogBytes(rawBytes, privateKeyPem) {
  const privateKey = createPrivateKey(privateKeyPem);
  return sign(null, rawBytes, privateKey);
}

export function matchArtifactsForRelease(appDef, release) {
  const artifacts = {};
  for (const [platformKey, spec] of Object.entries(appDef.assets ?? {})) {
    const regex = new RegExp(spec.pattern);
    const asset = (release.assets ?? []).find((a) => regex.test(a.name));
    if (!asset) {
      return {
        incomplete: true,
        reason: `falta asset para ${platformKey} (patrón ${spec.pattern})`,
      };
    }

    const sha256 = extractSha256(asset);
    if (!sha256) {
      return {
        incomplete: true,
        reason: `sin digest SHA-256 en ${asset.name}`,
      };
    }

    artifacts[platformKey] = {
      format: spec.format,
      url: asset.browser_download_url,
      sha256,
      size_bytes: asset.size,
      executable: spec.executable,
    };
  }
  return { incomplete: false, artifacts };
}

export function isPlaceholderApp(app) {
  const zeroHash = '0'.repeat(64);
  return Object.values(app?.artifacts ?? {}).some((a) => a?.sha256 === zeroHash);
}

export function buildCatalogAppEntry(appDef, { latestVersion, changelogUrl, icon, artifacts }) {
  const i18n =
    appDef.i18n && typeof appDef.i18n === 'object' && Object.keys(appDef.i18n).length > 0
      ? { i18n: appDef.i18n }
      : {};

  return {
    id: appDef.id,
    name: appDef.name,
    tagline: appDef.tagline,
    description: appDef.description,
    category: appDef.category,
    ...i18n,
    latest_version: latestVersion,
    min_launcher_version: appDef.min_launcher_version ?? '0.1.0',
    changelog_url: changelogUrl,
    user_data_identifier: appDef.user_data_identifier,
    icon,
    ...(appDef.funding ? { funding: appDef.funding } : {}),
    artifacts,
  };
}

async function fetchLatestRelease(repo, token) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'keoh-game-suite-catalog-sync',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers,
  });

  if (res.status === 404) {
    console.warn(`[SKIP] ${repo} aún no tiene releases estables.`);
    return null;
  }
  if (!res.ok) {
    throw new Error(`Error consultando ${repo}: HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  const PRIVATE_KEY_PATH = process.env.CATALOG_SIGNING_PRIVATE_KEY_PATH?.trim() || null;
  const PRIVATE_KEY_PEM =
    process.env.CATALOG_SIGNING_PRIVATE_KEY ||
    (PRIVATE_KEY_PATH ? readFileSync(PRIVATE_KEY_PATH, 'utf8') : null);
  const ICON_BASE_URL = process.env.ICON_BASE_URL?.trim().replace(/\/$/, '') || null;
  const TARGET_APP_ID = process.env.TARGET_APP_ID?.trim() || null;

  if (!PRIVATE_KEY_PEM) {
    throw new Error(
      'Falta la variable de entorno CATALOG_SIGNING_PRIVATE_KEY o CATALOG_SIGNING_PRIVATE_KEY_PATH',
    );
  }

  const REGISTRY_PATH = 'apps-registry.json';
  const CATALOG_PATH = 'public/catalog.json';
  const SIG_PATH = 'public/catalog.json.sig';

  const registry = JSON.parse(readFileSync(REGISTRY_PATH, 'utf8'));
  const previousCatalog = existsSync(CATALOG_PATH)
    ? JSON.parse(readFileSync(CATALOG_PATH, 'utf8'))
    : { schema_version: 1, funding: [], apps: [] };

  const previousById = new Map(
    (previousCatalog.apps ?? []).filter((a) => !isPlaceholderApp(a)).map((a) => [a.id, a]),
  );
  const nextApps = [];

  for (const appDef of registry.apps ?? []) {
    const prev = previousById.get(appDef.id);

    if (TARGET_APP_ID && appDef.id !== TARGET_APP_ID) {
      if (prev) nextApps.push(prev);
      continue;
    }

    if (!appDef.repo) {
      console.warn(`[SKIP] ${appDef.id} sin repositorio remoto configurado todavía.`);
      if (prev) nextApps.push(prev);
      continue;
    }

    const release = await fetchLatestRelease(appDef.repo, GITHUB_TOKEN);
    if (!release) {
      if (prev) nextApps.push(prev);
      continue;
    }

    const latestVersion = release.tag_name.replace(/^v/i, '');
    const matched = matchArtifactsForRelease(appDef, release);

    if (matched.incomplete) {
      console.warn(
        `[HOLD] ${appDef.id} v${latestVersion}: ${matched.reason}. Se conserva versión previa.`,
      );
      if (prev) nextApps.push(prev);
      continue;
    }

    const icon = ICON_BASE_URL
      ? { url: `${ICON_BASE_URL}/icons/${appDef.id}.png`, sha256: appDef.icon.sha256 }
      : appDef.icon;

    nextApps.push(
      buildCatalogAppEntry(appDef, {
        latestVersion,
        changelogUrl: release.html_url,
        icon,
        artifacts: matched.artifacts,
      }),
    );
  }

  const nextFunding = registry.funding ?? [];

  const prevComparable = JSON.stringify({
    funding: previousCatalog.funding ?? [],
    apps: previousCatalog.apps ?? [],
  });
  const nextComparable = JSON.stringify({
    funding: nextFunding,
    apps: nextApps,
  });

  if (existsSync(CATALOG_PATH) && existsSync(SIG_PATH) && prevComparable === nextComparable) {
    console.log('Sin cambios en versiones, metadatos ni donaciones. No se regenera firma.');
    return;
  }

  const nextCatalog = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    funding: nextFunding,
    apps: nextApps,
  };

  const rawBytes = Buffer.from(JSON.stringify(nextCatalog, null, 2) + '\n', 'utf8');
  const signature = signCatalogBytes(rawBytes, PRIVATE_KEY_PEM);

  mkdirSync(dirname(CATALOG_PATH), { recursive: true });
  writeFileSync(CATALOG_PATH, rawBytes);
  writeFileSync(SIG_PATH, signature);
  console.log(`Catálogo actualizado y firmado (${nextApps.length} apps).`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
