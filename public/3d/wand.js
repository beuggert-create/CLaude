// Alle Seiten hinter der Anmeldung: Das HTML bestimmt, wo etwas liegt. Dieses Skript hängt an
// dieselben Stellen Körper vor die Wand: Buchstaben für Text mit data-block, Platten für Bilder.
import * as THREE from './three.module.js';
import { beleuchte, FARBE, form, lack, lade, MITTE, ruhig, schleife, starte, Weich } from './buehne.js';
import { OBERLAENGE, UNTERLAENGE } from './schrift.js';

const ABSTAND = .34, RADIUS = .088;
const canvas = document.querySelector('canvas'), titel = document.querySelector('h1');
const texte = [...document.querySelectorAll('[data-block]')];
// Fehlt ein Zeichen als Körper, bleibt der ganze Text gewöhnliche Schrift.
const [geht] = await Promise.all([
  Promise.all(texte.map(el => lade(el.textContent))),
  document.fonts.ready,
  ...[...document.images].map(b => b.decode().catch(() => {})),
]);
const alsKoerper = new Set(texte.filter((_, i) => geht[i]));

const { renderer, scene, wand } = starte(canvas);
wand.position.z = -ABSTAND;
const richte = beleuchte(scene);
const bereich = document.body.dataset.bereich;
const STOFFE = {
  titel: lack(FARBE[bereich] ?? FARBE.schwarz),
  eintrag: lack(FARBE.schwarz),
  leer: new THREE.MeshStandardMaterial({ color: '#b9bfc3', roughness: .7, envMapIntensity: .6 }),
};

/* Die Kamera schaut gerade auf die Wand. Durch den verschobenen Bildausschnitt liegt die Ebene
   z = 0 immer genau auf den Pixeln der Seite, auch wenn die Kamera der Maus folgt. */
const kamera = new THREE.PerspectiveCamera();
const blick = { x: new Weich(0, 3), y: new Weich(0, 3) };
let seite, einheit;
function stelle() {
  const { b, h, x: x0, y: y0, weit } = seite, nah = 1, k = nah / weit;
  const x = x0 + blick.x.wert * weit * .07, y = y0 - blick.y.wert * weit * .05;
  kamera.position.set(x, y, weit);
  kamera.updateMatrixWorld();
  kamera.projectionMatrix.makePerspective(-x * k, (b - x) * k, -y * k, (-h - y) * k, nah, weit + 2);
  kamera.projectionMatrixInverse.copy(kamera.projectionMatrix).invert();
}
/** Punkt der Seite in Pixeln, auf der Höhe z vor der Wand und trotzdem an derselben Stelle im Bild. */
function ort(px, py, z) {
  const nah = 1 - z / seite.weit;
  return new THREE.Vector3(seite.x + (px / einheit - seite.x) * nah, seite.y + (-py / einheit - seite.y) * nah, z);
}

const kugel = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 64, 48), lack(FARBE.kugel));
kugel.castShadow = true;
scene.add(kugel);
const lauf = { x: new Weich(0, 5), y: new Weich(0, 5), z: new Weich(0, 5), gross: new Weich(1, 5) };
function schicke(ziel, sofort) {
  for (const [name, w] of Object.entries(lauf)) {
    w.ziel = ziel[name];
    if (sofort) w.wert = w.ziel;
  }
}

/* Aufbau aus den Massen der Seite */
const platten = new Map(), bilder = new Map();
let gruppen = [];
const lage = r => ({ x: r.left + scrollX, y: r.top + scrollY, b: r.width, h: r.height });

function haengeText(el, gruppe) {
  if (!alsKoerper.has(el)) return;
  el.classList.add('koerper');
  const text = el.firstChild, pixel = parseFloat(getComputedStyle(el).fontSize), gross = pixel / einheit;
  // Kleinere Buchstaben hängen näher an der Wand, damit ihr Schatten zu ihnen passt.
  const tief = (el === titel ? ABSTAND : .2) * gross - ABSTAND, strecke = document.createRange();
  let stelle = 0;
  for (const z of text.data) {
    strecke.setStart(text, stelle);
    strecke.setEnd(text, stelle += z.length);
    if (!z.trim()) continue;
    const r = lage(strecke.getBoundingClientRect()), { breite, geometrie } = form(z);
    const grundlinie = r.y + r.h * OBERLAENGE / (OBERLAENGE + UNTERLAENGE);
    const m = new THREE.Mesh(geometrie, STOFFE[el.dataset.block]);
    m.castShadow = true;
    m.position.copy(ort(r.x + breite * pixel / 2, grundlinie - MITTE * pixel, tief));
    m.scale.setScalar(gross);
    const i = gruppe.teile.length;
    gruppe.teile.push({ m, tief, px: r.x + r.b / 2, py: grundlinie - MITTE * pixel, stark: 1, rx: new Weich(0, 5 + i % 3), ry: new Weich(0, 4 + i % 4) });
    scene.add(m);
    const halt = ort(r.x + r.b + .1 * pixel, grundlinie - RADIUS * pixel, tief);
    gruppe.ende = { x: halt.x, y: halt.y, z: tief, gross };
  }
}

