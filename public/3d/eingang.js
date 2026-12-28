// Startseite und Anmeldung: Der Name liegt als Buchstabenblöcke auf dem Boden. Die zwei «g»
// sind die Eingänge, der Punkt ist eine Kugel und rollt zu dem «g», das man wählt.
import * as THREE from './three.module.js';
import { breite, buchstabe, ruhig, schleife, starte, Weich, weicheSonne } from './buehne.js';

const ROT = '#d23a22', BLAU = '#0a4a86', GELB = '#ffc72e', WEISS = '#fff4e4';
const TIEFE = .3;
const canvas = document.querySelector('canvas');
const { renderer, scene, camera } = starte(canvas, ROT);

const stoff = (farbe, rauh = .55) => new THREE.MeshStandardMaterial({ color: farbe, roughness: rauh });
const boden = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), stoff(ROT, .9));
boden.receiveShadow = true;
scene.add(boden);

const sonne = weicheSonne(scene, { von: [-7, 7.5, -4.5], farbe: '#fff0dc', staerke: 3.1, anzahl: 5, streuung: .7, feld: 4.6, karte: 2048 });
const himmel = [[6, 8, 5], [-3, 9, 7], [2, 10, -7], [8, 7, -3]].map(von =>
  weicheSonne(scene, { von, farbe: '#ffe3d6', staerke: .32, anzahl: 1, streuung: 0, feld: 5, karte: 1024 }));
scene.add(new THREE.HemisphereLight('#fff1e6', ROT, .75));

const wort = [...'beuggert'].map((z, i) => {
  const eingang = i === 3 ? 'privat' : i === 4 ? 'projekte' : null;
  const m = new THREE.Mesh(
    buchstabe(z, { tiefe: TIEFE }).rotateX(-Math.PI / 2),
    stoff(eingang === 'privat' ? BLAU : eingang === 'projekte' ? GELB : ROT, eingang ? .38 : .6));
  m.castShadow = m.receiveShadow = true;
  m.userData = { z, eingang, hub: new Weich(0, 9) };
  scene.add(m);
  return m;
});
const g = { privat: wort[3], projekte: wort[4] };
const RADIUS = .105;
const kugel = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 48, 32), stoff(WEISS, .28));
kugel.castShadow = kugel.receiveShadow = true;
scene.add(kugel);

/* Anordnung: eine Zeile, auf schmalen Schirmen zwei («beug» und «gert.»), je mit einem «g». */
let schmal, mass, bahn;
function ordne() {
  const zeilen = schmal ? [[0, 4], [4, 8]] : [[0, 8]];
  zeilen.forEach(([a, b], n) => {
    let x = 0;
    for (const m of wort.slice(a, b)) { m.position.set(x, 0, n * 1.12); x += breite(m.userData.z) - .012; }
  });
  const letzter = wort[7].position;
  const punkt = new THREE.Vector3(letzter.x + breite('t') + .13, RADIUS, letzter.z - RADIUS);
  const mitte = m => m.position.x + breite('g') / 2;
  // Die Kugel läuft auf einer einzigen Spur: Ruheplatz, vor das gelbe «g», vor das blaue «g».
  const vorne = m => new THREE.Vector3(mitte(m), RADIUS, m.position.z + .4);
  const ecken = schmal
    ? [punkt, new THREE.Vector3(punkt.x - .1, RADIUS, punkt.z + .42), vorne(g.projekte), new THREE.Vector3(-.3, RADIUS, punkt.z + .3), new THREE.Vector3(-.32, RADIUS, .32), vorne(g.privat)]
    : [punkt, new THREE.Vector3(punkt.x - .25, RADIUS, .3), new THREE.Vector3(punkt.x - .7, RADIUS, .4), vorne(g.projekte), vorne(g.privat)];
  const kurve = new THREE.CatmullRomCurve3(ecken, false, 'centripetal');
  const n = ecken.length - 1;
  bahn = { kurve, ruhe: 0, projekte: (schmal ? 2 : 3) / n, privat: 1 };
  mass = schmal ? { b: 2.42, x: 1.2, z: .5, h: 2.0 } : { b: punkt.x + RADIUS, x: (punkt.x + RADIUS) / 2, z: 0, h: .9 };
}

/* Kamera */
const blick = { x: new Weich(0, 4), z: new Weich(0, 4), weit: new Weich(8, 4), hoch: new Weich(55, 4), dreh: new Weich(0, 3), kipp: new Weich(0, 3) };
let offen = null, zeigt = null;
function stelle(sofort) {
  const halb = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  if (offen) {
    const m = g[offen];
    const nah = schmal ? 5.3 : 3.5;
    blick.x.ziel = m.position.x + breite('g') / 2 - (schmal ? 0 : nah * halb * camera.aspect * .42);
    blick.z.ziel = m.position.z - .1 + (schmal ? .72 : .02);
    blick.weit.ziel = nah;
    blick.hoch.ziel = schmal ? 66 : 52;
  } else {
    blick.x.ziel = mass.x;
    blick.z.ziel = mass.z + (schmal ? .12 : -.2);
    blick.weit.ziel = Math.max(mass.b * (schmal ? 1.07 : 1.13) / (2 * halb * camera.aspect), mass.h * 1.9 / (2 * halb)) + .35;
    blick.hoch.ziel = schmal ? 62 : 54;
  }
  if (sofort) for (const w of Object.values(blick)) w.wert = w.ziel;
}

