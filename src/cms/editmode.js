import { CMS_URL } from './api.js';
import { whenContentReady, isContent, putText, cleanWords } from './content.js';
import { renderSections } from './sections.js';
import { PIC_SIZES, picSizeKey, picSizeOf, sizePictures } from './picsize.js';
import { layoutEditor } from './layout.js';

/**
 * On-page editing for the SEED Web Admin panel ("Pages" → a page).
 *
 * The panel opens the real page in a frame with ?seed-edit. This module then lets the admin
 * click straight on the page: words become editable where they stand, a picture offers
 * "Replace picture", and links and videos can be changed from a small bar. Nothing is saved
 * from here: every change is sent to the panel (postMessage), which shows Save / Discard and
 * stores the changes through its own signed-in API. Opened anywhere else, edit mode does
 * nothing, and messages are only exchanged with the panel's own address.
 *
 * Each of the page's own sections has Hide / Show again and move up / down (src/cms/layout.js),
 * saved under "sec/<page>/<section>@data-hidden" and "sec/<page>@data-order".
 *
 * A picture of the website's own also has "− Size" and "+ Size" (src/cms/picsize.js), saved under
 * "img/<picture>@data-size".
 *
 * A paragraph also has options in the bar: its alignment and "Read more" (a long text that
 * starts short). They are saved like a link, under "<key>@data-align" and "<key>@data-more".
 *
 * Page → panel:  ready · loaded · change {key, value|null} · ask {what, key, current} ·
 *                image {key} · navigate {href} · save ·
 *                section-add {after, order} · section-move {id, after, order} ·
 *                section-settings {id} · section-delete {id} · section-photos {id} ·
 *                section-size {id, change}                        (see sections.js)
 * Panel → page:  init {items:[{key,type}], record?, sections?} · set {key, value} · link {url} ·
 *                image-set {key, url} · saved · errors {keys} · sections {list}
 *
 * Words are edited inside a <span data-seed-words> wrapped around "the words" of each
 * data-t element (the same run of text src/cms/content.js replaces), so icons, numbers and
 * other fixed parts of an element stay as they are.
 */
const PANEL = (() => {
  try {
    return new URL(CMS_URL).origin;
  } catch {
    return null;
  }
})();
const send = (msg) => PANEL && window.parent.postMessage({ seed: 'edit', ...msg }, PANEL);

const IMG_PATH = /(?:^|\/)assets\/img\/(.+)\.(?:webp|jpe?g|png|gif|avif)$/i;
const ATTR_NAMES = { href: 'Link', 'data-video': 'Video', 'data-id': 'Video' };
const RENAME = { B: 'STRONG', I: 'EM' };

let items = new Map(); // key → { key, type }
const baseline = new Map(); // key → the words when the page was loaded or last saved
const wraps = new Map(); // key → [the editable spans]
let resolveInit;
/** Resolves with what the panel sent to start with ({ items, record }). */
export const initData = new Promise((r) => (resolveInit = r));

let started = false;
export function startEditMode() {
  if (started || !PANEL) return;
  started = true;
  window.addEventListener('message', (e) => {
    if (e.origin !== PANEL || e.source !== window.parent || e.data?.seed !== 'edit') return;
    handlers[e.data.type]?.(e.data);
  });
  injectStyle();
  document.documentElement.classList.add('seed-editing');
  guardClicks();
  send({ type: 'ready', page: location.pathname.split('/').pop() || 'index.html' });
}

/* ---------------------------------------------------------------- words */

/** Bold and italic as the website writes them; everything else is cleaned like the panel's text. */
function norm(html) {
  const t = document.createElement('template');
  t.innerHTML = String(html ?? '');
  t.content.querySelectorAll('b, i').forEach((n) => {
    const r = document.createElement(RENAME[n.tagName]);
    r.append(...n.childNodes);
    n.replaceWith(r);
  });
  const box = document.createElement('div');
  box.append(t.content);
  return cleanWords(box.innerHTML).replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').replace(/(<br\s*\/?>\s*)+$/i, '').trim();
}
const plainOf = (el) => el.textContent.replace(/\s+/g, ' ').trim();
/** The content of a page: loose lines of text become paragraphs, as the browser leaves the first line bare. */
function blockHtml(node) {
  const box = node.cloneNode(true);
  let p = null;
  for (const n of [...box.childNodes]) {
    const loose = n.nodeType === 3 ? /\S/.test(n.nodeValue) : n.nodeType === 1 && /^(B|I|STRONG|EM|U|A|SPAN|BR|S|SUB|SUP|MARK|SMALL)$/.test(n.tagName);
    if (!loose) {
      if (n.nodeType === 3) n.remove();
      p = null;
      continue;
    }
    if (n.tagName === 'BR' && !p) {
      n.remove();
      continue;
    }
    if (!p) n.before((p = document.createElement('p')));
    p.append(n);
  }
  return box.innerHTML.trim();
}
const valueOf = (span) => (span.dataset.seedRich === '1' ? norm(span.innerHTML) : span.dataset.seedRich === 'block' ? blockHtml(span) : plainOf(span));