/** Abgerundete Platte aus Lack, etwas kleiner angelegt, weil die Fase nach aussen wächst. */
function platte(b, h) {
  const r = .07, f = .022, s = new THREE.Shape(), x = b / 2 - f, y = h / 2 - f;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
    .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ExtrudeGeometry(s, { depth: .04, bevelSize: f, bevelThickness: f, bevelSegments: 6, curveSegments: 12 }).translate(0, 0, -.04 - f);
}
function haengeBild(el, gruppe) {
  const bild = el.querySelector('img'), p = lage(el.getBoundingClientRect());
  if (!bild?.naturalWidth) return;
  const b = lage(bild.getBoundingClientRect()), tief = -.12;
  const m = new THREE.Group();
  platten.get(el)?.dispose();
  platten.set(el, platte(p.b / einheit, p.h / einheit));
  const rahmen = new THREE.Mesh(platten.get(el), STOFFE.eintrag);
  rahmen.castShadow = true;
  if (!bilder.has(bild)) {
    const t = new THREE.Texture(bild);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    bilder.set(bild, new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  }
  // Wie object-fit: cover mit object-position: top.
  const stoff = bilder.get(bild), verhaeltnis = (bild.naturalWidth / bild.naturalHeight) / (b.b / b.h);
  stoff.map.repeat.set(Math.min(1, 1 / verhaeltnis), Math.min(1, verhaeltnis));
  stoff.map.offset.set((1 - stoff.map.repeat.x) / 2, 1 - stoff.map.repeat.y);
  const flaeche = new THREE.Mesh(new THREE.PlaneGeometry(b.b / einheit, b.h / einheit), stoff);
  flaeche.position.z = .003;
  m.add(rahmen, flaeche);
  m.position.copy(ort(p.x + p.b / 2, p.y + p.h / 2, tief));
  gruppe.teile.push({ m, tief, px: p.x + p.b / 2, py: p.y + p.h / 2, stark: .3, rx: new Weich(0, 5), ry: new Weich(0, 5) });
  scene.add(m);
  el.classList.add('koerper');
}

const quellen = [titel, ...document.querySelectorAll('[data-hebt]')];
function baue() {
  for (const g of gruppen) for (const { m } of g.teile) scene.remove(m);
  einheit = parseFloat(getComputedStyle(titel).fontSize);
  const { clientWidth: w } = document.documentElement, { offsetHeight: h } = document.body;
  const b = w / einheit, hoch = h / einheit;
  seite = { b, h: hoch, x: b * .45, y: -Math.min(hoch, innerHeight / einheit) * .45, weit: Math.max(7, Math.max(b, hoch) * 1.4) };
  renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 2, 8192 / h));
  renderer.setSize(w, h, false);
  gruppen = quellen.map((el, i) => {
    const g = { teile: [], vor: gruppen[i]?.vor ?? new Weich(0, 7), ende: null };
    for (const t of el.matches('[data-block]') ? [el] : el.querySelectorAll('[data-block]')) haengeText(t, g);
    for (const p of el.querySelectorAll('.bild')) haengeBild(p, g);
    return g;
  });
  kugel.visible = !!gruppen[0].ende;
  if (kugel.visible) schicke(gruppen[0].ende, true);
  richte(b / 2, -hoch / 2, b / 2 + .6, hoch / 2 + .6);
  renderer.shadowMap.needsUpdate = true;
  los();
}

const los = schleife(dt => {
  let kippt = false, koerper = false;
  for (const w of Object.values(blick)) kippt = w.schritt(dt) || kippt;
  for (const w of Object.values(lauf)) koerper = w.schritt(dt) || koerper;
  for (const g of gruppen) {
    koerper = g.vor.schritt(dt) || koerper;
    for (const { m, tief, rx, ry } of g.teile) {
      koerper = [rx.schritt(dt), ry.schritt(dt)].some(Boolean) || koerper;
      m.position.z = tief + g.vor.wert;
      m.rotation.set(rx.wert, ry.wert, 0);
    }
  }
  // Unterwegs macht die Kugel einen Bogen nach vorn, vor den Buchstaben durch.
  const rest = Math.hypot(lauf.x.ziel - lauf.x.wert, lauf.y.ziel - lauf.y.wert);
  kugel.position.set(lauf.x.wert, lauf.y.wert, lauf.z.wert + Math.min(rest * .5, .45));
  kugel.scale.setScalar(lauf.gross.wert);
  if (koerper) renderer.shadowMap.needsUpdate = true;
  stelle();
  renderer.render(scene, kamera);
  return kippt || koerper;
});

/* Zeigen oder Ansteuern holt einen Eintrag nach vorn, die Kugel geht an sein Ende. */
quellen.forEach((el, i) => {
  if (!el.matches('a')) return;
  const hole = ja => {
    const g = gruppen[i];
    g.vor.ziel = ja ? .16 : 0;
    if (kugel.visible && g.ende) schicke(ja ? { ...g.ende, z: g.ende.z + .16 } : gruppen[0].ende);
    los();
  };
  for (const art of ['pointerenter', 'focus']) el.addEventListener(art, () => hole(true));
  for (const art of ['pointerleave', 'blur']) el.addEventListener(art, () => hole(false));
});
if (!ruhig) addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  blick.x.ziel = (e.clientX / innerWidth - .5) * 2;
  blick.y.ziel = (e.clientY / innerHeight - .5) * 2;
  // Jeder Körper neigt sich zur Maus.
  for (const { px, py, stark, rx, ry } of gruppen.flatMap(g => g.teile)) {
    ry.ziel = THREE.MathUtils.clamp((e.pageX - px) / innerWidth * 1.6, -1, 1) * .5 * stark;
    rx.ziel = THREE.MathUtils.clamp((e.pageY - py) / innerHeight * 1.6, -1, 1) * .3 * stark;
  }
  los();
});

baue();
// Erst zeigen, wenn das erste Bild gezeichnet ist.
requestAnimationFrame(() => document.documentElement.classList.add('drei'));
new ResizeObserver(baue).observe(document.body);
