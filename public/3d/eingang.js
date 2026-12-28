// Startseite und Anmeldung: Der Name schwebt als lackierte Buchstaben in einem hellen Studio.
// Die zwei «g» sind die Eingänge, der Punkt ist eine Kugel und geht zu dem «g», das man wählt.
import * as THREE from './three.module.js';
import { beleuchte, FARBE, form, lack, lade, MITTE, ruhig, schleife, starte, Weich } from './buehne.js';

const canvas = document.querySelector('canvas');
await lade('beuggert');
const { renderer, scene, wand } = starte(canvas);
const camera = new THREE.PerspectiveCamera(24, 1, .1, 200);
wand.position.z = -.34;
const richte = beleuchte(scene);
const breite = z => form(z).breite;

const wort = [...'beuggert'].map((z, i) => {
  const eingang = i === 3 ? 'privat' : i === 4 ? 'projekte' : null;
  const m = new THREE.Mesh(form(z).geometrie, lack(FARBE[eingang ?? 'schwarz']));
  m.castShadow = true;
  // Jeder Buchstabe hängt für sich und reagiert verschieden schnell.
  m.userData = { z, eingang, mitte: breite(z) / 2, rx: new Weich(0, 5 + i % 3), ry: new Weich(0, 4 + i % 4), vor: new Weich(0, 6), fall: new Weich(0, 3 + (i * 7 % 5) * .5) };
  scene.add(m);
  return m;
});

const g = { privat: wort[3], projekte: wort[4] };
const RADIUS = .088;
const kugel = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 64, 48), lack(FARBE.kugel));
kugel.castShadow = true;
scene.add(kugel);
const ort = { x: new Weich(0, 5), y: new Weich(0, 5), z: new Weich(0, 5) };

let schmal, mass;
function ordne() {
  const zeilen = schmal ? [[0, 4], [4, 8]] : [[0, 8]];
  zeilen.forEach(([a, b], n) => {
    let x = 0;
    for (const m of wort.slice(a, b)) {
      const { z, mitte } = m.userData;
      m.userData.x0 = x + mitte;
      m.userData.y0 = MITTE - n * .98;
      x += breite(z) - .004;
    }
  });
  const t = wort[7].userData;
  mass = { x: t.x0 + t.mitte + .1, y: t.y0 - MITTE + RADIUS };
  Object.assign(mass, schmal ? { mx: 1.2, my: -.25, b: 2.5, h: 2 } : { mx: (mass.x + RADIUS) / 2, my: .22, b: mass.x + RADIUS, h: 1 });
}
const blick = { x: new Weich(0, 3.6), y: new Weich(0, 3.6), weit: new Weich(8, 3.6), dreh: new Weich(0, 3), kipp: new Weich(0, 3) };
let offen = null, zeigt = null, runde = 0;
function stelle(sofort) {
  const halb = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), a = camera.aspect;
  if (offen) {
    const { x0, y0 } = g[offen].userData, nah = schmal ? 4.6 : 3.5;
    blick.x.ziel = x0 - (schmal ? 0 : nah * halb * a * .42);
    blick.y.ziel = y0 - .12 - (schmal ? nah * halb * .48 : 0);
    blick.weit.ziel = nah;
  } else {
    blick.x.ziel = mass.mx;
    blick.y.ziel = mass.my - (schmal ? .05 : .06);
    blick.weit.ziel = Math.max(mass.b * (schmal ? 1.1 : 1.16) / (2 * halb * a), mass.h * 1.9 / (2 * halb)) + .15;
  }
  if (sofort) for (const w of Object.values(blick)) w.wert = w.ziel;
}
const schilder = { privat: document.querySelector('.privat-ort'), projekte: document.querySelector('.projekte-ort') };
const v = new THREE.Vector3();
function beschrifte() {
  if (schmal) { for (const el of Object.values(schilder)) el.style.translate = ''; return; }
  const { clientWidth: w, clientHeight: h } = canvas;
  for (const [name, el] of Object.entries(schilder)) {
    const { x0, y0 } = g[name].userData;
    v.set(x0, y0 - .84, 0).project(camera);
    el.style.translate = `${Math.round((v.x + 1) / 2 * w)}px ${Math.round((1 - v.y) / 2 * h)}px`;
  }
}
const los = schleife(dt => {
  let bewegt = false, koerper = false;
  for (const w of Object.values(blick)) bewegt = w.schritt(dt) || bewegt;
  for (const w of Object.values(ort)) koerper = w.schritt(dt) || koerper;
  for (const m of wort) {
    const u = m.userData;
    for (const w of [u.rx, u.ry, u.vor, u.fall]) koerper = w.schritt(dt) || koerper;
    m.position.set(u.x0, u.y0 - u.fall.wert, u.vor.wert);
    m.rotation.set(u.rx.wert, u.ry.wert, u.fall.wert * .25 * (u.x0 > mass.mx ? -1 : 1));
    m.visible = u.fall.wert < 2.9;
  }
  kugel.position.set(ort.x.wert, ort.y.wert, ort.z.wert);
  if (koerper) renderer.shadowMap.needsUpdate = true;
  const d = blick.dreh.wert * .1, k = blick.kipp.wert * .06, r = blick.weit.wert;
  camera.position.set(blick.x.wert + Math.sin(d) * r, blick.y.wert - Math.sin(k) * r, Math.cos(d) * Math.cos(k) * r);
  camera.lookAt(blick.x.wert, blick.y.wert, 0);
  camera.updateMatrixWorld();
  beschrifte();
  renderer.render(scene, camera);
  return bewegt || koerper;
});
function lenke(px = 0, py = 0) {
  for (const m of wort) {
    const u = m.userData, gewaehlt = u.eingang && u.eingang === zeigt;
    const wx = THREE.MathUtils.clamp(px - (u.x0 - mass.mx) / mass.b * 2, -1, 1);
    u.ry.ziel = wx * .5 + (gewaehlt ? (offen ? -.42 : 0) + runde * Math.PI * 2 : 0);
    u.rx.ziel = py * .28;
    if (!gewaehlt && Math.abs(u.ry.wert - u.ry.ziel) > Math.PI) u.ry.wert %= Math.PI * 2;
  }
}
let zx = 0, zy = 0;
function zeige(name) {
  if (zeigt === name) return;
  zeigt = name;
  runde = name && !offen && !ruhig ? 1 : 0;
  for (const m of wort) {
    const u = m.userData, ja = !!name && u.eingang === name;
    u.vor.ziel = ja && !offen ? .3 : 0;
    // Bei der Anmeldung fallen die anderen Buchstaben aus dem Bild.
    u.fall.ziel = offen && !ja ? 3 : 0;
  }
  const u = name && g[name].userData;
  ort.x.ziel = u ? u.x0 + (offen ? (schmal ? .33 : .37) : 0) : mass.x;
  ort.y.ziel = u ? u.y0 - (offen ? .36 : .56) : mass.y;
  ort.z.ziel = u && !offen ? .3 : 0;
  canvas.style.cursor = name && !offen ? 'pointer' : '';
  lenke(zx, zy);
  los();
}
function passe() {
  const { clientWidth: w, clientHeight: h } = document.body;
  renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  schmal = w / h < .95;
  ordne();
  richte(mass.mx, mass.my, 4.6, 4.6);
  const vorher = zeigt;
  zeigt = undefined;
  zeige(vorher);
  for (const w of Object.values(ort)) w.wert = w.ziel;
  stelle(true);
  renderer.shadowMap.needsUpdate = true;
  los();
}
const strahl = new THREE.Raycaster(), maus = new THREE.Vector2();
function trifft(e) {
  const r = canvas.getBoundingClientRect();
  maus.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
  strahl.setFromCamera(maus, camera);
  return strahl.intersectObjects(wort)[0]?.object.userData.eingang ?? null;
}
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  if (!ruhig) {
    zx = blick.dreh.ziel = (e.clientX / innerWidth - .5) * 2;
    zy = blick.kipp.ziel = (e.clientY / innerHeight - .5) * 2;
    lenke(zx, zy);
  }
  if (!offen && e.target === canvas) zeige(trifft(e));
  los();
});
canvas.addEventListener('click', e => { const n = !offen && trifft(e); if (n) schilder[n].click(); });
for (const [name, el] of Object.entries(schilder)) {
  for (const art of ['pointerenter', 'focus']) el.addEventListener(art, () => zeige(name));
  for (const art of ['pointerleave', 'blur']) el.addEventListener(art, () => { if (!offen) zeige(null); });
}

