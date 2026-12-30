import { isManager } from './users.mjs';

// The title and text identify an entry. A renamed entry has to be released again.
const keyOf = (entry, item) => JSON.stringify([entry, ...(item ? [item] : [])].flatMap(e => [e.title, e.text ?? '']));

/** Everything that can be released, by entry: [{ title, choices: [{ key, label }] }]. */
export function choicesOf(entries) {
  return entries.map(e => {
    const parts = e.items ? e.items.map(i => [keyOf(e, i), i]) : e.url || e.text ? [[keyOf(e), e]] : [];
    const choices = new Map(parts.map(([key, { title, text }]) => [key, { key, title, text }]));
    return { title: e.title, choices: [...choices.values()] };
  }).filter(g => g.choices.length);
}

export function visibleTo(user, entries) {
  if (isManager(user)) return entries;
  const seen = new Set(user.sees);
  return entries
    .map(e => (e.items ? { ...e, items: e.items.filter(i => seen.has(keyOf(e, i))) } : e))
    .filter(e => (e.items ? e.items.length : seen.has(keyOf(e))));
}

export const showsPicture = (entries, file) => entries.some(e => e.items?.some(i => i.image === file));

export const offersFile = (entries, url) => entries.some(e => e.url === url || e.items?.some(i => i.url === url));
