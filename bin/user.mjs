#!/usr/bin/env node
// Zugänge verwalten:  node bin/user.mjs add <privat|projekte> <name>
//                     node bin/user.mjs remove <privat|projekte> <name>
//                     node bin/user.mjs list
import { mkdir } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { AREAS, hashPassword, isManager, normalize, readUsers, saveUsers } from '../users.mjs';

const dir = process.env.DATA_DIR ?? 'data';
const [command, area, rawName] = process.argv.slice(2);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function askHidden(question) {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    process.stdout.write(question);
    rl._writeToOutput = () => {};
    rl.once('line', line => {
      rl.close();
      process.stdout.write('\n');
      resolve(line);
    });
  });
}

const users = await readUsers(dir);

if (command === 'list') {
  for (const u of users) console.log(`${u.area}\t${u.name}${isManager(u) ? '' : '\teingeschränkt'}`);
} else if (command === 'add' || command === 'remove') {
  if (!AREAS.includes(area) || !rawName) fail(`Aufruf: user.mjs ${command} <${AREAS.join('|')}> <name>`);
  const name = normalize(rawName);
  const known = users.find(u => u.area === area && u.name === name);
  const others = users.filter(u => !(u.area === area && u.name === name));
  if (command === 'remove') {
    if (others.length === users.length) fail(`«${name}» gibt es im Bereich ${area} nicht.`);
    await saveUsers(dir, others);
    console.log(`«${name}» entfernt.`);
  } else {
    const password = await askHidden('Passwort (mindestens 12 Zeichen): ');
    if (password.length < 12) fail('Das Passwort ist zu kurz.');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await saveUsers(dir, [...others, { ...known, area, name, ...(await hashPassword(password)) }]);
    console.log(`«${name}» kann sich jetzt unter /login/${area} anmelden.`);
  }
} else {
  fail('Aufruf: user.mjs add|remove|list');
}