/** Wrap the words of one data-t element in an editable span. */
function wrap(el, key, rich) {
  const target = el.children.length === 1 && el.firstElementChild.classList.contains('line__inner') ? el.firstElementChild : el;
  const nodes = [...target.childNodes];
  const at = nodes.map((n, i) => (isContent(n) ? i : -1)).filter((i) => i >= 0);
  const slot = el.hasAttribute('data-slot'); // a place for words that may still be empty
  if (!at.length && !slot) return null;
  const span = document.createElement('span');
  if (slot) span.dataset.seedPlaceholder = el.getAttribute('data-hint') || 'Add text here';
  if (at.length) {
    target.insertBefore(span, nodes[at[0]]);
    nodes.slice(at[0], at[at.length - 1] + 1).forEach((n) => span.append(n));
  } else {
    target.replaceChildren(span);
  }
  return makeEditable(span, key, rich ? '1' : '0');
}

function makeEditable(node, key, rich) {
  node.setAttribute('data-seed-words', key);
  node.dataset.seedRich = rich;
  node.contentEditable = rich === '0' ? 'plaintext-only' : 'true';
  if (node.contentEditable !== 'plaintext-only' && rich === '0') node.contentEditable = 'true'; // browsers without plaintext-only
  node.spellcheck = true;
  if (!wraps.has(key)) wraps.set(key, []);
  wraps.get(key).push(node);
  if (!baseline.has(key)) baseline.set(key, valueOf(node));
  return node;
}

/** Make a whole element editable under a key of the panel's own (pages made in the panel). */
export function editableField(node, key, { block = false, placeholder = '' } = {}) {
  if (placeholder) node.dataset.seedPlaceholder = placeholder;
  node.hidden = false;
  return makeEditable(node, key, block ? 'block' : '0');
}

/** Forget the editable parts whose key starts with `prefix` (they are about to be drawn again). */
function forget(prefix) {
  for (const key of [...wraps.keys()]) {
    if (!key.startsWith(prefix)) continue;
    wraps.delete(key);
    baseline.delete(key);
  }
  if (current && !current.isConnected) current = null;
  hideBar();
}
/** What sections.js needs to make its sections editable. */
const sectionEditor = { field: editableField, send, forget };

function wrapAll() {
  for (const { key, type } of items.values()) {
    if (key.includes('@') || !/^[\w/.@-]+$/.test(key)) continue;
    for (const el of document.body.querySelectorAll(`[data-t="${key}"]`)) {
      if (el.tagName === 'OPTION' || el.closest('[data-seed-ui]')) continue;
      wrap(el, key, type === 'text');
    }
  }
  document.querySelectorAll('a').forEach((a) => (a.draggable = false));
}

function changed(span) {
  const key = span.getAttribute('data-seed-words');
  const value = valueOf(span);
  const dirty = value !== baseline.get(key);
  for (const other of wraps.get(key) || []) {
    other.classList.toggle('is-dirty', dirty);
    other.classList.remove('has-error');
    if (other !== span && other.dataset.seedRich !== 'block') other.innerHTML = span.innerHTML; // a copy of the same words (scrolling rows)
  }
  send({ type: 'change', key, value: dirty ? value : null });
}

/* ---------------------------------------------------------------- the small bar */

let bar;
let current = null; // the span being edited
let savedRange = null;

function button(label, title, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = title;
  if (label instanceof Node) b.append(label);
  else b.textContent = label;
  b.addEventListener('mousedown', (e) => e.preventDefault()); // keep the caret where it is
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn();
  });
  return b;
}
const tag = (name, text) => Object.assign(document.createElement(name), { textContent: text });
const exec = (cmd, arg) => {
  document.execCommand(cmd, false, arg);
  if (current) changed(current);
};