const weg = new Weich(0, 3.2);
const schilder = { privat: document.querySelector('.privat-ort'), projekte: document.querySelector('.projekte-ort') };
const v = new THREE.Vector3();
function beschrifte() {
  if (schmal) { for (const el of Object.values(schilder)) el.style.translate = ''; return; }
  const { clientWidth: w, clientHeight: h } = canvas;
  for (const [name, el] of Object.entries(schilder)) {
    const m = g[name];
    v.set(m.position.x + breite('g') / 2, 0, m.position.z + .62).project(camera);
    const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
    el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
  }
}

const los = schleife(dt => {
  let bewegt = false;
  for (const w of Object.values(blick)) bewegt = w.schritt(dt) || bewegt;
  let koerper = false;
  for (const m of wort) {
    koerper = m.userData.hub.schritt(dt) || koerper;
    m.position.y = m.userData.hub.wert;
  }
  const rollt = weg.schritt(dt);
  bahn.kurve.getPoint(weg.wert, kugel.position);
  if (koerper || rollt) renderer.shadowMap.needsUpdate = true;
  const kipp = THREE.MathUtils.degToRad(blick.hoch.wert + blick.kipp.wert * 5), dreh = blick.dreh.wert * .16, r = blick.weit.wert;
  camera.position.set(blick.x.wert + Math.sin(dreh) * Math.cos(kipp) * r, Math.sin(kipp) * r, blick.z.wert + Math.cos(dreh) * Math.cos(kipp) * r);
  camera.lookAt(blick.x.wert, 0, blick.z.wert);
  camera.updateMatrixWorld();
  beschrifte();
  renderer.render(scene, camera);
  return bewegt || koerper || rollt;
});

function passe() {
  const { clientWidth: w, clientHeight: h } = document.body;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  schmal = w / h < .95;
  ordne();
  for (const l of [sonne, ...himmel]) l.ziel.position.set(mass.x, 0, mass.z);
  for (const l of [sonne, ...himmel].flatMap(x => x.lampen)) {
    l.userData.von ??= l.position.clone();
    l.position.copy(l.userData.von).add(l.target.position);
  }
  stelle(true);
  renderer.shadowMap.needsUpdate = true;
  los();
}

function zeige(name) {
  if (zeigt === name) return;
  zeigt = name;
  // Bei der Anmeldung versinken alle anderen Buchstaben im Boden.
  for (const m of wort) m.userData.hub.ziel = m.userData.eingang === name && name ? .2 : offen ? -TIEFE - .1 : 0;
  weg.ziel = name ? bahn[name] : bahn.ruhe;
  canvas.style.cursor = name && !offen ? 'pointer' : '';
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
    blick.dreh.ziel = (e.clientX / innerWidth - .5) * 2 * (offen ? .4 : 1);
    blick.kipp.ziel = (e.clientY / innerHeight - .5) * 2 * (offen ? .4 : 1);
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
const form = document.querySelector('form'), eingang = document.querySelector('.eingang');
const anfang = { bereich: document.body.dataset.offen };

function oeffne(name, sofort) {
  offen = name;
  zeigt = undefined;
  zeige(name);
  document.body.dataset.offen = name ?? '';
  form.inert = !name;
  eingang.inert = !!name;
  stelle(sofort || ruhig);
  los();
}
function wechsle(name) {
  document.title = name ? `${TITEL[name]} anmelden` : 'beuggert.';
  if (name) {
    form.action = schilder[name].href;
    form.querySelector('h2').textContent = TITEL[name];
    form.querySelector('.fehler')?.remove();
    form.reset();
  }
  oeffne(name);
  tippe();
}
// Auf dem Handy würde der Cursor im Feld sofort die Tastatur öffnen.
function tippe() {
  if (offen && matchMedia('(hover: hover)').matches) form.querySelector(form.elements.name.value ? '#password' : '#name').focus({ preventScroll: true });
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
const zurueck = form.querySelector('.zurueck');
verlinke(zurueck, null);
addEventListener('popstate', e => wechsle((e.state ? e.state.bereich : anfang.bereich) || null));
addEventListener('keydown', e => { if (e.key === 'Escape' && offen) zurueck.click(); });

// Sind Name und Passwort ausgefüllt, springt das «g» auf.
form.addEventListener('input', () => {
  if (offen) { g[offen].userData.hub.ziel = form.checkValidity() ? .34 : .2; los(); }
});

addEventListener('resize', passe);
document.documentElement.classList.add('drei');
offen = anfang.bereich || null;
passe();
oeffne(offen, true);
for (const m of wort) m.userData.hub.wert = m.userData.hub.ziel;
weg.wert = weg.ziel;
renderer.shadowMap.needsUpdate = true;
tippe();
