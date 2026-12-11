/**
 * Editable website content for the SEED Web Admin panel ("Website text").
 *
 * At build time (and on every request in dev) each page's HTML is scanned for its text:
 * headings, paragraphs, list items, buttons, captions, table cells, links, the tab title
 * and search description, chapter names and YouTube videos. Every piece gets a stable
 * key, written into the page as data-t="…", and listed in site-content.json, which the
 * panel reads. Staff edit the words there; src/cms/content.js swaps them in on the site.
 *
 * Keys are <page>/<section id>/<tag>-<hash of the original words>. Header, menu and
 * footer (partials/) use the page "all", so one change shows on every page. Because the
 * hash comes from the original words, a key stays the same when the element moves, and a
 * change made in the panel stops applying (and is listed as "no longer on the website")
 * if a developer rewrites that text in the HTML.
 *
 * Rules (src/cms/content.js uses the same ones when it swaps text in):
 *  - a text item is an element whose words sit directly in it, with only simple inline
 *    formatting inside (em, strong, b, i, small, br, a, …, without a class)
 *  - child elements with a class, plain <span>s, icons and other markup are kept as they
 *    are ("fixed parts") when they come before or after the words, and get their own item
 *    when they hold words themselves (e.g. the "01" in a kicker)
 *  - an element holding only separate pieces (e.g. <a><strong>Title</strong><em>Note</em></a>)
 *    is split into one item per piece
 *  - add data-no-edit to anything that scripts fill in or that must not be edited
 *  - an empty element with data-slot="name" is a place for words to be added in the panel
 *    (data-label names it in the panel, data-hint is what the on-page editor shows in it)
 */
import crypto from 'node:crypto';
import { parse, parseFragment, serialize } from 'parse5';

/** Simple inline formatting that can sit inside a text item. */
export const INLINE = new Set(['em', 'i', 'strong', 'b', 'small', 'br', 'sup', 'sub', 'u', 'mark', 'abbr', 'time', 'a', 'q', 's', 'wbr', 'cite', 'code']);
const SKIP = new Set(['script', 'style', 'svg', 'noscript', 'template', 'iframe', 'canvas', 'video', 'audio', 'textarea', 'input', 'img', 'picture', 'source', 'object']);
/** Section-like elements whose id groups the items below them. */
const GROUPS = new Set(['section', 'header', 'footer', 'aside', 'main', 'nav', 'dialog', 'article']);

const LABELS = {
  title: 'Browser tab title', h1: 'Main heading', h2: 'Heading', h3: 'Subheading', h4: 'Subheading', h5: 'Subheading', h6: 'Subheading',
  p: 'Paragraph', li: 'List item', blockquote: 'Quote', figcaption: 'Caption', dt: 'Number or term', dd: 'Description',
  th: 'Table heading', td: 'Table cell', button: 'Button', label: 'Form label', option: 'Choice in a list', legend: 'Form heading',
  summary: 'Summary', caption: 'Table title', span: 'Text', strong: 'Bold text', em: 'Text', b: 'Bold text', small: 'Small text', a: 'Link text', cite: 'Name',
};

/** Numbering and separators in their own <span> ("01", "/", "·") are not worth editing. */
const NUMBERING = /^[\s\d./·|:–—-]{1,4}$/;

const isEl = (n) => !!n.tagName;
const isText = (n) => n.nodeName === '#text';
const attr = (n, name) => n.attrs?.find((a) => a.name === name)?.value;
const hasAttr = (n, name) => !!n.attrs?.some((a) => a.name === name);
const words = (n) => (isText(n) ? n.value : isEl(n) && !SKIP.has(n.tagName) ? (n.childNodes || []).map(words).join('') : '');
const hasWords = (n) => /\S/.test(words(n));
const squash = (s) => s.replace(/\s+/g, ' ').trim();
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 6);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '') || 'x';

/** Inline formatting only, all the way down (the content of a text item). */
function isInline(n) {
  if (isText(n)) return true;
  if (!isEl(n)) return n.nodeName === '#comment';
  if (!INLINE.has(n.tagName) || hasAttr(n, 'class') || hasAttr(n, 'data-no-edit') || hasAttr(n, 'id')) return false;
  return (n.childNodes || []).every(isInline);
}
const isContent = (n) => (isText(n) && /\S/.test(n.value)) || (isEl(n) && isInline(n));
const isBlank = (n) => (isText(n) && !/\S/.test(n.value)) || n.nodeName === '#comment';