/* Options of a paragraph: alignment and "Read more". `off` is the value that means "as the website has it". */
const OPTION_OFF = { 'data-align': 'auto', 'data-more': 'off' };
const BLOCKS = /^(P|BLOCKQUOTE|LI|DD|FIGCAPTION)$/;
const optionBase = new Map(); // "<key>@<option>" → what was saved when it was first touched
/** The website element a span's words belong to, when it is a paragraph of the website's own. */
function hostOf(span) {
  const key = span.getAttribute('data-seed-words');
  const host = span.parentElement?.closest('[data-t]');
  return host && host.getAttribute('data-t') === key && BLOCKS.test(host.tagName) ? host : null;
}
function setOption(span, name, value) {
  const host = hostOf(span);
  if (!host) return;
  const key = `${span.getAttribute('data-seed-words')}@${name}`;
  if (!optionBase.has(key)) optionBase.set(key, host.getAttribute(name) || '');
  const base = optionBase.get(key);
  if (value === OPTION_OFF[name] && !base) {
    document.querySelectorAll(`[data-t="${host.getAttribute('data-t')}"]`).forEach((el) => el.removeAttribute(name));
    send({ type: 'change', key, value: null });
  } else {
    putText(key, value);
    send({ type: 'change', key, value: value === base ? null : value });
  }
  window.dispatchEvent(new Event('seed:text')); // "Read more" is drawn again
  showBar(span);
}
/** Four lines, as the alignment buttons of any editor show them. */
function alignIcon(kind) {
  const widths = { left: [14, 9, 14, 7], center: [14, 8, 14, 6], right: [14, 9, 14, 7], justify: [14, 14, 14, 14] }[kind];
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  widths.forEach((w, i) => {
    const line = document.createElementNS(ns, 'rect');
    const x = kind === 'left' || kind === 'justify' ? 1 : kind === 'right' ? 15 - w : (16 - w) / 2;
    for (const [k, v] of Object.entries({ x, y: 2 + i * 3.5, width: w, height: 1.6, rx: 0.8, fill: 'currentColor' })) line.setAttribute(k, v);
    svg.append(line);
  });
  return svg;
}
function optionButtons(span) {
  const host = hostOf(span);
  if (!host) return [];
  const out = [Object.assign(document.createElement('i'), { className: 'seed-tools__sep' })];
  const align = host.getAttribute('data-align') || '';
  for (const [kind, title] of [['left', 'Align left'], ['center', 'Centre'], ['right', 'Align right'], ['justify', 'Justify: straight edges on both sides']]) {
    const b = button(alignIcon(kind), title, () => setOption(span, 'data-align', align === kind ? 'auto' : kind));
    b.setAttribute('aria-pressed', String(align === kind));
    out.push(b);
  }
  const more = host.getAttribute('data-more') === 'on';
  if (host.hasAttribute('data-more') || host.textContent.trim().length > 140) {
    const b = button('Read more', more ? 'Show the whole text again' : 'Show only the first lines, with a "Read more" button to open the rest', () => setOption(span, 'data-more', more ? 'off' : 'on'));
    b.setAttribute('aria-pressed', String(more));
    out.push(b);
  }
  return out;
}

