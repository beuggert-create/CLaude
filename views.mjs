import { isManager } from './users.mjs';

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
<meta name="theme-color" content="#16181a">
<meta name="robots" content="noindex">
<link rel="icon" href="/img/icon.svg?v=9">
<link rel="preload" href="/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css?v=9">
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
    <a class="zu-privat" href="/login/privat">Privat${DOT}</a>
    <a class="zu-projekte" href="/login/projekte">Projekte${DOT}</a>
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

const isDownload = url => /^\/(privat|projekte)\/dateien\/[^/]+$/.test(url ?? '');
const isWebAddress = url => /^https?:\/\//i.test(url ?? '') || isDownload(url);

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
  ${back}<h1>${esc(title)}${title.endsWith('?') ? '' : DOT}</h1>
  ${list}
</main>`,
  });
}

const logoutOf = area => `<form method="post" action="/logout/${area}"><button class="abmelden">Abmelden</button></form>`;
const NOTHING = '<p class="hinweis">Hier ist noch nichts freigegeben.</p>';

export function areaPage(area, entries, { manager = false } = {}) {
  const items = entries.map(e => {
    const href = e.items ? `/${area}/${slugOf(e.title)}` : isWebAddress(e.url) && e.url;
    const text = e.text || (href ? '' : 'noch leer');
    const line = `<strong>${esc(e.title)}${DOT}</strong>${text ? `<small>${esc(text)}</small>` : ''}`;
    return `<li>${href ? `<a href="${esc(href)}" rel="noreferrer">${line}</a>` : `<span>${line}</span>`}</li>`;
  }).join('\n');
  return innerPage({
    title: TITLES[area],
    area,
    logout: manager ? `<div class="konto"><a href="/benutzer">Benutzer</a>${logoutOf(area)}</div>` : logoutOf(area),
    list: items ? `<ul class="eintraege">${items}</ul>` : NOTHING,
  });
}

export function projectPage(area, project) {
  const items = project.items.map(e => {
    const picture = `${e.image ? `<img src="${esc(pictureUrl(area, e.image))}" alt="" width="1440" height="900">` : ''}
      <strong>${esc(e.title)}${DOT}</strong>${e.text ? `<small>${esc(e.text)}</small>` : ''}`;
    return `<li>${isWebAddress(e.url)
      ? `<a href="${esc(e.url)}"${isDownload(e.url) ? ' download' : ' target="_blank" rel="noreferrer"'}>${picture}</a>`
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

const managePage = page => innerPage({ area: 'projekte', logout: logoutOf('projekte'), ...page });
const editPath = (action, user) => `/benutzer/${action}/${encodeURIComponent(user.name)}`;

export function usersPage(users, groups) {
  const keys = groups.flatMap(g => g.choices.map(c => c.key));
  const items = users.toSorted((a, b) => isManager(b) - isManager(a) || a.name.localeCompare(b.name, 'de')).map(u => {
    const count = keys.filter(key => u.sees?.includes(key)).length;
    const text = isManager(u) ? 'verwaltet und sieht alles' : count ? `sieht ${count} von ${keys.length}` : 'sieht noch nichts';
    const line = `<strong>${esc(u.name)}${DOT}</strong><small>${text}</small>`;
    return `<li>${isManager(u) ? `<span>${line}</span>` : `<a href="${editPath('bearbeiten', u)}">${line}</a>`}</li>`;
  }).join('\n');
  return managePage({
    title: 'Benutzer',
    back: '<a class="zurueck" href="/projekte">Projekte</a>',
    list: `<ul class="eintraege">${items}</ul>
  <p class="aktionen"><a class="knopf" href="/benutzer/neu">Neuer Benutzer</a></p>`,
  });
}

/** user: the guest being edited, or none for a new one. name and sees: what was entered before an error. */
export function userPage(groups, { user, name = '', sees = user?.sees ?? [], error = '' } = {}) {
  const choices = groups.map(g => `<fieldset>
      <legend>${esc(g.title)}${DOT}</legend>
      ${g.choices.map(c => `<label class="wahl"><input type="checkbox" name="sees" value="${esc(c.key)}"${sees.includes(c.key) ? ' checked' : ''}>
        <span>${esc(c.title)}${c.text ? ` <small>${esc(c.text)}</small>` : ''}</span></label>`).join('\n')}
    </fieldset>`).join('\n');
  return managePage({
    title: user ? user.name : 'Neuer Benutzer',
    back: '<a class="zurueck" href="/benutzer">Benutzer</a>',
    list: `<form class="benutzer" method="post" action="${user ? editPath('bearbeiten', user) : '/benutzer/neu'}" autocomplete="off">
    ${error ? `<p class="fehler" role="alert">${esc(error)}</p>` : ''}
    ${user ? '' : `<label for="name">Benutzername</label>
    <input id="name" name="name" value="${esc(name)}" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" required>`}
    <label for="password">${user ? 'Neues Passwort' : 'Passwort'}</label>
    <input id="password" name="password" autocomplete="off" autocapitalize="none" spellcheck="false" minlength="10" maxlength="200" aria-describedby="regel"${user ? '' : ' required'}>
    <p id="regel" class="regel">Mindestens 10 Zeichen.${user ? ' Leer lassen, wenn es gleich bleibt.' : ' Notiere es, später ist es nicht mehr sichtbar.'}</p>
    <h2>Sichtbar${DOT}</h2>
    ${choices || '<p>Es gibt noch keine Einträge.</p>'}
    <p class="aktionen"><button>Speichern</button>${user ? `<a href="${editPath('loeschen', user)}">Benutzer löschen</a>` : ''}</p>
  </form>`,
  });
}

export function userDeletePage(user) {
  return managePage({
    title: `«${user.name}» löschen?`,
    list: `<p class="hinweis">Die Anmeldung funktioniert danach sofort nicht mehr.</p>
  <form class="aktionen" method="post" action="${editPath('loeschen', user)}"><button>Löschen</button><a href="${editPath('bearbeiten', user)}">Abbrechen</a></form>`,
  });
}

export function notFoundPage() {
  return innerPage({
    title: 'Hier ist nichts',
    list: '<p class="hinweis">Diese Seite gibt es nicht. <a href="/">Zur Startseite</a></p>',
  });
}
