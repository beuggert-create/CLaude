#!/usr/bin/env python3
"""Berechnet die runden Buchstaben in public/3d/rund/ aus Instrument Sans 700.

Über jeden Umriss wird eine Haut gespannt und aufgeblasen (Poisson-Gleichung auf einem
Dreiecksnetz). z² = 2 c² u ergibt bei gleichmässiger Strichbreite einen runden Querschnitt.
Nur nötig, wenn Zeichen dazukommen:  pip install fonttools brotli numpy scipy shapely
"""
import base64
import json
from pathlib import Path

import numpy as np
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
from scipy.spatial import Delaunay
from shapely import contains_xy
from shapely.geometry import Polygon

ZEICHEN = (''.join(map(chr, range(0x21, 0x7f))) + 'ÄÖÜÉÈÀÇÅÆØÑÊÂÔÎÛËÏäöüéèàçåæøñêâôîûëïáíóúãõìòùœß«»–—‘’“”„…·°')
WURZEL = Path(__file__).resolve().parent.parent / 'public'
C = .92  # 1 wäre ein Kreis


def zeichnung(gset, name):
    """Umrisse eines Zeichens als Punktlisten, Einheit 1 = Geviert."""
    stift = DecomposingRecordingPen(gset)
    gset[name].draw(stift)
    ringe = []
    for art, p in stift.value:
        if art == 'moveTo':
            ringe.append([p[0]])
        elif art == 'lineTo':
            ringe[-1].append(p[0])
        elif art == 'qCurveTo':
            if p[-1] is None:  # geschlossene Kurve ohne Punkt auf der Linie
                p = (*p[:-1], tuple((a + b) / 2 for a, b in zip(p[-2], p[0])))
                ringe.append([p[-1]])
            for i, k in enumerate(p[:-1]):
                ende = p[-1] if i == len(p) - 2 else tuple((a + b) / 2 for a, b in zip(k, p[i + 1]))
                s, k, e = np.array(ringe[-1][-1]), np.array(k), np.array(ende)
                ringe[-1] += [tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * k + t * t * e) for t in np.linspace(0, 1, 13)[1:]]
    return [np.array(r) / 1000 for r in ringe if len(r) > 2]


def flaeche(ringe):
    """Füllregel der Schrift: Umrisse im einen Drehsinn füllen, im anderen schneiden aus."""
    def drehsinn(r):
        x, y = r.T
        return np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)
    # Zusammengesetzte Zeichen drehen anders herum: der grösste Umriss gibt den Sinn vor
    sinn = np.sign(max((drehsinn(r) for r in ringe), key=abs))
    voll = Polygon()
    for r in ringe:
        if drehsinn(r) * sinn > 0:
            voll = voll.union(Polygon(r).buffer(0))
    for r in ringe:
        if drehsinn(r) * sinn < 0:
            voll = voll.difference(Polygon(r).buffer(0))
    # Ecken aussen und innen runden, dünne Zeichen weniger stark
    for e in (.022, .012, .005, 0):
        rund = voll.buffer(-e).buffer(e).buffer(.012).buffer(-.012)
        if rund.area > voll.area * .97 or e == 0:
            return rund