/**
 * The words of an element: the run of text and inline formatting, with fixed parts before
 * and after it. null when there are none at this level; { mixed: true } when a fixed part
 * sits in the middle of the words (then only the parts can be edited).
 */
export function wordsOf(el) {
  const nodes = (el.childNodes || []).filter((n) => n.nodeName !== '#comment');
  const at = nodes.map((n, i) => (isContent(n) ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return null;
  const first = at[0];
  const last = at[at.length - 1];
  for (let i = first; i <= last; i++) if (!isContent(nodes[i]) && !isBlank(nodes[i])) return { mixed: true };
  const content = nodes.slice(first, last + 1);
  if (!content.some(hasWords)) return null;
  return { content, fixed: nodes.filter((n, i) => isEl(n) && (i < first || i > last)) };
}

const youtubeThumb = /i\.ytimg\.com\/vi\//;

/**
 * Find the editable content of one HTML file.
 *   source: page id ("about"), or "all" for the shared header/footer partials
 *   fragment: true for partials (no <html>/<head>)
 * Returns { html: the same HTML with data-t keys added, items: [...] }.
 */
export function annotate(html, { source, fragment = false }) {
  const doc = (fragment ? parseFragment : parse)(html, { sourceCodeLocationInfo: true });
  const items = [];
  const inserts = []; // [offset, text]
  const seen = new Map();
  const groupNames = new Map();

  const keyFor = (el, group, basis) => {
    const base = `${source}/${group.id}/${el.tagName}-${hash(`${el.tagName}\n${basis}`)}`;
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base}-${n}` : base;
  };
  const tag = (el, key) => {
    const loc = el.sourceCodeLocation?.startTag;
    if (!loc) return;
    let at = loc.endOffset - 1; // the closing ">"
    if (html[at - 1] === '/') at -= 1;
    inserts.push([at, ` data-t="${key}"`]);
  };
  const add = (item, group) => items.push({ ...item, page: source, section: group.name, anchor: group.anchor });

  /** Sections (and the header, menu, footer…) with an id group the items inside them. */
  function groupOf(el, parent) {
    const id = attr(el, 'id');
    let gid = null;
    if (id && (GROUPS.has(el.tagName) || parent.top)) gid = slug(id);
    else if (el.tagName === 'footer' && parent.top) gid = 'footer';
    if (!gid) return parent;
    if (!groupNames.has(gid)) groupNames.set(gid, sectionName(el, gid));
    return { id: gid, anchor: id || null, name: groupNames.get(gid), top: false };
  }

  /** Attribute items: links, chapter names, YouTube videos. */
  function attrItems(el, group, textKey) {
    const list = [];
    const href = attr(el, 'href');
    if (el.tagName === 'a' && href && !href.startsWith('#') && !/^javascript:/i.test(href)) {
      list.push({ attr: 'href', type: 'link', label: linkLabel(href), value: href });
    }
    if (hasAttr(el, 'data-stage') && attr(el, 'data-name')) list.push({ attr: 'data-name', type: 'plain', label: 'Name in the side guide', value: attr(el, 'data-name') });
    if (attr(el, 'data-video')) {
      list.push({ attr: 'data-video', type: 'video', label: 'YouTube video', value: attr(el, 'data-video') });
      if (attr(el, 'data-title')) list.push({ attr: 'data-title', type: 'plain', label: 'Video title in the player', value: attr(el, 'data-title') });
    }
    if (el.tagName === 'button' && attr(el, 'data-id') && youtubeThumb.test(attr(el, 'data-thumb') || '')) {
      list.push({ attr: 'data-id', type: 'video', label: 'YouTube video', value: attr(el, 'data-id') });
    }
    if (!list.length) return null;
    const key = textKey || keyFor(el, group, list.map((a) => `${a.attr}=${a.value}`).join('\n') + `\n${squash(words(el)).slice(0, 80)}`);
    for (const a of list) {
      add({ key: `${key}@${a.attr}`, type: a.type, label: a.label, default: a.value, ...(textKey ? { parent: textKey } : {}) }, group);
    }
    return key;
  }

  function textItem(el, group, content) {
    const frag = { nodeName: '#document-fragment', childNodes: content };
    const value = squash(serialize(frag));
    const key = keyFor(el, group, value);
    add({ key, type: 'text', label: textLabel(el), default: value }, group);
    return key;
  }

  function visit(el, group) {
    if (SKIP.has(el.tagName) || hasAttr(el, 'data-no-edit') || hasAttr(el, 'data-t')) return;
    if (el.tagName === 'span' && NUMBERING.test(words(el)) && !(el.childNodes || []).some(isEl)) return; // "01", "/"
    group = groupOf(el, group);
    // an empty place for words the school may add later (a message under a name…): its key
    // comes from its name, as there are no words yet to make one from
    const slot = attr(el, 'data-slot');
    if (slot && !hasWords(el)) {
      const key = `${source}/${group.id}/${el.tagName}-${slug(slot)}`;
      add({ key, type: 'text', label: attr(el, 'data-label') || 'Text (empty until you add it)', default: '' }, group);
      tag(el, key);
      return;
    }
    const plan = wordsOf(el);
    const direct = (el.childNodes || []).some((n) => isText(n) && /\S/.test(n.value));

    // words directly in this element (with only fixed parts around them). Elements with no
    // words of their own are split into their pieces, so <strong>Title</strong> stays bold.
    if (direct && plan && !plan.mixed) {
      const key = textItem(el, group, plan.content);
      attrItems(el, group, key);
      tag(el, key);
      for (const f of plan.fixed) visit(f, group);
      return;
    }
    if (direct && plan?.mixed) console.warn(`[site-content] ${source}: words around a fixed part in <${el.tagName}> can't be edited: "${squash(words(el)).slice(0, 60)}"`);
    const key = attrItems(el, group, null);
    if (key) tag(el, key);
    for (const c of el.childNodes || []) if (isEl(c)) visit(c, group);
  }

  const top = { id: 'page', anchor: null, name: source === 'all' ? 'Other' : 'Page', top: true };
  if (fragment) {
    for (const c of doc.childNodes) if (isEl(c)) visit(c, top);
  } else {
    const htmlEl = doc.childNodes.find((n) => n.tagName === 'html');
    const head = htmlEl.childNodes.find((n) => n.tagName === 'head');
    const body = htmlEl.childNodes.find((n) => n.tagName === 'body');
    const headGroup = { id: 'head', anchor: null, name: 'Browser tab and search results', top: false };
    for (const el of head.childNodes.filter(isEl)) {
      if (el.tagName === 'title' && hasWords(el)) {
        const value = squash(words(el));
        const key = keyFor(el, headGroup, value);
        add({ key, type: 'title', label: LABELS.title, default: value }, headGroup);
        tag(el, key);
      } else if (el.tagName === 'meta' && attr(el, 'name') === 'description') {
        const key = keyFor(el, headGroup, 'description');
        add({ key: `${key}@content`, type: 'plain', label: 'Description in search results', default: attr(el, 'content') || '' }, headGroup);
        tag(el, key);
      }
    }
    for (const c of body.childNodes) if (isEl(c)) visit(c, top);
  }

  let out = html;
  for (const [at, text] of inserts.sort((a, b) => b[0] - a[0])) out = out.slice(0, at) + text + out.slice(at);
  return { html: out, items };
}

/* ---------------------------------------------------------------- labels */

function findFirst(el, test) {
  for (const c of el.childNodes || []) {
    if (!isEl(c) || SKIP.has(c.tagName)) continue;
    if (test(c)) return c;
    const deep = findFirst(c, test);
    if (deep) return deep;
  }
  return null;
}

const PARTIAL_GROUPS = { header: 'Top bar and header', menu: 'Full-screen menu', footer: 'Footer', lightbox: 'Photo viewer' };

function sectionName(el, gid) {
  if (PARTIAL_GROUPS[gid]) return PARTIAL_GROUPS[gid];
  if (attr(el, 'data-name')) return attr(el, 'data-name');
  const heading = findFirst(el, (c) => /^h[1-3]$/.test(c.tagName));
  const text = heading && squash(words(heading));
  if (text) return text.length > 60 ? `${text.slice(0, 57)}…` : text;
  return gid.replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}

function textLabel(el) {
  const cls = ` ${attr(el, 'class') || ''} `;
  if (/ kicker /.test(cls)) return 'Small heading above';
  if (/ lede /.test(cls)) return 'Intro paragraph';
  if (/ btn /.test(cls)) return 'Button';
  if (/ label /.test(cls)) return 'Small heading';
  if (/ line /.test(cls)) return 'Heading line';
  if (el.tagName === 'a') return 'Link text';
  return LABELS[el.tagName] || 'Text';
}

function linkLabel(href) {
  if (/^tel:/i.test(href)) return 'Phone link';
  if (/^mailto:/i.test(href)) return 'Email link';
  if (/wa\.me|whatsapp/i.test(href)) return 'WhatsApp link';
  if (/^docs\//i.test(href)) return 'Document link';
  if (/^https?:/i.test(href)) return 'Web address';
  return 'Link';
}
