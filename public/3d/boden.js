// Alle Seiten hinter der Anmeldung: Das HTML bestimmt, wo etwas liegt. Dieses Skript legt an
// dieselben Stellen Körper auf den Boden: Buchstaben für Text mit data-block, Platten für Bilder.
import * as THREE from './three.module.js';
import { buchstabe, ruhig, schleife, starte, Weich, weicheSonne } from './buehne.js';
import { GLYPHEN, OBERLAENGE, UNTERLAENGE } from './schrift.js';

const TIEFE = .3, FLACH = .05, PLATTE = .16;
const canvas = document.querySelector('canvas');
const titel = document.querySelector('h1');
const farbe = name => getComputedStyle(document.body).getPropertyValue(name).trim();
const { renderer, scene } = starte(canvas, farbe('--boden'));

const stoff = (color, roughness = .6) => new THREE.MeshStandardMaterial({ color, roughness });
const STOFFE = { boden: stoff(farbe('--boden')), eintrag: stoff(farbe('--eintrag'), .45), platte: stoff('#fff4e4', .5) };
const boden = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), stoff(farbe('--boden'), .9));
boden.receiveShadow = true;
scene.add(boden);
scene.add(new THREE.HemisphereLight('#fff6ec', farbe('--boden'), .75));
const lichter = [
  weicheSonne(scene, { von: [-7, 7.5, -4.5], farbe: '#fff0dc', staerke: 3.1, anzahl: 4, streuung: .7, feld: 1, karte: 2048 }),
  ...[[6, 8, 5], [-3, 9, 7], [2, 10, -7]].map(von =>
    weicheSonne(scene, { von, farbe: '#fff0e4', staerke: .42, anzahl: 1, streuung: 0, feld: 1, karte: 1024 })),
];
const lampen = lichter.flatMap(l => l.lampen.map(lampe => ({ lampe, ziel: l.ziel, von: lampe.position.clone() })));

/* Die Kamera steht südlich der Mitte und schaut senkrecht nach unten. Durch den verschobenen
   Bildausschnitt liegt der Boden genau auf den Pixeln der Seite, und man sieht trotzdem die
   Vorderseiten der Buchstaben. */
const kamera = new THREE.PerspectiveCamera();
kamera.up.set(0, 0, -1);
const neige = { x: new Weich(0, 3), z: new Weich(0, 3) };
let seite, einheit;
function stelle() {
  const { b, h } = seite, hoch = Math.max(8, Math.max(b, h) * 1.3), nah = 1;
  const x = b * .42 + neige.x.wert * hoch * .1, z = h / 2 + hoch * (.5 + neige.z.wert * .08);
  kamera.position.set(x, hoch, z);
  kamera.lookAt(x, 0, z);
  kamera.updateMatrixWorld();
  const k = nah / hoch;
  kamera.projectionMatrix.makePerspective(-x * k, (b - x) * k, z * k, (z - h) * k, nah, hoch + 2);
  kamera.projectionMatrixInverse.copy(kamera.projectionMatrix).invert();
}

/* Kugel: der Punkt hinter dem Titel. In der schrägen Ansicht würde sie zum Ei, darum ist sie
   etwas gestaucht. Sie rollt am rechten Rand entlang zum gewählten Eintrag. */
const kugel = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), stoff('#fff4e4', .28));
kugel.castShadow = kugel.receiveShadow = true;
scene.add(kugel);
const weg = new Weich(0, 3.4);
let ruhe, kurve;
function rolleZu(ziel) {
  const von = kugel.position.clone();
  if (von.distanceTo(ziel) < .01) return;
  const rand = Math.max(von.x, ziel.x) + .3;
  kurve = new THREE.CatmullRomCurve3([von, new THREE.Vector3(rand, von.y, von.z + (ziel.z - von.z) * .3), new THREE.Vector3(rand, ziel.y, von.z + (ziel.z - von.z) * .75), ziel], false, 'centripetal');
  weg.wert = 0;
  weg.ziel = 1;
}

/* Aufbau aus den Massen der Seite */
const formen = new Map();
const form = z => formen.get(z) ?? formen.set(z, buchstabe(z, { tiefe: 1, fase: .018 }).rotateX(-Math.PI / 2)).get(z);
const wuerfel = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
const flaeche = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const bilder = new Map();
let gruppen = [];

const lage = r => ({ x: r.left + scrollX, y: r.top + scrollY, b: r.width, h: r.height });

