const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

const DOORS = { privat: 'blau', projekte: 'gelb' };
const TITLES = { privat: 'Privat', projekte: 'Projekte' };

function layout({ title, body, className = '' }) {
  return `<!DOCTYPE html>
<html lang="de-CH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/img/wortmarke.svg">
<link rel="preload" href="/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
</head>
<body class="${className}">
${body}
</body>
</html>
`;
}

const relief = (src, text) => `<h1><img src="${esc(src)}" alt="${esc(text)}"></h1>`;
const titleOf = area => relief(`/img/${area}-relief.webp`, TITLES[area]);

const signOf = (title, text) =>
  `<span class="sign"><strong>${esc(title)}</strong>${text ? `<small>${esc(text)}</small>` : ''}</span>`;

/** Eine Tür: Laibung, dahinter der helle Raum, davor das Türblatt mit Schild. Nur Türen mit Ziel gehen auf. */
function door(color, { title, text, href, attrs = '' }) {
  const leaf = `<span class="room"><span class="leaf">${signOf(title, text)}</span></span>`;
  return href
    ? `<a class="door ${color}" href="${esc(href)}"${attrs}>${leaf}</a>`
    : `<span class="door ${color} closed">${leaf}</span>`;
}

// Startseite und Anmeldung zeigen dieselbe Wand mit denselben zwei Türen.
function entrance({ title, className, left, attrs }) {
  const doors = Object.keys(TITLES)
    .map(area => door(DOORS[area], { title: TITLES[area], href: `/login/${area}`, attrs })).join('\n    ');
  return layout({
    title,
    className,
    body: `<main class="hero">
  <div class="scene">
    <img src="/img/tueren.jpg" width="2720" height="1536" alt="" fetchpriority="high">
    ${doors}
  </div>
  ${left}
</main>`,
  });
}

export function homePage() {
  return entrance({
    title: 'beuggert.',
    className: 'home',
    // Die Knöpfe daneben führen an denselben Ort, darum sind die Türen nur für die Maus.
    attrs: ' tabindex="-1" aria-hidden="true"',
    left: `${relief('/img/beuggert-relief.webp', 'beuggert.')}
  <div class="intro">
    <p class="engraved">Zugang zu meinen Dateien, Apps und Projekten.</p>
    <nav aria-label="Anmelden">
      <a class="button blue" href="/login/privat">Privat anmelden</a>
      <a class="button yellow" href="/login/projekte">Projekte anmelden</a>
    </nav>
  </div>`,
  });
}

export function loginPage(area, { name = '', error = '' } = {}) {
  return entrance({
    title: `${TITLES[area]} anmelden`,
    className: `login ${area}`,
    left: `${titleOf(area)}
  <form class="access" method="post" action="/login/${area}">
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <label class="engraved" for="name">Benutzername</label>
    <input id="name" name="name" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required${name ? '' : ' autofocus'}>
    <label class="engraved" for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required${name ? ' autofocus' : ''}>
    <button class="button ${area === 'privat' ? 'blue' : 'yellow'}">Anmelden</button>
    <a class="engraved back" href="/">Zurück</a>
  </form>`,
  });
}

const isWebAddress = url => /^https?:\/\//i.test(url ?? '');

// «Zürich & Söhne» wird zu «zuerich-soehne».
export const slugOf = title => String(title ?? '').toLowerCase()
  .replace(/[äöü]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c])
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const pictureUrl = (area, file) => `/${area}/bilder/${encodeURIComponent(file)}`;

// Die leere Wand hinter den Türen, mit Titel, Rückweg und Abmelden.
function corridorPage({ title, area, heading, back, list }) {
  return layout({
    title,
    className: 'corridor',
    body: `<main class="hero">
  <img class="wall" src="/img/wand.jpg" width="2720" height="1536" alt="">
  ${heading}
  <form class="tools" method="post" action="/logout/${area}">
    ${back}
    <button class="plate">Abmelden</button>
  </form>
  ${list || '<p class="engraved none">Hier ist noch nichts freigegeben.</p>'}
</main>`,
  });
}

// Jeder Eintrag ist eine Tür in der Farbe des Bereichs.
export function areaPage(area, entries) {
  const doors = entries.map(e => {
    const href = e.items ? `/${area}/${slugOf(e.title)}` : isWebAddress(e.url) && e.url;
    const text = e.text || (href ? '' : 'noch leer');
    return `<li>${door(DOORS[area], { title: e.title, text, href, attrs: ' rel="noreferrer"' })}</li>`;
  }).join('\n');
  return corridorPage({
    title: TITLES[area],
    area,
    heading: titleOf(area),
    back: '<a class="engraved" href="/">beuggert.</a>',
    list: doors && `<ul class="doors">${doors}</ul>`,
  });
}

// Hinter einer Tür hängt jeder Eintrag als gerahmtes Bild an der Wand.
export function projectPage(area, project) {
  const pictures = project.items.map(e => {
    const image = e.image ? `<img src="${esc(pictureUrl(area, e.image))}" alt="">` : '';
    const picture = `<span class="frame">${image}</span>${signOf(e.title, e.text)}`;
    return isWebAddress(e.url)
      ? `<li><a href="${esc(e.url)}" target="_blank" rel="noreferrer">${picture}</a></li>`
      : `<li>${picture}</li>`;
  }).join('\n');
  return corridorPage({
    title: project.title,
    area,
    heading: project.relief
      ? relief(pictureUrl(area, project.relief), project.title)
      : `<h1 class="engraved">${esc(project.title)}</h1>`,
    back: `<a class="engraved" href="/${area}">${TITLES[area]}</a>`,
    list: pictures && `<ul class="pictures">${pictures}</ul>`,
  });
}

export function notFoundPage() {
  return layout({
    title: 'Seite nicht gefunden',
    className: 'corridor',
    body: `<main class="hero">
  <img class="wall" src="/img/wand.jpg" width="2720" height="1536" alt="">
  <h1 class="engraved">Hier ist keine Tür.</h1>
  <p class="none"><a class="plate" href="/">Zurück zum Eingang</a></p>
</main>`,
  });
}