def blase(f):
    """Punkte der Vorderseite, ihre Normalen und die Dreiecke."""
    punkte, rand = [], 0
    for i, d in enumerate((0, .003, .009, .019, .034)):
        q = f.buffer(-d) if d else f
        for t in getattr(q, 'geoms', [q]):
            if t.is_empty:
                continue
            for ring in (t.exterior, *t.interiors):
                n = max(8, round(ring.length / (.012 if d < .01 else .016)))
                punkte += [ring.interpolate(k / n, normalized=True).coords[0] for k in range(n)]
        if i == 0:
            rand = len(punkte)
    x0, y0, x1, y1 = f.bounds
    h = .019
    x, y = np.meshgrid(np.arange(x0, x1 + h, h), np.arange(y0, y1 + h, h))
    x[::2] += h / 2
    innen = contains_xy(f.buffer(-.045), x, y)
    p = np.array(punkte + list(zip(x[innen], y[innen])))
    t = Delaunay(p).simplices
    m = p[t].mean(1)
    t = t[contains_xy(f, m[:, 0], m[:, 1])]

    a, b, c = (p[t[:, i]] for i in range(3))
    doppelt = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    t, doppelt = t[np.abs(doppelt) > 1e-9], doppelt[np.abs(doppelt) > 1e-9]
    t[doppelt < 0] = t[doppelt < 0][:, [0, 2, 1]]
    doppelt = np.abs(doppelt)
    a, b, c = (p[t[:, i]] for i in range(3))
    kante = lambda u, v: np.stack([u[:, 1] - v[:, 1], v[:, 0] - u[:, 0]], 1)
    grad = np.stack([kante(b, c), kante(c, a), kante(a, b)], 1) / doppelt[:, None, None]

    n = len(p)
    k = np.einsum('tid,tjd,t->tij', grad, grad, doppelt / 2)
    k = coo_matrix((k.ravel(), (np.repeat(t, 3, 1).ravel(), np.tile(t, (1, 3)).ravel())), (n, n)).tocsr()
    kraft = np.zeros(n)
    np.add.at(kraft, t.ravel(), np.repeat(doppelt / 6, 3))
    frei = np.isin(np.arange(n), t)
    frei[:rand] = False
    u = np.zeros(n)
    u[frei] = spsolve(k[frei][:, frei], kraft[frei])

    steigung, gewicht = np.zeros((n, 2)), np.zeros(n)
    for i in range(3):
        np.add.at(steigung, t[:, i], np.einsum('tid,ti->td', grad, u[t]) * doppelt[:, None])
        np.add.at(gewicht, t[:, i], doppelt)
    steigung /= np.maximum(gewicht, 1e-12)[:, None]
    z = C * np.sqrt(np.maximum(2 * u, 0))
    normal = np.column_stack([-C * C * steigung, z])
    normal /= np.maximum(np.linalg.norm(normal, axis=1), 1e-9)[:, None]
    return np.column_stack([p, z]), normal, t


def main():
    schrift = TTFont(WURZEL / 'fonts' / 'instrument-sans.woff2')
    schrift = instantiateVariableFont(schrift, {a.axisTag: 700 if a.axisTag == 'wght' else a.defaultValue for a in schrift['fvar'].axes})
    namen, gset = schrift.getBestCmap(), schrift.getGlyphSet()
    text = lambda feld, typ: base64.b64encode(feld.astype(typ).tobytes()).decode()
    da = []
    for zeichen in ZEICHEN:
        if ord(zeichen) not in namen:
            continue
        p, n, t = blase(flaeche(zeichnung(gset, namen[ord(zeichen)])))
        (WURZEL / '3d' / 'rund' / f'{ord(zeichen):x}.js').write_text(
            f"export const breite = {gset[namen[ord(zeichen)]].width / 1000};\n"
            f"export const punkte = '{text(np.round(p * 1e4), '<i2')}';\n"
            f"export const normalen = '{text(np.round(n * 127), 'i1')}';\n"
            f"export const dreiecke = '{text(t, '<u2')}';\n")
        da.append(zeichen)
    print(len(da), 'Zeichen')
    hhea = schrift['hhea']
    (WURZEL / '3d' / 'schrift.js').write_text(
        '// Erzeugt von tools/rund.py aus Instrument Sans 700 (SIL Open Font License), Einheit: 1 = Geviert.\n'
        f'export const OBERLAENGE = {hhea.ascent / 1000}, UNTERLAENGE = {-hhea.descent / 1000};\n'
        f'export const ZEICHEN = new Set({json.dumps("".join(da), ensure_ascii=False)});\n')


main()
