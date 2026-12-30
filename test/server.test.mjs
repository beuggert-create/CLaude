import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../server.mjs';
import { hashPassword, saveUsers } from '../users.mjs';

const PASSWORD = 'richtig-langes-passwort';
let dataDir;
const servers = [];

async function start(options = {}) {
  const server = createApp({ dataDir, ...options });
  servers.push(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (path, cookie, headers = {}) =>
    fetch(base + path, { redirect: 'manual', headers: { ...headers, ...(cookie && { cookie }) } });
  const post = (path, form = {}, headers = {}) =>
    fetch(base + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form), headers: { origin: base, ...headers } });
  const login = async (area, name, password = PASSWORD) => {
    const res = await post(`/login/${area}`, { name, password });
    return { res, cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  return { base, get, post, login };
}

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'beuggert-'));
  const users = [['privat', 'beat'], ['projekte', 'beat']];
  await saveUsers(dataDir, await Promise.all(users.map(async ([area, name]) => ({ area, name, ...(await hashPassword(PASSWORD)) }))));
  await writeFile(join(dataDir, 'content.json'), JSON.stringify({
    privat: [{ title: 'Geheim', url: 'https://example.com' }],
    projekte: [{ title: 'Offen' }, { title: '<b>Fett</b>', url: 'javascript:alert(1)' },
      { title: 'Zürich & Söhne', items: [{ title: 'Bild', image: 'a.jpg', url: 'https://example.com/app' }] }],
  }));
  await mkdir(join(dataDir, 'bilder', 'projekte'), { recursive: true });
  await writeFile(join(dataDir, 'bilder', 'projekte', 'a.jpg'), 'bild');
});
after(() => servers.forEach(s => s.close()));

