/* ==========================================================================
   AERIVA i18n — a small dictionary-based translation layer
   ---------------------------------------------------------------------------
   Markup hooks
     data-i18n="key"                  → textContent (a "\n" in the string is a line break)
     data-i18n-attr="attr:key;attr:key" → attributes (alt, aria-label, …)
   Dictionaries live in /locales/<lang>.json (flat "section.key" → string).
   ========================================================================== */

export const LANGS = {
  en: { name: 'English', code: 'EN', og: 'en_GB' },
  hi: { name: 'हिन्दी', code: 'HI', og: 'hi_IN' },
  fr: { name: 'Français', code: 'FR', og: 'fr_FR' },
  de: { name: 'Deutsch', code: 'DE', og: 'de_DE' },
  es: { name: 'Español', code: 'ES', og: 'es_ES' }
};
export const DEFAULT_LANG = 'en';
const STORE_KEY = 'aeriva-lang';

const cache = new Map();
let current = DEFAULT_LANG;
let dict = {};
const listeners = new Set();

export function storedLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q && LANGS[q]) return q;
    const s = localStorage.getItem(STORE_KEY);
    if (s && LANGS[s]) return s;
  } catch { /* storage blocked: fall through */ }
  return DEFAULT_LANG;
}

async function load(lang) {
  if (cache.has(lang)) return cache.get(lang);
  const p = fetch(`locales/${lang}.json`, { cache: 'force-cache' })
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  cache.set(lang, p);
  try { return await p; } catch (e) { cache.delete(lang); throw e; }
}

/** Translate a key with optional {placeholders}. Falls back to English, then to the key itself. */
export function t(key, vars) {
  let s = dict[key];
  if (s == null) s = cache.__en?.[key];
  if (s == null) return key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
  return s;
}

export function lang() { return current; }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function setText(el, value) {
  if (value.includes('\n')) {
    el.textContent = '';
    value.split('\n').forEach((line, i) => {
      if (i) el.appendChild(document.createElement('br'));
      el.appendChild(document.createTextNode(line));
    });
  } else {
    el.textContent = value;
  }
}

export function apply(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => {
    const v = dict[el.dataset.i18n];
    if (v == null) return;
    // split headings keep their source string so the word-splitter can rebuild them
    if (el.classList.contains('split')) { el.dataset.text = v; return; }
    setText(el, v);
  });
  root.querySelectorAll('[data-i18n-attr]').forEach(el => {
    el.dataset.i18nAttr.split(';').forEach(pair => {
      const [attr, key] = pair.split(':').map(s => s.trim());
      const v = dict[key];
      if (attr && v != null) el.setAttribute(attr, v);
    });
  });
}

function updateDocument(l) {
  const html = document.documentElement;
  html.lang = l;
  html.dir = 'ltr';
  if (dict['meta.title']) document.title = dict['meta.title'];
  const desc = document.querySelector('meta[name="description"]');
  if (desc && dict['meta.description']) desc.setAttribute('content', dict['meta.description']);
  const ogt = document.querySelector('meta[property="og:title"]');
  if (ogt && dict['meta.title']) ogt.setAttribute('content', dict['meta.title']);
  const ogd = document.querySelector('meta[property="og:description"]');
  if (ogd && dict['meta.ogDescription']) ogd.setAttribute('content', dict['meta.ogDescription']);
  const ogl = document.querySelector('meta[property="og:locale"]');
  if (ogl) ogl.setAttribute('content', LANGS[l].og);
}

/** Switch language: loads the dictionary, rewrites the DOM, persists the choice. */
export async function setLang(l, { persist = true } = {}) {
  if (!LANGS[l]) l = DEFAULT_LANG;
  try {
    if (!cache.__en) cache.__en = await load('en');
    dict = l === 'en' ? cache.__en : await load(l);
  } catch (err) {
    console.warn('[AERIVA] translation file could not be loaded:', l, err);
    if (l !== 'en') return setLang('en', { persist: false });
    return current;
  }
  current = l;
  if (persist) { try { localStorage.setItem(STORE_KEY, l); } catch { /* ignore */ } }
  apply();
  updateDocument(l);
  // keep ?lang= in the address bar in step, without adding history entries
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('lang')) { u.searchParams.set('lang', l); history.replaceState(history.state, '', u); }
  } catch { /* ignore */ }
  listeners.forEach(fn => fn(l));
  return l;
}
