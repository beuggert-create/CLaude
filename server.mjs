import { createHash, randomBytes } from 'node:crypto';
import { open, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, extname, join, normalize as normalizePath, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { choicesOf, offersFile, showsPicture, visibleTo } from './access.mjs';
import { AREAS, changeUsers, findUser, hashPassword, isManager, normalize, readUsers } from './users.mjs';
import {
  areaPage, homePage, loginPage, notFoundPage, projectPage, slugOf, userDeletePage, userPage, usersPage,
} from './views.mjs';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};
const SESSION_MS = 12 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;
const MAX_CHECKS = 4;
const MIN_PASSWORD = 10;
const USER_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._@-]{0,39}$/u;

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

// One IPv6 connection owns a whole /64, so that prefix counts as one visitor.
const visitor = ip => (ip.includes(':') && !ip.startsWith('::ffff:') ? ip.split(':').slice(0, 4).join(':') : ip);

const sha = text => createHash('sha256').update(text).digest('hex');

/**
 * dataDir holds users.json, content.json, bilder/ and dateien/. Only the last two are served, and only after login.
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

  // The logged-in user. A session counts only while its user still exists with the same password.
  async function userOf(req, area) {
    const token = tokenOf(req, area);
    const session = token && sessions.get(sha(token));
    if (!session || session.area !== area || session.expires < Date.now()) return null;
    const user = (await readUsers(dataDir)).find(u => u.area === area && u.name === session.name);
    return user?.hash === session.hash ? user : null;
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

  // Guests of «Projekte» and what they see. Managers themselves change only with bin/user.mjs.
  async function manageUsers(req, res, path) {
    const manager = await userOf(req, 'projekte');
    if (!manager) return redirect(res, '/login/projekte');
    if (!isManager(manager)) return html(res, 404, notFoundPage());

    const isGuest = u => u.area === 'projekte' && !isManager(u);
    const users = (await readUsers(dataDir)).filter(u => u.area === 'projekte');
    const groups = choicesOf((await content()).projekte ?? []);
    const [, , action = '', name = ''] = path.split('/');
    const guest = users.find(u => isGuest(u) && u.name === name);

    if (!action && req.method !== 'POST') return html(res, 200, usersPage(users, groups));
    if (!(action === 'neu' && !name) && !(['bearbeiten', 'loeschen'].includes(action) && guest)) {
      return html(res, 404, notFoundPage());
    }
    if (req.method !== 'POST') {
      return html(res, 200, action === 'loeschen' ? userDeletePage(guest) : userPage(groups, { user: guest }));
    }
    if (!sameOrigin(req)) return html(res, 403, notFoundPage());

    const form = new URLSearchParams(await readBody(req, 256 * 1024));
    if (action === 'loeschen') {
      await changeUsers(dataDir, all => all.filter(u => !(isGuest(u) && u.name === name)));
      return redirect(res, '/benutzer');
    }
    const newName = guest ? name : normalize(form.get('name') ?? '');
    const password = form.get('password') ?? '';
    const known = new Set(groups.flatMap(g => g.choices.map(c => c.key)));
    const sees = form.getAll('sees').filter(key => known.has(key));
    const refuse = error => html(res, 400, userPage(groups, { user: guest, name: newName, sees, error }));

    if (!guest && !USER_NAME.test(newName)) return refuse('Der Benutzername braucht Buchstaben oder Zahlen und höchstens 40 Zeichen.');
    if (!guest && users.some(u => u.name === newName)) return refuse(`«${newName}» gibt es schon.`);
    if ((!guest || password) && password.length < MIN_PASSWORD) return refuse(`Das Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.`);
    const secret = password && await hashPassword(password);
    await changeUsers(dataDir, all => {
      const others = all.filter(u => !(u.area === 'projekte' && u.name === newName));
      const current = all.find(u => isGuest(u) && u.name === newName);
      // Deleted, or taken by someone else, while the form was open.
      if (guest ? !current : others.length !== all.length) return all;
      return [...others, { ...current, area: 'projekte', name: newName, sees, ...secret }];
    });
    redirect(res, '/benutzer');
  }

  async function serveFile(res, path, headOnly, { root = PUBLIC, cache = 'public, max-age=3600' } = {}) {
    const file = normalizePath(join(root, path));
    const type = TYPES[extname(file)];
    if (!type || !file.startsWith(root + sep)) return html(res, 404, notFoundPage());
    let data;
    try {
      data = await readFile(file);
    } catch {
      return html(res, 404, notFoundPage());
    }
    res.writeHead(200, {
      ...HEADERS, 'Content-Type': type, 'Content-Length': data.length, 'Cache-Control': cache,
    });
    res.end(headOnly ? undefined : data);
  }

  // Large downloads, read piece by piece. A Range request resumes an interrupted one.
  async function serveDownload(req, res, path, root) {
    const file = normalizePath(join(root, path));
    if (extname(file) !== '.zip' || !file.startsWith(root + sep)) return html(res, 404, notFoundPage());
    let handle;
    try {
      handle = await open(file);
    } catch {
      return html(res, 404, notFoundPage());
    }
    try {
      const stat = await handle.stat();
      const etag = `"${stat.size}-${Math.round(stat.mtimeMs)}"`;
      const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      const partial = match && [undefined, etag].includes(req.headers['if-range']);
      const start = partial ? Number(match[1]) : 0;
      const end = partial && match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (partial && start > end) {
        res.writeHead(416, { ...HEADERS, 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(partial ? 206 : 200, {
        ...HEADERS,
        'Content-Type': 'application/zip',
        'Content-Length': end - start + 1,
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(basename(file))}`,
        'Accept-Ranges': 'bytes',
        ETag: etag,
        'Cache-Control': 'private, no-cache',
        ...(partial && { 'Content-Range': `bytes ${start}-${end}/${stat.size}` }),
      });
      if (req.method === 'HEAD' || !stat.size) return res.end();
      await pipeline(handle.createReadStream({ start, end, autoClose: false }), res);
    } catch (err) {
      // The visitor closed the page or stopped the download.
      if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err;
    } finally {
      await handle.close();
    }
  }

  async function handle(req, res) {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const area = AREAS.find(a => path === `/${a}` || path === `/login/${a}` || path === `/logout/${a}`);

    if ((path === '/benutzer' || path.startsWith('/benutzer/')) && ['GET', 'HEAD', 'POST'].includes(req.method)) {
      return manageUsers(req, res, path);
    }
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
      const user = await userOf(req, area);
      if (path === `/login/${area}`) return user ? redirect(res, `/${area}`) : html(res, 200, loginPage(area));
      if (!user) return redirect(res, `/login/${area}`);
      const entries = visibleTo(user, (await content())[area] ?? []);
      return html(res, 200, areaPage(area, entries, { manager: area === 'projekte' && isManager(user) }));
    }
    const inside = AREAS.find(a => path.startsWith(`/${a}/`));
    if (inside) {
      const user = await userOf(req, inside);
      if (!user) return redirect(res, `/login/${inside}`);
      const entries = visibleTo(user, (await content())[inside] ?? []);
      const rest = path.slice(inside.length + 2);
      if (rest.startsWith('bilder/')) {
        const file = rest.slice('bilder/'.length);
        if (!isManager(user) && !showsPicture(entries, file)) return html(res, 404, notFoundPage());
        return serveFile(res, file, req.method === 'HEAD',
          { root: resolve(dataDir, 'bilder', inside), cache: 'private, no-cache' });
      }
      if (rest.startsWith('dateien/')) {
        const file = rest.slice('dateien/'.length);
        if (!isManager(user) && !offersFile(entries, `/${inside}/${rest}`)) return html(res, 404, notFoundPage());
        return serveDownload(req, res, file, resolve(dataDir, 'dateien', inside));
      }
      const project = entries.find(e => e.items && slugOf(e.title) === rest);
      return project ? html(res, 200, projectPage(inside, project)) : html(res, 404, notFoundPage());
    }
    return serveFile(res, path, req.method === 'HEAD');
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

async function readBody(req, limit = 4096) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > limit) throw Object.assign(new Error('Body too large'), { tooLarge: true });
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