function legeText(el, gruppe) {
  const text = el.firstChild, art = el.dataset.block;
  const zeichen = [...text.data];
  // Fehlt ein Umriss, bleibt der ganze Text gewöhnliche Schrift.
  if (zeichen.some(z => z.trim() && !GLYPHEN[z])) return;
  el.classList.add('koerper');
  const gross = parseFloat(getComputedStyle(el).fontSize) / einheit;
  const bereich = document.createRange();
  let stelle = 0, ende;
  for (const z of zeichen) {
    bereich.setStart(text, stelle);
    bereich.setEnd(text, stelle += z.length);
    const r = lage(bereich.getBoundingClientRect());
    if (!GLYPHEN[z]) continue;
    const m = new THREE.Mesh(form(z), art === 'eintrag' ? STOFFE.eintrag : STOFFE.boden);
    m.castShadow = m.receiveShadow = true;
    m.position.set(r.x / einheit, 0, (r.y + r.h * OBERLAENGE / (OBERLAENGE + UNTERLAENGE)) / einheit);
    m.scale.set(gross, gross * (art === 'leer' ? FLACH : TIEFE), gross);
    gruppe.add(m);
    ende = { x: (r.x + r.b) / einheit, z: m.position.z, gross };
  }
  return ende;
}
function legePlatte(el, gruppe) {
  const bild = el.querySelector('img'), p = lage(el.getBoundingClientRect());
  const mitte = r => [(r.x + r.b / 2) / einheit, (r.y + r.h / 2) / einheit];
  const [x, z] = mitte(p);
  const platte = new THREE.Mesh(wuerfel, STOFFE.platte);
  platte.position.set(x, 0, z);
  platte.scale.set(p.b / einheit, PLATTE, p.h / einheit);
  platte.castShadow = platte.receiveShadow = true;
  gruppe.add(platte);
  if (!bild?.naturalWidth) return;
  if (!bilder.has(bild)) {
    const t = new THREE.Texture(bild);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    bilder.set(bild, new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  }
  const b = lage(bild.getBoundingClientRect());
  const m = new THREE.Mesh(flaeche, bilder.get(bild));
  m.position.set(mitte(b)[0], PLATTE + .003, mitte(b)[1]);
  m.scale.set(b.b / einheit, 1, b.h / einheit);
  gruppe.add(m);
  el.classList.add('koerper');
}

function baue() {
  for (const g of gruppen) scene.remove(g);
  einheit = parseFloat(getComputedStyle(titel).fontSize);
  const { clientWidth: w } = document.documentElement, { offsetHeight: h } = document.body;
  seite = { b: w / einheit, h: h / einheit };
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2, 8192 / h));
  renderer.setSize(w, h, false);

  gruppen = [...document.querySelectorAll('[data-hebt], h1')].map(el => {
    const g = new THREE.Group();
    g.userData = { el, hub: el.gruppe?.userData.hub ?? new Weich(0, 9) };
    el.gruppe = g;
    for (const t of el.matches('[data-block]') ? [el] : el.querySelectorAll('[data-block]')) g.userData.ende = legeText(t, g);
    for (const p of el.querySelectorAll('.bild')) legePlatte(p, g);
    scene.add(g);
    return g;
  });

  const { ende } = titel.gruppe.userData;
  kugel.visible = !!ende;
  if (ende) {
    ruhe = punkt(ende);
    kugel.scale.set(.1, .07, .085);
    kugel.position.copy(ruhe);
    weg.wert = weg.ziel = 0;
    kurve = null;
  }
  const feld = Math.hypot(seite.b, seite.h) / 2 + .5;
  for (const { lampe, ziel, von } of lampen) {
    ziel.position.set(seite.b / 2, 0, seite.h / 2);
    lampe.position.copy(von).multiplyScalar(Math.max(1, feld / 5)).add(ziel.position);
    Object.assign(lampe.shadow.camera, { left: -feld, right: feld, top: feld, bottom: -feld, far: feld * 6 + 30 });
    lampe.shadow.camera.updateProjectionMatrix();
  }
  renderer.shadowMap.needsUpdate = true;
  los();
}
const punkt = e => new THREE.Vector3(e.x + .14, .07, e.z - .085);

const los = schleife(dt => {
  let kippt = false, koerper = false;
  for (const w of Object.values(neige)) kippt = w.schritt(dt) || kippt;
  for (const g of gruppen) {
    koerper = g.userData.hub.schritt(dt) || koerper;
    g.position.y = g.userData.hub.wert;
  }
  const rollt = kurve && weg.schritt(dt);
  if (rollt) kurve.getPoint(weg.wert, kugel.position);
  if (koerper || rollt) renderer.shadowMap.needsUpdate = true;
  stelle();
  renderer.render(scene, kamera);
  return kippt || koerper || rollt;
});

/* Zeigen oder Ansteuern hebt einen Eintrag an. */
for (const el of document.querySelectorAll('a[data-hebt]')) {
  const hebe = ja => {
    const { hub, ende } = el.gruppe.userData;
    hub.ziel = ja ? .16 : 0;
    if (kugel.visible && ende) rolleZu(ja ? punkt(ende) : ruhe);
    los();
  };
  for (const art of ['pointerenter', 'focus']) el.addEventListener(art, () => hebe(true));
  for (const art of ['pointerleave', 'blur']) el.addEventListener(art, () => hebe(false));
}
if (!ruhig) addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  neige.x.ziel = (e.clientX / innerWidth - .5) * 2;
  neige.z.ziel = (e.clientY / innerHeight - .5) * 2;
  los();
});

await document.fonts.ready;
await Promise.all([...document.images].map(b => b.decode().catch(() => {})));
baue();
document.documentElement.classList.add('drei');
new ResizeObserver(baue).observe(document.body);
