const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

const TITLES = { privat: 'Privat', projekte: 'Projekte' };

function layout({ title, area = '', page, body }) {
  return `<!DOCTYPE html>
<html lang="de-CH">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/img/icon.svg?v=2">
<link rel="preload" href="/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css?v=2">
</head>
<body class="${page} ${area}">
${body}
</body>
</html>
`;
}

const DOT = '<span class="punkt">.</span>';
const NAME = `beuggert${DOT}`;

export function homePage() {
  return layout({
    title: 'beuggert.',
    page: 'start',
    body: `<main>
  <h1>${NAME}</h1>
  <nav aria-label="Anmelden">
    <a class="zu-privat" href="/login/privat">Privat</a>
    <a class="zu-projekte" href="/login/projekte">Projekte</a>
  </nav>
</main>`,
  });
}

export function loginPage(area, { name = '', error = '' } = {}) {
  return layout({
    title: `${TITLES[area]} anmelden`,
    area,
    page: 'anmelden',
    body: `<header><a class="name" href="/">${NAME}</a></header>
<main>
  <h1>${TITLES[area]}${DOT}</h1>
  <form class="anmeldung" method="post" action="/login/${area}">
    ${error ? `<p class="fehler" role="alert">${esc(error)}</p>` : ''}
    <label for="name">Benutzername</label>
    <input id="name" name="name" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required${name ? '' : ' autofocus'}>
    <label for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required${name ? ' autofocus' : ''}>
    <button>Anmelden</button>
  </form>
</main>`,
  });
}

const isWebAddress = url => /^https?:\/\//i.test(url ?? '');

// «Zürich & Söhne» wird zu «zuerich-soehne».
export const slugOf = title => String(title ?? '').toLowerCase()
  .replace(/[äöü]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[c])
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const pictureUrl = (area, file) => `/${area}/bilder/${encodeURIComponent(file)}`;

function innerPage({ title, area = '', back = '', logout = '', list }) {
  return layout({
    title,
    area,
    page: 'innen',
    body: `<header><a class="name" href="/">${NAME}</a>${logout}</header>
<main>
  ${back}<h1>${esc(title)}${DOT}</h1>
  ${list}
</main>`,
  });
}

const logoutOf = area => `<form method="post" action="/logout/${area}"><button class="abmelden">Abmelden</button></form>`;
const NOTHING = '<p class="hinweis">Hier ist noch nichts freigegeben.</p>';

export function areaPage(area, entries) {
  const items = entries.map(e => {
    const href = e.items ? `/${area}/${slugOf(e.title)}` : isWebAddress(e.url) && e.url;
    const text = e.text || (href ? '' : 'noch leer');
    const line = `<strong>${esc(e.title)}</strong>${text ? `<small>${esc(text)}</small>` : ''}`;
    return `<li>${href ? `<a href="${esc(href)}" rel="noreferrer">${line}</a>` : `<span>${line}</span>`}</li>`;
  }).join('\n');
  return innerPage({
    title: TITLES[area],
    area,
    logout: logoutOf(area),
    list: items ? `<ul class="eintraege">${items}</ul>` : NOTHING,
  });
}

export function projectPage(area, project) {
  const items = project.items.map(e => {
    const picture = `${e.image ? `<img src="${esc(pictureUrl(area, e.image))}" alt="" width="1440" height="900">` : ''}
      <strong>${esc(e.title)}</strong>${e.text ? `<small>${esc(e.text)}</small>` : ''}`;
    return `<li>${isWebAddress(e.url)
      ? `<a href="${esc(e.url)}" target="_blank" rel="noreferrer">${picture}</a>`
      : `<span>${picture}</span>`}</li>`;
  }).join('\n');
  return innerPage({
    title: String(project.title),
    area,
    back: `<a class="zurueck" href="/${area}">${TITLES[area]}</a>`,
    logout: logoutOf(area),
    list: items ? `<ul class="bilder">${items}</ul>` : NOTHING,
  });
}

export function notFoundPage() {
  return innerPage({
    title: 'Hier ist nichts',
    list: '<p class="hinweis">Diese Seite gibt es nicht. <a href="/">Zur Startseite</a></p>',
  });
}