test('areas redirect to their login without a session', async () => {
  const { get } = await start();
  for (const area of ['privat', 'projekte']) {
    const res = await get(`/${area}`);
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/login/${area}`);
  }
});

test('login opens only its own area, and logout ends the session', async () => {
  const { get, post, login } = await start();
  const { res, cookie } = await login('privat', ' Beat ');
  assert.equal(res.headers.get('location'), '/privat');
  assert.match(await (await get('/privat', cookie)).text(), /Geheim/);
  assert.equal((await get('/projekte', cookie)).status, 303);
  assert.equal((await get('/projekte', cookie.replace('privat=', 'projekte='))).status, 303);
  await post('/logout/privat', {}, { cookie });
  assert.equal((await get('/privat', cookie)).status, 303);
});

test('entries are escaped and link only to web addresses', async () => {
  const { get, login } = await start();
  const html = await (await get('/projekte', (await login('projekte', 'beat')).cookie)).text();
  assert.match(html, /Offen/);
  assert.match(html, /&lt;b&gt;Fett/);
  assert.doesNotMatch(html, /javascript:/);
});

test('changing a password ends existing sessions', async () => {
  const { get, login } = await start();
  const { cookie } = await login('privat', 'beat');
  const { readUsers } = await import('../users.mjs');
  const users = await readUsers(dataDir);
  await saveUsers(dataDir, await Promise.all(users.map(async u => (u.area === 'privat' ? { ...u, ...(await hashPassword(PASSWORD)) } : u))));
  assert.equal((await get('/privat', cookie)).status, 303);
});

test('forms from other sites are refused', async () => {
  const { post } = await start();
  const res = await post('/login/privat', { name: 'beat', password: PASSWORD }, { origin: 'https://example.com' });
  assert.equal(res.status, 403);
});

test('repeated failures are blocked, even with the right password afterwards', async () => {
  const { login } = await start();
  for (let i = 0; i < 8; i++) assert.equal((await login('privat', 'beat', 'falsch')).res.status, 401);
  assert.equal((await login('privat', 'beat')).res.status, 429);
});

test('cookies are HTTPS-only in production', async () => {
  const { login } = await start({ secure: true });
  const header = (await login('privat', 'beat')).res.headers.get('set-cookie');
  assert.match(header, /^__Host-privat=.*HttpOnly.*SameSite=Lax.*Secure/);
});

test('files outside public are not served', async () => {
  const { get } = await start();
  for (const path of ['/..%2fserver.mjs', '/..%2fpackage.json', '/data/users.json', '/%']) {
    assert.ok([400, 404].includes((await get(path)).status), path);
  }
  assert.equal((await get('/style.css')).status, 200);
});

test('a project page and its pictures open only after login', async () => {
  const { get, login } = await start();
  const page = '/projekte/zuerich-soehne';
  for (const path of [page, '/projekte/bilder/a.jpg']) {
    assert.equal((await get(path)).headers.get('location'), '/login/projekte');
    assert.equal((await get(path, (await login('privat', 'beat')).cookie)).status, 303);
  }
  const { cookie } = await login('projekte', 'beat');
  assert.match(await (await get('/projekte', cookie)).text(), /href="\/projekte\/zuerich-soehne"/);
  assert.match(await (await get(page, cookie)).text(), /src="\/projekte\/bilder\/a\.jpg"/);
  assert.equal(await (await get('/projekte/bilder/a.jpg', cookie)).text(), 'bild');
  for (const path of ['/projekte/offen', '/projekte/bilder/..%2F..%2Fusers.json', '/projekte/bilder/..%2F..%2Fa.jpg']) {
    assert.equal((await get(path, cookie)).status, 404);
  }
});

test('downloads open only after login and can be resumed', async () => {
  await mkdir(join(dataDir, 'dateien', 'privat'), { recursive: true });
  await writeFile(join(dataDir, 'dateien', 'privat', 'spiel.zip'), '0123456789');
  const { get, login } = await start();
  const path = '/privat/dateien/spiel.zip';
  assert.equal((await get(path)).headers.get('location'), '/login/privat');
  assert.equal((await get(path, (await login('projekte', 'beat')).cookie)).status, 303);
  const { cookie } = await login('privat', 'beat');
  const all = await get(path, cookie);
  assert.equal(all.headers.get('content-length'), '10');
  assert.match(all.headers.get('content-disposition'), /^attachment;.*spiel\.zip$/);
  assert.equal(await all.text(), '0123456789');
  const range = (value, more) => get(path, cookie, { range: value, ...more });
  const rest = await range('bytes=4-');
  assert.equal(rest.status, 206);
  assert.equal(rest.headers.get('content-range'), 'bytes 4-9/10');
  assert.equal(await rest.text(), '456789');
  assert.equal(await (await range('bytes=2-3')).text(), '23');
  assert.equal((await range('bytes=10-')).status, 416);
  assert.equal((await range('bytes=4-', { 'if-range': '"alt"' })).status, 200);
  for (const bad of ['fehlt.zip', '..%2F..%2Fusers.json', '..%2F..%2Fcontent.json']) {
    assert.equal((await get(`/privat/dateien/${bad}`, cookie)).status, 404);
  }
});

test('pages work without scripts and forbid them', async () => {
  const { get } = await start();
  const page = await get('/');
  assert.match(page.headers.get('content-security-policy'), /^default-src 'none'; style-src/);
  assert.doesNotMatch(await page.text(), /<script/);
});

const key = (...parts) => JSON.stringify(parts);

test('a manager adds a guest who sees only what was released', async () => {
  const { get, post, login } = await start();
  const { cookie } = await login('projekte', 'beat');
  const add = form => post('/benutzer/neu', form, { cookie });
  assert.match(await (await get('/projekte', cookie)).text(), /href="\/benutzer"/);
  assert.match(await (await get('/benutzer/neu', cookie)).text(), /Zürich &amp; Söhne/);
  assert.equal((await add({ name: 'Anna', password: 'kurz' })).status, 400);
  assert.equal((await add({ name: '../x', password: PASSWORD })).status, 400);
  assert.equal((await add({ name: 'Beat', password: PASSWORD })).status, 400);
  assert.equal((await add({ name: 'Anna', password: PASSWORD, sees: 'erfunden' })).status, 303);
  assert.equal((await add({ name: 'anna', password: PASSWORD })).status, 400);

  const anna = (await login('projekte', 'anna')).cookie;
  assert.equal((await login('privat', 'anna')).res.status, 401);
  assert.match(await (await get('/projekte', anna)).text(), /noch nichts freigegeben/);
  for (const path of ['/projekte/zuerich-soehne', '/projekte/bilder/a.jpg', '/benutzer', '/benutzer/neu', '/benutzer/bearbeiten/anna']) {
    assert.equal((await get(path, anna)).status, 404, path);
  }
  assert.equal((await post('/benutzer/bearbeiten/anna', { sees: key('Zürich & Söhne', '', 'Bild', '') }, { cookie: anna })).status, 404);

  // A change applies at once and keeps the password.
  assert.equal((await post('/benutzer/bearbeiten/anna', { sees: key('Zürich & Söhne', '', 'Bild', '') }, { cookie })).status, 303);
  const list = await (await get('/projekte', anna)).text();
  assert.match(list, /zuerich-soehne/);
  assert.doesNotMatch(list, /Offen|Fett|benutzer/);
  assert.equal((await get('/projekte/bilder/a.jpg', anna)).status, 200);
  assert.match(await (await get('/benutzer', cookie)).text(), /sieht 1 von 2/);
});

test('a new password or deletion ends the session of a guest', async () => {
  const { get, post, login } = await start();
  const { cookie } = await login('projekte', 'beat');
  await post('/benutzer/neu', { name: 'Jörg M.', password: PASSWORD }, { cookie });
  const page = `/benutzer/bearbeiten/${encodeURIComponent('jörg m.')}`;
  const first = (await login('projekte', 'Jörg M.')).cookie;
  assert.equal((await post(page, { password: 'ein-neues-passwort' }, { cookie })).status, 303);
  assert.equal((await get('/projekte', first)).status, 303);
  const second = (await login('projekte', 'jörg m.', 'ein-neues-passwort')).cookie;
  assert.equal((await get('/projekte', second)).status, 200);
  assert.equal((await post(page.replace('bearbeiten', 'loeschen'), {}, { cookie })).status, 303);
  assert.equal((await get('/projekte', second)).status, 303);
  assert.equal((await get(page, cookie)).status, 404);
});

test('user management needs a manager of «Projekte» and refuses other sites', async () => {
  const { get, post, login } = await start();
  const privat = (await login('privat', 'beat')).cookie;
  for (const cookie of [undefined, privat]) assert.equal((await get('/benutzer', cookie)).headers.get('location'), '/login/projekte');
  const { cookie } = await login('projekte', 'beat');
  const res = await post('/benutzer/neu', { name: 'fremd', password: PASSWORD }, { cookie, origin: 'https://example.com' });
  assert.equal(res.status, 403);
  for (const action of ['bearbeiten', 'loeschen']) assert.equal((await post(`/benutzer/${action}/beat`, {}, { cookie })).status, 404);
  assert.equal((await login('projekte', 'beat')).res.status, 303);
});

test('an app under «Privat» is served only after login, in parts and with its own policy', async () => {
  const apps = join(dataDir, 'apps');
  await mkdir(join(apps, 'liste', 'daten'), { recursive: true });
  await writeFile(join(apps, 'liste', 'index.html'), '<script src="app.js"></script>');
  await writeFile(join(apps, 'liste', 'daten', 'a.bin'), '0123456789');
  await writeFile(join(apps, 'liste', 'daten', 'b.txt.gz'), 'gepackt');
  await writeFile(join(apps, 'liste', '.env'), 'geheim');
  await writeFile(join(apps, 'liste.json'), JSON.stringify({ csp: "default-src 'self'; connect-src 'self' https://example.com" }));
  const { base, get, login } = await start();
  const url = '/privat/liste/';
  assert.equal((await get(url)).headers.get('location'), '/login/privat');
  const guest = (await login('projekte', 'beat')).cookie;
  for (const cookie of [undefined, guest]) {
    for (const path of ['daten/a.bin', 'speicher', 'index.html']) assert.equal((await get(url + path, cookie)).status, 401, path);
  }

  const { cookie } = await login('privat', 'beat');
  assert.equal((await get('/privat/liste', cookie)).headers.get('location'), url);
  const page = await get(url, cookie);
  assert.match(page.headers.get('content-security-policy'), /connect-src 'self' https:\/\/example\.com/);
  assert.match(await page.text(), /app\.js/);
  for (const path of ['.env', '..%2fliste.json', '..%2f..%2fusers.json', 'fehlt.js', 'daten']) {
    assert.equal((await get(url + path, cookie)).status, 404, path);
  }

  const part = range => fetch(`${base}${url}daten/a.bin`, { headers: { cookie, range } });
  for (const [range, status, text] of [
    ['bytes=2-4', 206, '234'], ['bytes=7-', 206, '789'], ['bytes=-3', 206, '789'], ['bytes=8-99', 206, '89'],
    ['bytes=10-', 416, ''], ['bytes=1-2,4-5', 200, '0123456789'],
  ]) {
    const res = await part(range);
    assert.equal(res.status, status, range);
    assert.equal(await res.text(), text, range);
  }
  assert.equal((await part('bytes=2-4')).headers.get('content-range'), 'bytes 2-4/10');
  const etag = (await get(`${url}daten/a.bin`, cookie)).headers.get('etag');
  assert.equal((await fetch(`${base}${url}daten/a.bin`, { headers: { cookie, 'if-none-match': etag } })).status, 304);
});

test('an app shares its data between devices', async () => {
  await mkdir(join(dataDir, 'apps', 'liste'), { recursive: true });
  const { base, get, login } = await start();
  const url = '/privat/liste/speicher';
  const put = (cookie, body, origin = base) => fetch(base + url, { method: 'PUT', headers: { cookie, origin }, body });
  const [phone, computer] = [(await login('privat', 'beat')).cookie, (await login('privat', 'beat')).cookie];
  assert.equal((await get(url, phone)).status, 404);
  assert.equal((await put(phone, '{"milch":1}', 'https://example.com')).status, 403);
  assert.equal((await put('', '{"milch":1}')).status, 401);
  assert.equal((await put(phone, 'kein json')).status, 400);
  assert.equal((await put(phone, '{"milch":1}')).status, 204);
  assert.deepEqual(await (await get(url, computer)).json(), { milch: 1 });
  assert.equal((await put(phone, JSON.stringify('x'.repeat(1.9e6)))).status, 204);
  assert.equal((await put(phone, JSON.stringify('x'.repeat(2.1e6)))).status, 413);
});
