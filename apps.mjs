import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { sendFile } from './files.mjs';

const TYPES = {
  '.bin': 'application/octet-stream',
  '.css': 'text/css; charset=utf-8',
  '.gz': 'application/gzip',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const CSP = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const STORE_LIMIT = 2 * 1024 * 1024;

/**
 * Web apps behind the «Privat» login: dataDir/apps/<name>/ is served at /privat/<name>/.
 * apps/<name>.json may set its Content-Security-Policy: { "csp": "…" }.
 * GET and PUT /privat/<name>/speicher share one JSON document between devices.
 */
export async function findApp(dataDir, path) {
  const [, name, rest] = path.match(/^\/privat\/([a-z0-9-]+)(\/.*)?$/) ?? [];
  if (!name) return null;
  const root = join(dataDir, 'apps', name);
  if (!(await stat(root).catch(() => null))?.isDirectory()) return null;
  return { name, root, rest };
}

export async function serveApp(req, res, dataDir, { name, root, rest }, headers) {
  const reply = (status, extra = {}, body) => {
    res.writeHead(status, { ...headers, 'Cache-Control': 'no-store', ...extra });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  if (rest === undefined) return reply(303, { Location: `/privat/${name}/` });
  if (rest === '/speicher') return store(req, reply, dataDir, name);
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, { Allow: 'GET, HEAD' });

  const file = join(root, rest.endsWith('/') ? `${rest}index.html` : rest);
  const type = TYPES[extname(file)];
  const found = type && file.startsWith(root + sep) && await sendFile(req, res, file, {
    ...headers, 'Content-Type': type, 'Content-Security-Policy': await cspOf(dataDir, name),
  });
  if (!found) reply(404);
}

async function cspOf(dataDir, name) {
  try {
    return JSON.parse(await readFile(join(dataDir, 'apps', `${name}.json`), 'utf8')).csp ?? CSP;
  } catch (err) {
    if (err.code === 'ENOENT') return CSP;
    throw err;
  }
}

async function store(req, reply, dataDir, name) {
  const dir = join(dataDir, 'speicher');
  const file = join(dir, `${name}.json`);
  const json = { 'Content-Type': 'application/json; charset=utf-8' };
  if (req.method === 'GET' || req.method === 'HEAD') {
    try {
      return reply(200, json, await readFile(file));
    } catch (err) {
      if (err.code === 'ENOENT') return reply(404, json, 'null');
      throw err;
    }
  }
  if (req.method !== 'PUT') return reply(405, { Allow: 'GET, HEAD, PUT' });

  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > STORE_LIMIT) return reply(413, { Connection: 'close' });
    parts.push(part);
  }
  const body = Buffer.concat(parts);
  try {
    JSON.parse(body.toString('utf8'));
  } catch {
    return reply(400);
  }
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}`;
  await writeFile(temporary, body, { mode: 0o600 });
  await rename(temporary, file);
  reply(204);
}
