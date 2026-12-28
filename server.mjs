import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize as normalizePath, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';
import { AREAS, findUser, readUsers } from './users.mjs';
import { areaPage, homePage, loginPage, notFoundPage, projectPage, slugOf } from './views.mjs';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const SESSION_MS = 12 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;
const MAX_CHECKS = 4;

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

// One IPv6 connection owns a whole /64, so that prefix counts as one visitor.
const visitor = ip => (ip.includes(':') && !ip.startsWith('::ffff:') ? ip.split(':').slice(0, 4).join(':') : ip);

// The 3D scripts are large and change only with a deploy, so each is compressed once.
const compressed = new Map();
const brotli = (file, data) => {
  if (!compressed.has(file)) {
    compressed.set(file, promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }));
  }
  return compressed.get(file);
};

const sha = text => createHash('sha256').update(text).digest('hex');

/**
 * dataDir holds users.json, content.json and bilder/. Only bilder/ is served, and only after login.
 * secure: the site is reached over HTTPS, so cookies are HTTPS-only.
 * trustProxy: requests come from the local nginx, which sets X-Real-IP.
 */
export function createApp({ dataDir, secure = false, trustProxy = false }) {
  const sessions = new Map();
  const failures = new Map();
  let checks = 0;

  setInterval(() => {
    const now = Date.now();
    for (const [key, s] of sessions) if (s.expires < now) sessions.delete(key);
    for (const [key, f] of failures) if (f.until < now) failures.delete(key);
  }, 60_000).unref();

  const cookieName = area => `${secure ? '__Host-' : ''}${area}`;

  function setCookie(res, area, token, seconds) {
    res.setHeader('Set-Cookie',
      `${cookieName(area)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
  }

  function tokenOf(req, area) {
    const prefix = `${cookieName(area)}=`;
    const part = (req.headers.cookie ?? '').split(';').map(c => c.trim()).find(c => c.startsWith(prefix));
    return part?.slice(prefix.length);
  }

  // A session counts only while its user still exists with the same password.
  async function sessionOf(req, area) {
    const token = tokenOf(req, area);
    const session = token && sessions.get(sha(token));
    if (!session || session.area !== area || session.expires < Date.now()) return null;
    const user = (await readUsers(dataDir)).find(u => u.area === area && u.name === session.name);
    return user?.hash === session.hash ? session : null;
  }

  async function content() {
    try {
      return JSON.parse(await readFile(join(dataDir, 'content.json'), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return {};
      throw err;
    }
  }

  function html(res, status, body) {
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  }

  function redirect(res, location) {
    res.writeHead(303, { ...HEADERS, Location: location, 'Cache-Control': 'no-store' });
    res.end();
  }

  async function login(req, res, area) {
    const ip = visitor((trustProxy && req.headers['x-real-ip']) || req.socket.remoteAddress);
    const failed = failures.get(ip);
    if (failed && failed.until > Date.now() && failed.count >= MAX_FAILURES) {
      return html(res, 429, loginPage(area, { error: 'Zu viele Versuche. Bitte in 15 Minuten nochmals anmelden.' }));
    }
    const form = new URLSearchParams(await readBody(req));
    const name = form.get('name') ?? '';
    // Password checks are deliberately slow, so only a few may run at once.
    if (checks >= MAX_CHECKS) {
      return html(res, 503, loginPage(area, { name, error: 'Gerade ist viel los. Bitte gleich nochmals versuchen.' }));
    }
    // Counted before the check, so parallel attempts cannot slip past the limit.
    const attempt = failed && failed.until > Date.now() ? failed : { count: 0, until: Date.now() + WINDOW_MS };
    attempt.count++;
    failures.set(ip, attempt);
    checks++;
    let user;
    try {
      user = await findUser(dataDir, area, name, form.get('password') ?? '');
    } finally {
      checks--;
    }
    if (!user) {
      return html(res, 401, loginPage(area, { name, error: 'Benutzername oder Passwort stimmt nicht.' }));
    }
    failures.delete(ip);
    const token = randomBytes(32).toString('base64url');
    sessions.set(sha(token), { area, name: user.name, hash: user.hash, expires: Date.now() + SESSION_MS });
    setCookie(res, area, token, SESSION_MS / 1000);
    redirect(res, `/${area}`);
  }

  async function serveFile(res, path, headOnly, { root = PUBLIC, cache = 'public, max-age=3600', brotliOk = false } = {}) {
    const file = normalizePath(join(root, path));
    const type = TYPES[extname(file)];
    if (!type || !file.startsWith(root + sep)) return html(res, 404, notFoundPage());
    let data;
    try {
      data = await readFile(file);
    } catch {
      return html(res, 404, notFoundPage());
    }
    const headers = {};
    if (extname(file) === '.js') {
      headers.Vary = 'Accept-Encoding';
      if (brotliOk) {
        data = await brotli(file, data);
        headers['Content-Encoding'] = 'br';
      }
    }
    res.writeHead(200, {
      ...HEADERS, ...headers, 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': cache,
    });
    res.end(headOnly ? undefined : data);
  }

  async function handle(req, res) {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const area = AREAS.find(a => path === `/${a}` || path === `/login/${a}` || path === `/logout/${a}`);

    if (req.method === 'POST') {
      if (!area || path === `/${area}`) return html(res, 404, notFoundPage());
      if (!sameOrigin(req)) return html(res, 403, loginPage(area, { error: 'Bitte die Anmeldung hier nochmals absenden.' }));
      if (path.startsWith('/login/')) return login(req, res, area);
      const token = tokenOf(req, area);
      if (token) sessions.delete(sha(token));
      setCookie(res, area, '', 0);
      return redirect(res, '/');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { ...HEADERS, Allow: 'GET, HEAD, POST' });
      return res.end();
    }

    if (path === '/') return html(res, 200, homePage());
    if (area && !path.startsWith('/logout/')) {
      const session = await sessionOf(req, area);
      if (path === `/login/${area}`) return session ? redirect(res, `/${area}`) : html(res, 200, loginPage(area));
      if (!session) return redirect(res, `/login/${area}`);
      const entries = (await content())[area] ?? [];
      return html(res, 200, areaPage(area, entries));
    }
    const inside = AREAS.find(a => path.startsWith(`/${a}/`));
    if (inside) {
      if (!await sessionOf(req, inside)) return redirect(res, `/login/${inside}`);
      const rest = path.slice(inside.length + 2);
      if (rest.startsWith('bilder/')) {
        return serveFile(res, rest.slice('bilder/'.length), req.method === 'HEAD',
          { root: resolve(dataDir, 'bilder', inside), cache: 'private, no-cache' });
      }
      const project = ((await content())[inside] ?? []).find(e => e.items && slugOf(e.title) === rest);
      return project ? html(res, 200, projectPage(inside, project)) : html(res, 404, notFoundPage());
    }
    return serveFile(res, path, req.method === 'HEAD', { brotliOk: /\bbr\b/.test(req.headers['accept-encoding'] ?? '') });
  }

  return createServer((req, res) => {
    handle(req, res).catch(err => {
      if (err instanceof URIError || err.code === 'ERR_INVALID_URL') return html(res, 400, notFoundPage());
      if (err.tooLarge) {
        res.writeHead(413, { ...HEADERS, Connection: 'close' });
        return res.end();
      }
      console.error(err);
      if (!res.headersSent) res.writeHead(500, HEADERS);
      res.end();
    });
  });
}

function sameOrigin(req) {
  try {
    return new URL(req.headers.origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function readBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) throw Object.assign(new Error('Body too large'), { tooLarge: true });
  }
  return body;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3080);
  createApp({
    dataDir: process.env.DATA_DIR ?? 'data',
    secure: process.env.SECURE === '1',
    trustProxy: process.env.TRUST_PROXY === '1',
  }).listen(port, '127.0.0.1', () => console.log(`beuggert.com läuft auf http://localhost:${port}`));
}
