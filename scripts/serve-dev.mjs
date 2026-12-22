// scripts/serve-dev.mjs
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const PORT = Number(process.env.PORT || 4321);
const PUBLIC_DIR = resolve('public');

const MIME = {
  '.json': 'application/json; charset=utf-8',
  '.sig': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const safePath = normalize(urlPath === '/' ? '/catalog.json' : urlPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = join(PUBLIC_DIR, safePath);

  if (!fullPath.startsWith(PUBLIC_DIR) || !existsSync(fullPath) || statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const content = readFileSync(fullPath);
  const etag = `"${createHash('sha256').update(content).digest('hex').slice(0, 16)}"`;
  const headers = {
    'Content-Type': MIME[extname(fullPath)] || 'application/octet-stream',
    ETag: etag,
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  };

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  res.writeHead(200, headers);
  res.end(content);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`KeoH Game Suite Catalog (dev) -> http://127.0.0.1:${PORT}`);
  console.log('Usa KEOH_CATALOG_URL=http://127.0.0.1:' + PORT + ' al arrancar el launcher.');
});
