import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const AREAS = ['privat', 'projekte'];
export const normalize = name => String(name).normalize('NFC').trim().toLowerCase();

export async function readUsers(dir) {
  try {
    return JSON.parse(await readFile(join(dir, 'users.json'), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

export async function saveUsers(dir, users) {
  const file = join(dir, 'users.json');
  await writeFile(`${file}.tmp`, JSON.stringify(users, null, 2) + '\n', { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

// Changes run one after another, so none overwrites another.
let lastChange = Promise.resolve();
export function changeUsers(dir, change) {
  const run = lastChange.then(async () => saveUsers(dir, change(await readUsers(dir))));
  lastChange = run.catch(() => {});
  return run;
}

/** Users without `sees` see everything and manage the others; `sees` lists the keys of visible entries. */
export const isManager = user => !user.sees;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password.normalize('NFKC'), salt, 32, COST);
  return { salt: salt.toString('base64'), hash: hash.toString('base64') };
}

// Unknown users are checked against this, so they take as long as known ones.
const nobody = await hashPassword(randomBytes(24).toString('base64'));

export async function findUser(dir, area, name, password) {
  const user = (await readUsers(dir)).find(u => u.area === area && u.name === normalize(name));
  const { salt, hash } = user ?? nobody;
  const given = await derive(String(password).normalize('NFKC'), Buffer.from(salt, 'base64'), 32, COST);
  return timingSafeEqual(given, Buffer.from(hash, 'base64')) && user ? user : null;
}
