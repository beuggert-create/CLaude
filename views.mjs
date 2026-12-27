const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);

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

export function homePage() {
  return layout({
    title: 'beuggert.',
    className: 'home',
    body: `<main>
<section class="hero">
  <div class="scene">
    <img src="/img/tueren.jpg" width="2720" height="1536" alt="" fetchpriority="high">
    <a class="door door-privat" href="/login/privat" tabindex="-1" aria-hidden="true"></a>
    <a class="door door-projekte" href="/login/projekte" tabindex="-1" aria-hidden="true"></a>
  </div>
  <h1><img src="/img/beuggert-relief.webp" width="1496" height="366" alt="beuggert."></h1>
  <div class="intro">
    <p>Zugang zu meinen Dateien, Apps und Projekten.</p>
    <nav aria-label="Anmelden">
      <a class="button blue" href="/login/privat">Privat anmelden</a>
      <a class="button yellow" href="/login/projekte">Projekte anmelden</a>
    </nav>
  </div>
</section>
</main>`,
  });
}

export function loginPage(area, { name = '', error = '' } = {}) {
  const other = area === 'privat' ? 'projekte' : 'privat';
  return layout({
    title: `${TITLES[area]} anmelden`,
    className: `login ${area}`,
    body: `<div class="view"><img src="/img/tueren.jpg" width="2720" height="1536" alt=""></div>
<main>
  <a class="mark" href="/">beuggert.</a>
  <form method="post" action="/login/${area}">
    <h1>${TITLES[area]}</h1>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <label for="name">Benutzername</label>
    <input id="name" name="name" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" required${name ? '' : ' autofocus'}>
    <label for="password">Passwort</label>
    <input id="password" name="password" type="password" autocomplete="current-password" maxlength="200" required${name ? ' autofocus' : ''}>
    <button class="button ${area === 'privat' ? 'blue' : 'yellow'}">Anmelden</button>
  </form>
  <p class="other"><a href="/login/${other}">Zum Eingang ${TITLES[other]}</a></p>
</main>`,
  });
}

const isWebAddress = url => /^https?:\/\//i.test(url ?? '');

// Jedes Projekt ist eine gelbe Tür in derselben Wand wie auf der Startseite.
function projectsPage(entries) {
  const doors = entries.map(e => {
    const sign = `<span class="sign"><h2>${esc(e.title)}</h2>${e.text ? `<p>${esc(e.text)}</p>` : ''}</span>`;
    return isWebAddress(e.url)
      ? `<li><a href="${esc(e.url)}" rel="noreferrer">${sign}</a></li>`
      : `<li>${sign}</li>`;
  }).join('\n');
  return layout({
    title: TITLES.projekte,
    className: 'home',
    body: `<main>
<section class="hero corridor">
  <img class="wall" src="/img/wand.jpg" width="2720" height="1536" alt="">
  <h1><img src="/img/projekte-relief.webp" width="1296" height="366" alt="Projekte"></h1>
  <form method="post" action="/logout/projekte">
    <a class="relief" href="/">beuggert.</a>
    <button class="button blue">Abmelden</button>
  </form>
  ${doors ? `<ul>${doors}</ul>` : '<p class="relief none">Hier ist noch nichts freigegeben.</p>'}
</section>
</main>`,
  });
}

export function areaPage(area, name, entries) {
  if (area === 'projekte') return projectsPage(entries);
  const rows = entries.map(e => {
    const inner = `<h2>${esc(e.title)}</h2><p>${esc(e.text)}</p>`;
    return isWebAddress(e.url)
      ? `<li><a href="${esc(e.url)}" rel="noreferrer">${inner}</a></li>`
      : `<li><div>${inner}</div></li>`;
  }).join('\n');
  return layout({
    title: TITLES[area],
    className: `area ${area}`,
    body: `<header>
  <a class="mark" href="/">beuggert.</a>
  <form method="post" action="/logout/${area}"><span>${esc(name)}</span><button>Abmelden</button></form>
</header>
<main>
  <h1>${TITLES[area]}</h1>
  ${rows ? `<ul>${rows}</ul>` : '<p class="empty">Hier ist noch nichts freigegeben.</p>'}
</main>`,
  });
}

export function notFoundPage() {
  return layout({
    title: 'Seite nicht gefunden',
    className: 'area',
    body: `<header><a class="mark" href="/">beuggert.</a></header>
<main><h1>Diese Seite gibt es nicht</h1><p class="empty"><a href="/">Zur Startseite</a></p></main>`,
  });
}
