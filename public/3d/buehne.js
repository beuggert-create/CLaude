// Gemeinsame Bühne aller Seiten: ein helles Studio, lackierte Buchstaben, Zeichnen nur bei Bewegung.
import * as THREE from './three.module.js';
import { ZEICHEN } from './schrift.js';

export const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const GRUND = '#dcdfe1';
export const FARBE = { schwarz: '#0b0c0e', privat: '#0a4fa3', projekte: '#ffbe12', kugel: '#d2321c' };

export function starte(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(GRUND);
  scene.environment = spiegelung(renderer);
  const wand = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: GRUND, roughness: 1, envMapIntensity: .35 }));
  wand.scale.set(400, 400, 1);
  wand.receiveShadow = true;
  scene.add(wand);
  return { renderer, scene, wand };
}

/** Was sich im Lack spiegelt: ein dunkler Raum mit grossen Leuchten. */
function spiegelung(renderer) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color('#5d6468');
  for (const [farbe, hell, b, h, ...ort] of [
    ['#ffffff', 9, 9, 2.4, 0, 7, 4],
    ['#ffffff', 5, 2, 8, -8, 1.5, 3],
    ['#dcecff', 3, 1.2, 7, 8, 0, 4],
    ['#ffffff', 1.6, 14, 2, 0, -6, 4],
  ]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(b, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(farbe).multiplyScalar(hell), side: THREE.DoubleSide }));
    m.position.set(...ort);
    m.lookAt(0, 0, 0);
    studio.add(m);
  }
  return new THREE.PMREMGenerator(renderer).fromScene(studio, .015).texture;
}

/** Weiches Licht: mehrere schwache Lampen dicht beieinander geben einen weichen Schattenrand. */
export function beleuchte(scene, karte = 1024) {
  const ziel = new THREE.Object3D(), lampen = [];
  scene.add(ziel);
  for (const { von, staerke, anzahl } of [{ von: [-3.2, 7, 7], staerke: 2.1, anzahl: 6 }, { von: [3, 4, 8], staerke: .5, anzahl: 2 }]) {
    for (let i = 0; i < anzahl; i++) {
      const r = 1.1 * Math.sqrt((i + .5) / anzahl), w = i * 2.39996;
      const lampe = new THREE.DirectionalLight('#ffffff', staerke / anzahl);
      lampe.target = ziel;
      lampe.castShadow = true;
      lampe.shadow.mapSize.set(karte, karte);
      lampe.shadow.radius = 3;
      lampe.shadow.bias = -.0006;
      lampe.shadow.normalBias = .02;
      scene.add(lampe);
      lampen.push({ lampe, von: new THREE.Vector3(von[0] + r * Math.cos(w), von[1], von[2] + r * Math.sin(w)) });
    }
  }
  /** Richtet alle Lampen auf einen Ausschnitt der Wand. */
  return (x, y, feldB, feldH) => {
    ziel.position.set(x, y, 0);
    const weit = Math.max(1, Math.hypot(feldB, feldH) / 5);
    for (const { lampe, von } of lampen) {
      lampe.position.copy(von).multiplyScalar(weit).add(ziel.position);
      Object.assign(lampe.shadow.camera, { left: -feldB, right: feldB, top: feldH, bottom: -feldH, near: .5, far: 24 * weit });
      lampe.shadow.camera.updateProjectionMatrix();
    }
  };
}

export const lack = color => new THREE.MeshPhysicalMaterial({ color, roughness: .34, clearcoat: 1, clearcoatRoughness: .035 });

/* Buchstaben: Jede Datei in rund/ enthält die gewölbte Vorderseite, die Rückseite ist ihr Spiegelbild. */
export const MITTE = .24; // halbe Höhe der Kleinbuchstaben, um diesen Punkt drehen sie sich
const formen = new Map();

/** Lädt alle Zeichen eines Texts. Gibt es eines nicht als Körper, ist das Ergebnis false. */
export async function lade(text) {
  const noetig = [...new Set(text)].filter(z => z.trim());
  if (!noetig.every(z => ZEICHEN.has(z))) return false;
  await Promise.all(noetig.map(async z => {
    if (formen.has(z)) return;
    const datei = await import(`./rund/${z.codePointAt(0).toString(16)}.js`);
    formen.set(z, { breite: datei.breite, geometrie: koerper(datei) });
  }));
  return true;
}
export const form = z => formen.get(z);

const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
function koerper({ breite, punkte, normalen, dreiecke }) {
  const p = new Int16Array(bytes(punkte)), n = new Int8Array(bytes(normalen)), d = new Uint16Array(bytes(dreiecke));
  const ort = new Float32Array(p.length * 2), normal = new Float32Array(p.length * 2), index = [];
  const versatz = [breite / 2, MITTE, 0];
  for (let i = 0; i < p.length; i++) {
    const seite = i % 3 === 2 ? -1 : 1;
    ort[i] = p[i] / 1e4 - versatz[i % 3];
    normal[i] = n[i] / 127;
    ort[i + p.length] = ort[i] * seite;
    normal[i + p.length] = normal[i] * seite;
  }
  const hinten = p.length / 3;
  for (let i = 0; i < d.length; i += 3) index.push(d[i], d[i + 1], d[i + 2], d[i] + hinten, d[i + 2] + hinten, d[i + 1] + hinten);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(ort, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setIndex(index);
  return geo;
}

/** Nähert Werte weich an ihr Ziel an und zeichnet nur, solange sich etwas bewegt. */
export function schleife(zeichne) {
  let laeuft = false, vorher = 0;
  const schritt = jetzt => {
    // Der erste Zeitstempel kann knapp vor performance.now() liegen.
    const dt = Math.min(Math.max(jetzt - vorher, 0) / 1000, .05);
    vorher = jetzt;
    if (zeichne(dt)) requestAnimationFrame(schritt);
    else laeuft = false;
  };
  return () => {
    if (laeuft) return;
    laeuft = true;
    vorher = performance.now();
    requestAnimationFrame(schritt);
  };
}
export class Weich {
  constructor(wert, tempo = 6) { this.wert = this.ziel = wert; this.tempo = tempo; }
  schritt(dt) {
    const d = this.ziel - this.wert;
    if (Math.abs(d) < .0004) { this.wert = this.ziel; return false; }
    this.wert = ruhig ? this.ziel : this.wert + d * (1 - Math.exp(-this.tempo * dt));
    return true;
  }
}
