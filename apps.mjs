import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';

const TYPES = {
  '.bin': 'application/octet-stream',
  '.css': 'text/css; charset=utf-8',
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
const STORE_LIMIT = 900 * 1024;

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
  const info = type && file.startsWith(root + sep) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) return reply(404);

  const etag = `"${info.size.toString(36)}-${Math.trunc(info.mtimeMs).toString(36)}"`;
  const common = {
    'Content-Type': type, 'Cache-Control': 'private, no-cache', 'Accept-Ranges': 'bytes', ETag: etag,
    'Content-Security-Policy': await cspOf(dataDir, name),
  };
  if (req.headers['if-none-match'] === etag) return reply(304, common);
  const range = [undefined, etag].includes(req.headers['if-range']) && rangeOf(req.headers.range, info.size);
  if (range === null) return reply(416, { 'Content-Range': `bytes */${info.size}` });

  const { start, end } = range || { start: 0, end: info.size - 1 };
  res.writeHead(range ? 206 : 200, {
    ...headers, ...common, 'Content-Length': end - start + 1,
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${info.size}` }),
  });
  if (req.method === 'HEAD' || !info.size) return res.end();
  createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

async function cspOf(dataDir, name) {
  try {
    return JSON.parse(await readFile(join(dataDir, 'apps', `${name}.json`), 'utf8')).csp ?? CSP;
  } catch (err) {
    if (err.code === 'ENOENT') return CSP;
    throw err;
  }
}

/** One byte range: { start, end }, false to send everything, or null if it lies outside the file. */
export function rangeOf(header, size) {
  const [, from, to] = header?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (!from && !to) return false;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  if (from && to && Number(to) < start) return false;
  return start < size && !(from === '' && Number(to) === 0) ? { start, end } : null;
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
