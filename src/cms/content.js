import { cms, cmsEnabled } from './api.js';
import { setCalendar } from './calendar.js';
import { pictureOfKey, sizePictures } from './picsize.js';
import { layoutKey, applyLayout, restoreLayout } from './layout.js';

/**
 * Words, links and videos changed in the admin panel ("Website text"), and its academic
 * calendar. Every editable element carries data-t="<key>" (added at build time by
 * tools/site-content.js, which also explains which part of an element is "the words").
 * The panel sends { key: value }; keys ending in @href, @content, @data-name, @data-title,
 * @data-video or @data-id change that attribute instead of the words. @data-align and
 * @data-more are a text's options: its alignment, and "Read more" (src/ui/readmore.js).
 * "img/<picture>@data-size" is the size of one of the website's pictures (src/cms/picsize.js).
 * "sec/<page>/<section>@data-hidden" and "sec/<page>@data-order" hide and reorder a page's own
 * sections (src/cms/layout.js).
 *
 * The last copy is kept in localStorage, so returning visitors see the edited words at
 * once; first-time visitors see them as soon as the panel answers. Animated headings
 * (SplitText) are re-split, and anything put back to the original is restored.
 */
const CACHE_KEY = 'seed:content';
const INLINE = new Set(['em', 'i', 'strong', 'b', 'small', 'br', 'sup', 'sub', 'u', 'mark', 'abbr', 'time', 'a', 'q', 's', 'wbr', 'cite', 'code']);
const ALLOWED = new Set(['EM', 'I', 'STRONG', 'B', 'U', 'S', 'SMALL', 'SUP', 'SUB', 'MARK', 'BR', 'A']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE', 'SVG', 'MATH', 'NOSCRIPT', 'TEXTAREA', 'SELECT']);
const ATTRS = new Set(['href', 'content', 'data-name', 'data-title', 'data-video', 'data-id', 'data-align', 'data-more']);
/** Options of a text, set in the on-page editor: how it is aligned, and whether it starts short with "Read more". */
const OPTIONS = { 'data-align': ['left', 'center', 'right', 'justify', 'auto'], 'data-more': ['on', 'off'] };

const applied = new Map(); // key → value on the page now
const originals = new WeakMap(); // element → Map(key → original value)
let ready = Promise.resolve();

/** Call first thing on every page, before animations are set up. */
export function startSiteContent() {
  const cached = readCache();
  if (cached) {
    applySiteText(cached.text);
    setCalendar(cached.calendar);
  }
  if (!cmsEnabled) return;
  ready = cms
    .home()
    .then((home) => {
      const text = home.site_text && typeof home.site_text === 'object' ? home.site_text : {};
      const calendar = home.calendar || null;
      applySiteText(text);
      setCalendar(calendar);
      writeCache({ text, calendar });
    })
    .catch(() => {});
}

/** Resolves once the panel's words are on the page, or after `ms` at most. */
export const whenContentReady = (ms = 1200) => Promise.race([ready, new Promise((r) => setTimeout(r, ms))]);

export function applySiteText(map = {}) {
  let changed = false;
  for (const key of [...applied.keys()]) {
    if (key in map) continue;
    restore(key);
    applied.delete(key);
    changed = true;
  }
  for (const [key, value] of Object.entries(map)) {
    if (typeof value !== 'string' || applied.get(key) === value) continue;
    if (put(key, value, false)) {
      applied.set(key, value);
      changed = true;
    }
  }
  if (changed) {
    window.dispatchEvent(new Event('seed:text'));
    window.dispatchEvent(new Event('seed:layout'));
  }
}

/* ---------------------------------------------------------------- applying one key */

function parseKey(key) {
  const at = key.indexOf('@');
  return at < 0 ? { id: key, attr: null } : { id: key.slice(0, at), attr: key.slice(at + 1) };
}
const elementsFor = (id) => (/^[\w/.@-]+$/.test(id) ? [...document.querySelectorAll(`[data-t="${id}"]`)] : []);

function put(key, value, trusted) {
  const picture = pictureOfKey(key); // "img/<picture>@data-size": the size of one of the website's pictures
  if (picture) return sizePictures(picture, String(value).trim()) > 0;
  if (layoutKey(key)) return applyLayout(key, value); // a section of the page hidden or moved (layout.js)
  const { id, attr } = parseKey(key);
  const els = elementsFor(id);
  for (const el of els) attr ? setAttr(el, attr, value, key, trusted) : setWords(el, value, key, trusted);
  return els.length > 0;
}

function restore(key) {
  const picture = pictureOfKey(key);
  if (picture) return void sizePictures(picture, 'full');
  if (layoutKey(key)) return void restoreLayout(key);
  const { id } = parseKey(key);
  for (const el of elementsFor(id)) {
    const orig = originals.get(el)?.get(key);
    if (orig !== undefined) put1(el, key, orig);
  }
}
function put1(el, key, value) {
  const { attr } = parseKey(key);
  attr ? setAttr(el, attr, value, key, true) : setWords(el, value, key, true);
}

function remember(el, key, value) {
  let map = originals.get(el);
  if (!map) originals.set(el, (map = new Map()));
  if (!map.has(key)) map.set(key, value);
}

/* ---------------------------------------------------------------- attributes */

function setAttr(el, name, value, key, trusted) {
  if (!ATTRS.has(name)) return;
  const old = el.getAttribute(name) ?? '';
  let v = String(value).trim();
  if (!trusted) {
    if (name === 'href') v = cleanHref(v);
    else if (name === 'data-video' || name === 'data-id') v = youtubeId(v);
    else if (OPTIONS[name]) v = OPTIONS[name].includes(v) ? v : '';
    else v = plain(v);
    if (!v && name !== 'content' && name !== 'data-title' && name !== 'data-name') return;
  }
  remember(el, key, old);
  el.setAttribute(name, v);
  if ((name === 'data-video' || name === 'data-id') && old && v && old !== v) swapThumbs(el, old, v);
  if (name === 'content' && el.matches('meta[name="description"]')) {
    document.querySelector('meta[property="og:description"]')?.setAttribute('content', v);
  }
}

/** A new YouTube video brings its own thumbnail. */
function swapThumbs(el, from, to) {
  const swap = (url) => (url && url.includes(`/vi/${from}/`) ? `https://i.ytimg.com/vi/${to}/hqdefault.jpg` : url);
  if (el.dataset.thumb) el.dataset.thumb = swap(el.dataset.thumb);
  el.querySelectorAll('img').forEach((img) => {
    const next = swap(img.getAttribute('src'));
    if (next !== img.getAttribute('src')) img.src = next;
  });
}

/* ---------------------------------------------------------------- words */

const isInline = (n) =>
  n.nodeType === 3 ||
  n.nodeType === 8 ||
  (n.nodeType === 1 &&
    INLINE.has(n.tagName.toLowerCase()) &&
    !n.hasAttribute('class') &&
    !n.hasAttribute('id') &&
    !n.hasAttribute('data-no-edit') &&
    !n.hasAttribute('data-t') &&
    [...n.childNodes].every(isInline));
const isContent = (n) => (n.nodeType === 3 && /\S/.test(n.nodeValue)) || (n.nodeType === 1 && isInline(n));

function setWords(el, value, key, trusted) {
  if (el.tagName === 'TITLE' || el.tagName === 'OPTION') {
    remember(el, key, el.textContent);
    const text = trusted ? value : plain(value);
    if (el.tagName === 'TITLE') document.title = text;
    else el.textContent = text;
    return;
  }
  // the hero heading's lines are wrapped for their entrance animation (journey.js)
  const target = el.children.length === 1 && el.firstElementChild.classList.contains('line__inner') ? el.firstElementChild : el;
  // animated headings: undo the split, change the words, split again
  const split = el.closest('[data-split]')?._seedSplit;
  const wasSplit = !!split?.isSplit;
  if (wasSplit) split.revert();

  const nodes = [...target.childNodes];
  const at = nodes.map((n, i) => (isContent(n) ? i : -1)).filter((i) => i >= 0);
  const fixed = nodes.filter((n) => n.nodeType === 1 && !isInline(n));
  let rec = originals.get(el)?.get(key);
  if (rec === undefined) {
    const box = document.createElement('div');
    if (at.length) nodes.slice(at[0], at[at.length - 1] + 1).forEach((n) => box.append(n.cloneNode(true)));
    remember(el, key, box.innerHTML);
    // how many fixed parts (icons, numbers…) come before the words, to find the spot again if they're emptied
    el._seedLead = at.length ? fixed.filter((n) => nodes.indexOf(n) < at[0]).length : 0;
  }

  const frag = fragment(value, trusted);
  let before;
  if (at.length) {
    before = nodes[at[at.length - 1]].nextSibling;
    nodes.slice(at[0], at[at.length - 1] + 1).forEach((n) => n.remove());
  } else {
    before = fixed[el._seedLead ?? 0] || null;
  }
  target.insertBefore(frag, before);
  if (wasSplit) split.split();
}

/* ---------------------------------------------------------------- cleaning */

function fragment(html, trusted) {
  const t = document.createElement('template');
  t.innerHTML = String(html);
  if (!trusted) clean(t.content);
  return t.content;
}

function clean(root) {
  for (const n of [...root.childNodes]) {
    if (n.nodeType === 3) continue;
    if (n.nodeType !== 1 || DROP.has(n.tagName.toUpperCase())) {
      n.remove();
      continue;
    }
    clean(n);
    if (!ALLOWED.has(n.tagName)) {
      n.replaceWith(...n.childNodes);
      continue;
    }
    for (const a of [...n.attributes]) if (n.tagName !== 'A' || (a.name !== 'href' && a.name !== 'target')) n.removeAttribute(a.name);
    if (n.tagName === 'A') {
      const href = cleanHref(n.getAttribute('href'));
      if (href) n.setAttribute('href', href);
      else n.removeAttribute('href');
      if (n.getAttribute('target') === '_blank') n.setAttribute('rel', 'noopener');
      else n.removeAttribute('target');
    }
  }
}

/** Web, email and phone links, or a page/anchor on this site. Nothing else (javascript:, data:…). */
export function cleanHref(value) {
  const v = String(value || '').trim();
  if (!v) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return /^(https?|mailto|tel):/i.test(v) ? v : '';
  return v;
}

/** "https://youtu.be/abc…", "…watch?v=…", "/shorts/…" or a bare id → the 11-character id. */
export function youtubeId(value) {
  const v = String(value || '').trim();
  if (/^[\w-]{11}$/.test(v)) return v;
  return v.match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/)?.[1] || '';
}

function plain(value) {
  const t = document.createElement('template');
  t.innerHTML = String(value);
  return t.content.textContent.replace(/\s+/g, ' ').trim();
}

/* ---------------------------------------------------------------- for the on-page editor (editmode.js) */

export { isContent };
/** Put one changed text or link on the page, cleaned the same way as the panel's own. */
export const putText = (key, value) => put(key, value, false);
/** Typed or pasted words → the simple formatting a text may hold (bold, accent, links, line breaks). */
export function cleanWords(html) {
  const box = document.createElement('div');
  box.append(fragment(html, false));
  return box.innerHTML;
}

/* ---------------------------------------------------------------- cache */

function readCache() {
  try {
    const data = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    return data && typeof data.text === 'object' ? data : null;
  } catch {
    return null;
  }
}
function writeCache(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    /* private mode or storage full: the panel is asked again next time */
  }
}