/* Anmeldung öffnen und schliessen, ohne die Seite neu zu laden */
const TITEL = { privat: 'Privat', projekte: 'Projekte' };
const anmeldung = document.querySelector('form'), eingang = document.querySelector('.eingang');
const anfang = { bereich: document.body.dataset.offen };

function oeffne(name, sofort) {
  offen = name;
  zeigt = undefined;
  zeige(name);
  document.body.dataset.offen = name ?? '';
  anmeldung.inert = !name;
  eingang.inert = !!name;
  stelle(sofort || ruhig);
  los();
}
function wechsle(name) {
  document.title = name ? `${TITEL[name]} anmelden` : 'beuggert.';
  if (name) {
    anmeldung.action = schilder[name].href;
    anmeldung.querySelector('h2').textContent = TITEL[name];
    anmeldung.querySelector('.fehler')?.remove();
    anmeldung.reset();
  }
  oeffne(name);
  tippe();
}
// Auf dem Handy würde der Cursor im Feld sofort die Tastatur öffnen.
function tippe() {
  if (offen && matchMedia('(hover: hover)').matches) anmeldung.querySelector(anmeldung.elements.name.value ? '#password' : '#name').focus({ preventScroll: true });
}
function verlinke(link, name) {
  link.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    try { history.pushState({ bereich: name }, '', link.href); } catch { return; }
    e.preventDefault();
    wechsle(name);
  });
}
for (const [name, el] of Object.entries(schilder)) verlinke(el, name);
const zurueck = anmeldung.querySelector('.zurueck');
verlinke(zurueck, null);
addEventListener('popstate', e => wechsle((e.state ? e.state.bereich : anfang.bereich) || null));
addEventListener('keydown', e => { if (e.key === 'Escape' && offen) zurueck.click(); });

// Sind Name und Passwort ausgefüllt, dreht sich das «g» einmal um sich selbst.
anmeldung.addEventListener('input', () => {
  if (!offen || ruhig) return;
  runde = anmeldung.checkValidity() ? 1 : 0;
  lenke(zx, zy);
  los();
});

addEventListener('resize', passe);
offen = anfang.bereich || null;
passe();
oeffne(offen, true);
for (const m of wort) for (const w of ['rx', 'ry', 'vor', 'fall']) m.userData[w].wert = m.userData[w].ziel;
for (const w of Object.values(ort)) w.wert = w.ziel;
renderer.shadowMap.needsUpdate = true;
// Erst zeigen, wenn das erste Bild gezeichnet ist.
requestAnimationFrame(() => document.documentElement.classList.add('drei'));
tippe();
