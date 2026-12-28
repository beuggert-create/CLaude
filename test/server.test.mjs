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
  const get = (path, cookie) => fetch(base + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
  const post = (path, form = {}, headers = {}) =>
    fetch(base + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form), headers: { origin: base, ...headers } });
  const login = async (area, name, password = PASSWORD) => {
    const res = await post(`/login/${area}`, { name, password });
    return { res, cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  return { get, post, login };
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

test('the 3D scripts are allowed by the page and arrive compressed', async () => {
  const { get } = await start();
  const page = await get('/');
  assert.match(page.headers.get('content-security-policy'), /script-src 'self'/);
  const src = (await page.text()).match(/<script type="module" src="([^"]+)"/)[1];
  const res = await fetch(new URL(src, page.url), { headers: { 'accept-encoding': 'br' } });
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.equal(res.headers.get('content-encoding'), 'br');
  assert.match(await res.text(), /import/);
});