/** The links and videos that can be changed at this spot: [{ key, label, value }] */
function attrsAt(node) {
  const out = [];
  for (let el = node; el && el !== document.body; el = el.parentElement) {
    const id = el.getAttribute?.('data-t');
    if (!id) continue;
    for (const [name, label] of Object.entries(ATTR_NAMES)) {
      const key = `${id}@${name}`;
      if (items.has(key) && !out.some((o) => o.key === key)) out.push({ key, label, value: el.getAttribute(name) || '' });
    }
  }
  return out;
}
const pageLink = (node) => {
  const href = node.closest?.('a[href]')?.getAttribute('href') || '';
  return /^[a-z0-9-]+\.html([?#].*)?$/i.test(href) ? href : null;
};

function showBar(node, point) {
  bar ||= document.body.appendChild(Object.assign(document.createElement('div'), { className: 'seed-tools' }));
  bar.setAttribute('data-seed-ui', '');
  const span = node.closest('[data-seed-words]');
  const parts = [];
  if (span) {
    const rich = span.dataset.seedRich;
    if (rich !== '0') {
      parts.push(button(tag('b', 'B'), 'Bold', () => exec('bold')), button(tag('i', 'I'), rich === 'block' ? 'Italic' : 'Accent: the coloured words in a heading', () => exec('italic')));
      if (rich === 'block') {
        parts.push(
          button('H2', 'Heading', () => exec('formatBlock', '<h2>')),
          button('H3', 'Small heading', () => exec('formatBlock', '<h3>')),
          button('¶', 'Normal text', () => exec('formatBlock', '<p>')),
          button('• List', 'List', () => exec('insertUnorderedList')),
        );
      }
      parts.push(
        button('Link', 'Turn the selected words into a link', () => {
          const sel = window.getSelection();
          savedRange = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
          send({ type: 'ask', what: 'link', current: sel.anchorNode?.parentElement?.closest('a')?.getAttribute('href') || '' });
        }),
        button('Tx', 'Remove formatting', () => {
          exec('removeFormat');
          exec('unlink');
        }),
      );
    }
    parts.push(...optionButtons(span));
    const key = span.getAttribute('data-seed-words');
    if (items.get(key)?.changed) parts.push(button('↺ Original', 'Go back to the website’s own words', () => send({ type: 'ask', what: 'reset', key })));
  }
  for (const a of attrsAt(node)) {
    parts.push(button(`${a.label}: ${a.value.length > 26 ? `${a.value.slice(0, 24)}…` : a.value || 'none'}`, `Change this ${a.label.toLowerCase()}`, () => send({ type: 'ask', what: 'attr', key: a.key, label: a.label, current: a.value })));
  }
  const href = pageLink(node);
  if (href) parts.push(button('Open this page →', 'Edit the page this link leads to', () => send({ type: 'navigate', href })));
  if (!parts.length) return hideBar();
  bar.replaceChildren(...parts);
  bar.hidden = false;
  bar._at = span || point;
  placeBar();
}
function placeBar() {
  if (!bar || bar.hidden) return;
  const r = bar._at instanceof Element ? bar._at.getClientRects()[0] || bar._at.getBoundingClientRect() : { top: bar._at.y, left: bar._at.x, bottom: bar._at.y };
  const h = bar.offsetHeight || 40;
  const top = r.top - h - 10 > 6 ? r.top - h - 10 : r.bottom + 10;
  bar.style.top = `${Math.max(6, Math.min(top, window.innerHeight - h - 6))}px`;
  bar.style.left = `${Math.max(6, Math.min(r.left, window.innerWidth - bar.offsetWidth - 6))}px`;
}
function hideBar() {
  if (bar) bar.hidden = true;
}

/* ---------------------------------------------------------------- clicks, typing, pictures */

function guardClicks() {
  // links and forms do nothing while editing; buttons (menu, tabs) keep working
  window.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('[data-seed-ui]')) return;
      const span = e.target.closest('[data-seed-words]');
      if (e.target.closest('a[href]')) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      if (!span) showBar(e.target, { x: e.clientX, y: e.clientY });
    },
    true,
  );
  window.addEventListener('submit', (e) => (e.preventDefault(), e.stopImmediatePropagation()), true);

  document.addEventListener('focusin', (e) => {
    const span = e.target.closest?.('[data-seed-words]');
    if (!span) return;
    current = span;
    if (span.dataset.seedRich === 'block') document.execCommand('defaultParagraphSeparator', false, 'p');
    showBar(span);
  });
  document.addEventListener('focusout', (e) => {
    const span = e.target.closest?.('[data-seed-words]');
    if (span) setTimeout(() => document.activeElement !== span && current === span && ((current = null), hideBar()), 200);
    if (span?.parentElement?.closest('[data-more]')) window.dispatchEvent(new Event('seed:more')); // a text that starts short is measured again
  });
  document.addEventListener('input', (e) => {
    const span = e.target.closest?.('[data-seed-words]');
    if (span) changed(span);
  });
  document.addEventListener('keydown', (e) => {
    const span = e.target.closest?.('[data-seed-words]');
    if (!span) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      send({ type: 'save' });
    }
    if (e.key === 'Enter' && span.dataset.seedRich !== 'block') {
      e.preventDefault();
      if (e.shiftKey && span.dataset.seedRich === '1') document.execCommand('insertLineBreak');
      else span.blur();
    }
    if (e.key === 'Escape') span.blur();
    e.stopPropagation(); // the page's own shortcuts (arrow keys in carousels…) stay out of the way
  }, true);
  document.addEventListener('paste', (e) => {
    const span = e.target.closest?.('[data-seed-words]');
    if (!span) return;
    e.preventDefault();
    const text = e.clipboardData?.getData('text/plain') || '';
    document.execCommand('insertText', false, span.dataset.seedRich === 'block' ? text : text.replace(/\s+/g, ' '));
  });
  window.addEventListener('scroll', () => (placeBar(), hidePicButton()), { passive: true, capture: true });

  // pictures: "Replace picture" on the built-in picture under the pointer
  let raf = 0;
  window.addEventListener('mousemove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (e.target.closest?.('[data-seed-ui]')) return;
      const img = document.elementsFromPoint(e.clientX, e.clientY).find((n) => n.tagName === 'IMG' && imgKey(n));
      if (img) showPicButton(img);
      else hidePicButton();
    });
  });
  window.addEventListener('touchstart', (e) => {
    const img = e.target.tagName === 'IMG' && imgKey(e.target) ? e.target : null;
    if (img) showPicButton(img);
  }, { passive: true });
}

