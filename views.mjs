const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

const TITLES = { privat: 'Privat', projekte: 'Projekte' };

// Das Skript legt den Text als 3D-Körper aus. Ohne 3D bleibt die Seite gewöhnlicher Text.
function layout({ title, body, script, attrs }) {
  return `<!DOCTYPE html>
<html lang="de-CH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/img/icon.svg">
<link rel="preload" href="/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="modulepreload" href="/3d/three.core.js">
<link rel="stylesheet" href="/style.css">
<script type="module" src="/3d/${script}.js"></script>
</head>
<body ${attrs}>
<canvas aria-hidden="true"></canvas>
${body}
</body>
</html>
`;
}

// Startseite und Anmeldung sind dieselbe Szene, darum steht immer beides im HTML.
function entrance(area, { name = '', error = '' } = {}) {
  return layout({
    title: area ? `${TITLES[area]} anmelden` : 'beuggert.',
    script: 'eingang',
    attrs: `class="start" data-offen="${area}"`,
    body: `<main>
  <div class="eingang">
    <p>Zugang zu meinen Dateien, Apps und Projekten.</p>
    <h1>beuggert.</h1>
    <nav aria-label="Anmelden">
      <a class="privat-ort" href="/login/privat"><span class="knopf">Privat</span></a>
      <a class="projekte-ort" href="/login/projekte"><span class="knopf gelb">Projekte</span></a>
    </nav>
  </div>
  <form class="anmeldung" method="post" action="/login/${area || 'privat'}">
    <h2>${TITLES[area] ?? ''}</h2>
    ${error ? `<p class="fehler" role="alert">${esc(error)}</p>` : ''}
    <label for="name">Benutzername</label>
    <input id="name" name="name" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required>
    <label for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required>
    <button>Anmelden</button>
    <a class="zurueck" href="/">Zurück</a>
  </form>
</main>`,
  });
}

export const homePage = () => entrance('');
export const loginPage = entrance;

const isWebAddress = url => /^https?:\/\//i.test(url ?? '');

// «Zürich & Söhne» wird zu «zuerich-soehne».
export const slugOf = title => String(title ?? '').toLowerCase()
  .replace(/[äöü]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c])
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const pictureUrl = (area, file) => `/${area}/bilder/${encodeURIComponent(file)}`;

function floorPage({ title, area = '', back, logout = '', list }) {
  return layout({
    title,
    script: 'boden',
    attrs: `class="flur ${area}"`,
    body: `<main>
  <div class="leiste">${back}${logout}</div>
  <h1${title.length > 9 ? ' class="lang"' : ''} data-block="titel">${esc(title)}</h1>
  ${list}
</main>`,
  });
}

const logoutOf = area => `<form method="post" action="/logout/${area}"><button>Abmelden</button></form>`;
const NOTHING = '<p class="hinweis">Hier ist noch nichts freigegeben.</p>';

// Einträge mit Ziel stehen als farbige Blöcke auf dem Boden, leere liegen flach darin.
export function areaPage(area, entries) {
  const items = entries.map(e => {
    const href = e.items ? `/${area}/${slugOf(e.title)}` : isWebAddress(e.url) && e.url;
    const text = e.text || (href ? '' : 'noch leer');
    const word = `<span class="wort" data-block="${href ? 'eintrag' : 'leer'}">${esc(e.title)}</span>${text ? `<small>${esc(text)}</small>` : ''}`;
    return `<li>${href ? `<a data-hebt href="${esc(href)}" rel="noreferrer">${word}</a>` : `<span data-hebt>${word}</span>`}</li>`;
  }).join('\n');
  return floorPage({
    title: TITLES[area],
    area,
    back: '<a href="/">beuggert.</a>',
    logout: logoutOf(area),
    list: items ? `<ul class="eintraege">${items}</ul>` : NOTHING,
  });
}

// Jeder Eintrag eines Projekts ist eine Platte mit seinem Bild.
export function projectPage(area, project) {
  const items = project.items.map(e => {
    const picture = `${e.image ? `<span class="bild"><img src="${esc(pictureUrl(area, e.image))}" alt=""></span>` : ''}
      <strong>${esc(e.title)}</strong>${e.text ? `<small>${esc(e.text)}</small>` : ''}`;
    return `<li>${isWebAddress(e.url)
      ? `<a data-hebt href="${esc(e.url)}" target="_blank" rel="noreferrer">${picture}</a>`
      : `<span data-hebt>${picture}</span>`}</li>`;
  }).join('\n');
  return floorPage({
    title: String(project.title),
    area,
    back: `<a href="/${area}">${TITLES[area]}</a>`,
    logout: logoutOf(area),
    list: items ? `<ul class="bilder">${items}</ul>` : NOTHING,
  });
}

export function notFoundPage() {
  return floorPage({
    title: 'Hier liegt nichts',
    back: '<a href="/">beuggert.</a>',
    list: '<p class="hinweis">Diese Seite gibt es nicht. <a href="/">Zur Startseite</a></p>',
  });
}
