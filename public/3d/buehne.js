// Gemeinsame Bühne aller Seiten: weiches Licht, Buchstaben als Körper, Zeichnen nur bei Bewegung.
import * as THREE from './three.module.js';
import { GLYPHEN } from './schrift.js';

export const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function starte(canvas, farbe) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(farbe);
  const camera = new THREE.PerspectiveCamera(28, 1, .1, 200);
  return { renderer, scene, camera };
}

/** Weiches Licht: mehrere schwache Lampen dicht beieinander geben einen weichen Schattenrand. */
export function weicheSonne(scene, { von, farbe, staerke, anzahl, streuung, feld, karte = 1024 }) {
  const ziel = new THREE.Object3D();
  scene.add(ziel);
  const lampen = [];
  for (let i = 0; i < anzahl; i++) {
    const r = streuung * Math.sqrt((i + .5) / anzahl), w = i * 2.39996;
    const l = new THREE.DirectionalLight(farbe, staerke / anzahl);
    l.position.set(von[0] + r * Math.cos(w), von[1], von[2] + r * Math.sin(w));
    l.target = ziel;
    l.castShadow = true;
    l.shadow.mapSize.set(karte, karte);
    l.shadow.radius = 3;
    l.shadow.bias = -.0006;
    l.shadow.normalBias = .02;
    Object.assign(l.shadow.camera, { left: -feld, right: feld, top: feld, bottom: -feld, near: .5, far: 60 });
    scene.add(l);
    lampen.push(l);
  }
  return { ziel, lampen };
}

/** Ein Buchstabe als Körper. Ursprung: Grundlinie links, Tiefe entlang z. */
export function buchstabe(zeichen, { tiefe, fase = .018 }) {
  const pfad = new THREE.ShapePath();
  for (const [art, ...p] of GLYPHEN[zeichen].p) {
    if (art === 'M') pfad.moveTo(...p);
    else if (art === 'L') pfad.lineTo(...p);
    else if (art === 'Q') pfad.quadraticCurveTo(...p);
    else pfad.bezierCurveTo(...p);
  }
  return new THREE.ExtrudeGeometry(pfad.toShapes(), {
    depth: tiefe, curveSegments: 14, bevelEnabled: true, bevelThickness: fase, bevelSize: fase, bevelOffset: -fase, bevelSegments: 4,
  });
}
export const breite = zeichen => GLYPHEN[zeichen].w;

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