const imgKey = (img) => img.dataset.seedImg || (img.getAttribute('src') || '').match(IMG_PATH)?.[1] || null;
let picBtn; // the bar on the picture under the pointer: Replace picture · − Size · + Size
const picBase = new Map(); // picture → its size when it was first touched (what is saved)
/** One step along Small · Medium · Large · Full for a picture of the website's own. */
function resizePicture(dir) {
  const key = picBtn._key;
  const img = picBtn._img;
  if (!key || !img?.isConnected) return;
  const now = picSizeOf(img);
  const to = PIC_SIZES[PIC_SIZES.indexOf(now) + dir];
  if (!to) return;
  if (!picBase.has(key)) picBase.set(key, now);
  sizePictures(key, to);
  send({ type: 'change', key: picSizeKey(key), value: to === picBase.get(key) ? null : to });
  requestAnimationFrame(() => showPicButton(img));
}
function showPicButton(img) {
  if (!picBtn) {
    picBtn = Object.assign(document.createElement('div'), { className: 'seed-imgbar' });
    picBtn.setAttribute('data-seed-ui', '');
    picBtn._replace = button('Replace picture', 'Put another picture here', () => send({ type: 'image', key: picBtn._key }));
    picBtn._smaller = button('− Size', 'Make this picture smaller', () => resizePicture(-1));
    picBtn._bigger = button('+ Size', 'Make this picture bigger', () => resizePicture(1));
    picBtn._label = Object.assign(document.createElement('span'), { className: 'seed-imgbar__size' });
    picBtn.append(picBtn._replace, picBtn._smaller, picBtn._label, picBtn._bigger);
    document.body.append(picBtn);
  }
  const r = img.getBoundingClientRect();
  if (r.width < 60 || r.height < 40) return hidePicButton();
  const key = imgKey(img);
  picBtn._key = key;
  picBtn._img = img;
  // the website's own pictures can be resized; a section's picture has its size on the section
  const sizable = /^[a-z0-9][a-z0-9_-]*(\/[a-z0-9][a-z0-9_.-]*){0,2}$/.test(key);
  const at = PIC_SIZES.indexOf(picSizeOf(img));
  for (const part of [picBtn._smaller, picBtn._bigger, picBtn._label]) part.hidden = !sizable;
  picBtn._smaller.disabled = at <= 0;
  picBtn._bigger.disabled = at >= PIC_SIZES.length - 1;
  picBtn._label.textContent = { small: 'Small', medium: 'Medium', large: 'Large', full: 'Full size' }[PIC_SIZES[at]];
  picBtn.hidden = false;
  picBtn.style.top = `${Math.max(8, Math.min(r.top + 10, window.innerHeight - 46))}px`;
  picBtn.style.left = `${Math.max(8, Math.min(r.left + 10, window.innerWidth - 330))}px`;
}
function hidePicButton() {
  if (picBtn) picBtn.hidden = true;
}

/* ---------------------------------------------------------------- messages from the panel */

let layout = null; // the tools on the page's own sections (layout.js)
const handlers = {
  async init(msg) {
    items = new Map((msg.items || []).map((i) => [i.key, i]));
    resolveInit(msg);
    await whenContentReady(8000); // the words saved in the panel are on the page
    wrapAll();
    if (Array.isArray(msg.sections)) renderSections(msg.sections, sectionEditor);
    layout = layoutEditor({ send }); // Hide, Show again and move on the page's own sections
    send({ type: 'loaded', texts: wraps.size });
  },
  /** Put a value on the page (a link changed in the panel, or words put back to the original). */
  set({ key, value }) {
    if (key.includes('@')) return putText(key, value);
    for (const span of wraps.get(key) || []) {
      span.innerHTML = cleanWords(value);
      span.classList.toggle('is-dirty', valueOf(span) !== baseline.get(key));
    }
    hideBar();
  },
  /** The page's added sections changed (one was added, moved, changed or deleted). */
  sections({ list }) {
    hidePicButton();
    renderSections(Array.isArray(list) ? list : [], sectionEditor);
  },
  link({ url }) {
    if (!url || !current) return;
    current.focus();
    if (savedRange) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
    exec('createLink', url);
  },
  'image-set'({ key, url }) {
    document.querySelectorAll('img').forEach((img) => {
      if (imgKey(img) !== key) return;
      img.dataset.seedImg = key;
      img.removeAttribute('srcset');
      img.src = url;
    });
  },
  saved({ changed: list }) {
    for (const [key, spans] of wraps) {
      baseline.set(key, valueOf(spans[0]));
      spans.forEach((s) => s.classList.remove('is-dirty', 'has-error'));
    }
    for (const c of list || []) if (items.has(c.key)) items.get(c.key).changed = c.changed;
    optionBase.clear();
    picBase.clear();
    layout?.saved();
  },
  errors({ keys }) {
    for (const key of Object.keys(keys || {})) (wraps.get(key) || []).forEach((s) => s.classList.add('has-error'));
    document.querySelector('[data-seed-words].has-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  },
};

/* ---------------------------------------------------------------- look */

function injectStyle() {
  const css = `
  html.seed-editing [data-seed-words] { outline: 1.5px dashed rgba(226, 178, 58, 0); outline-offset: 3px; border-radius: 4px; cursor: text; transition: outline-color .15s, background-color .15s; }
  html.seed-editing [data-seed-words]:hover { outline-color: #e2b23a; background-color: rgba(240, 180, 41, .14); }
  html.seed-editing [data-seed-words]:focus { outline: 2px solid #22a06b; background-color: rgba(34, 160, 107, .08); }
  html.seed-editing [data-seed-words].is-dirty { outline-color: #e2b23a; background-color: rgba(240, 180, 41, .24); }
  html.seed-editing [data-seed-words].has-error { outline: 2px solid #d64545; }
  html.seed-editing [data-seed-words]:empty::before { content: attr(data-seed-placeholder); opacity: .45; }
  html.seed-editing [data-seed-words]:empty { display: inline-block; min-width: 4em; min-height: 1em; }
  html.seed-editing [data-slot] > [data-seed-words]:empty { display: block; padding: 10px 12px; outline-color: rgba(34, 160, 107, .55); }
  html.seed-editing [data-seed-rich="block"] { display: block !important; min-height: 6em; cursor: text; }
  html.seed-editing [data-seed-rich="block"]:empty { display: block; }
  html.seed-editing .loader, html.seed-editing .live-pill { display: none !important; }
  .seed-tools { position: fixed; z-index: 2147483000; font: 600 13px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing: 0; text-transform: none; }
  .seed-tools { display: flex; flex-wrap: wrap; gap: 2px; max-width: min(96vw, 640px); padding: 4px; border-radius: 11px; background: #0f2a22; box-shadow: 0 10px 30px rgba(0, 0, 0, .35); }
  .seed-tools[hidden], .seed-imgbar[hidden], .seed-imgbar [hidden] { display: none; }
  .seed-tools button { all: unset; box-sizing: border-box; display: inline-grid; place-items: center; min-width: 32px; height: 32px; padding: 0 9px; border-radius: 8px; color: #fff; font: inherit; white-space: nowrap; cursor: pointer; }
  .seed-tools button:hover { background: rgba(255, 255, 255, .14); }
  .seed-tools button[aria-pressed="true"] { background: #f0b429; color: #2b1d00; }
  .seed-tools__sep { align-self: center; width: 1px; height: 18px; margin: 0 4px; background: rgba(255, 255, 255, .25); }
  .seed-imgbar { position: fixed; z-index: 2147482000; display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: 999px; background: #f0b429; color: #2b1d00; font: 700 13px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing: 0; text-transform: none; box-shadow: 0 6px 18px rgba(0, 0, 0, .35); }
  .seed-imgbar button { all: unset; box-sizing: border-box; padding: 7px 12px; border-radius: 999px; font: inherit; white-space: nowrap; cursor: pointer; }
  .seed-imgbar button:hover { background: rgba(255, 255, 255, .45); }
  .seed-imgbar button:disabled { opacity: .35; cursor: default; background: none; }
  .seed-imgbar__size { padding: 0 2px; font-weight: 600; white-space: nowrap; }
  .seed-add { position: relative; z-index: 5; display: grid; place-items: center; height: 0; }
  .seed-add::before { content: ''; position: absolute; left: 4%; right: 4%; top: 0; border-top: 2px dashed rgba(34, 160, 107, .45); opacity: 0; transition: opacity .15s; }
  .seed-add button { all: unset; box-sizing: border-box; position: relative; transform: translateY(-50%); padding: 9px 18px; border-radius: 999px; background: #22a06b; color: #fff; font: 700 13px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; box-shadow: 0 6px 18px rgba(0, 0, 0, .25); cursor: pointer; opacity: .55; transition: opacity .15s, background .15s; }
  main > .seed-add:last-child { height: 64px; }
  main > .seed-add:last-child button { transform: none; }
  main > .seed-add:last-child::before { top: 50%; }
  .seed-add:hover::before, .seed-add:hover button, .seed-add button:focus-visible { opacity: 1; }
  .seed-add button:hover { background: #1b8a5a; }
  html.seed-editing [data-csec] { position: relative; outline: 2px dashed rgba(34, 160, 107, 0); outline-offset: -6px; transition: outline-color .15s; }
  html.seed-editing [data-csec]:hover { outline-color: rgba(34, 160, 107, .5); }
  .seed-sectools { position: absolute; top: 14px; right: 14px; z-index: 6; display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 11px; background: #0f2a22; box-shadow: 0 10px 30px rgba(0, 0, 0, .3); font: 600 13px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; opacity: .35; transition: opacity .15s; }
  [data-csec]:hover > .seed-sectools, [data-sec-key]:hover > .seed-sectools, .seed-sectools:focus-within { opacity: 1; }
  html.seed-editing main > [data-sec-key] { position: relative; outline: 2px dashed rgba(34, 160, 107, 0); outline-offset: -6px; transition: outline-color .15s; }
  html.seed-editing main > [data-sec-key]:hover { outline-color: rgba(34, 160, 107, .35); }
  html.seed-editing main > [data-off] { outline-color: rgba(214, 69, 69, .55); }
  html.seed-editing main > [data-off] > :not(.seed-sectools) { opacity: .28; filter: grayscale(1); pointer-events: none; }
  html.seed-editing main > [data-off] > .seed-sectools { opacity: 1; background: #7a1f1f; }
  html.seed-editing main > [data-off] > .seed-sectools .seed-sectools__name { color: #ffd9d9; }
  .seed-sectools__name { padding: 0 10px 0 8px; color: #9fd8bf; letter-spacing: 0; text-transform: none; }
  .seed-sectools button { all: unset; box-sizing: border-box; display: inline-grid; place-items: center; min-width: 30px; height: 30px; padding: 0 9px; border-radius: 8px; color: #fff; font: inherit; cursor: pointer; }
  .seed-sectools button:hover { background: rgba(255, 255, 255, .14); }
  .csec__nopic { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 100%; min-height: 240px; border: 2px dashed rgba(34, 160, 107, .6); border-radius: 14px; color: #22a06b; font: 700 15px/1 system-ui, -apple-system, 'Segoe UI', sans-serif; cursor: pointer; }
  .csec__note { padding: 18px; border: 2px dashed rgba(34, 160, 107, .5); border-radius: 12px; font: 500 14px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; }
  @media (hover: none) { .seed-add button, .seed-sectools { opacity: 1; } }`;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
}
