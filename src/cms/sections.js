import { cms } from './api.js';
import { safeUrl } from './format.js';
import { cleanHref } from './content.js';
import { renderForm } from './form.js';
import { carousel } from '../ui/carousel.js';

/**
 * Sections added to a page from the admin panel (Pages → a page → "Add a section here").
 *
 * The panel keeps, for each page, a list of sections: { id, after, type, style, title, body,
 * image_url, image_side, button_label, button_link, items, form }. `after` is the id of the
 * page's own section the new one follows ('' = the first free spot, an unknown id = the end).
 * New sections never go between the chapters of a page's opening journey: the first free spot
 * is right after it.
 *
 * Kinds: text · text-image · banner · cards · image · photos · form. They are drawn with the
 * website's own styles, so they look like the rest of the page. "photos" holds several pictures
 * ({ id, url, caption }), shown as a grid or as a carousel (`layout`). `size` (small · medium ·
 * large · full) sets how large the pictures of an image, text-image or photos section are.
 *
 * In the panel's on-page editor (editmode.js passes `edit`), every spot shows "Add a section
 * here", and each added section can be typed in, moved, changed and deleted.
 */

/** The page's name in the panel: "about" for about.html, "custom-12" for a page made in the panel. */
export const pageKey = (customId) => (customId ? `custom-${customId}` : (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index');

/** Ask the panel for this page's sections and draw them (only when the panel says it has some). */
export async function loadSections(home) {
  const key = pageKey();
  if (document.body.classList.contains('page--custom') || !(home?.section_pages || []).includes(key)) return;
  try {
    renderSections((await cms.sections(key)).items || []);
  } catch {
    /* the page stays as it is */
  }
}

const main = () => document.getElementById('main') || document.querySelector('main');
const el = (tag, className, text) => {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
};

/** The spots where a section may go: [{ id, node }] in page order. node = the element it follows. */
function spots() {
  const m = main();
  if (!m) return [];
  const own = [...m.children].filter((n) => !n.hasAttribute('data-csec') && !n.hasAttribute('data-seed-ui') && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName));
  const lastChapter = own.reduce((at, n, i) => (n.classList.contains('chapter') ? i : at), -1);
  const out = [];
  if (lastChapter >= 0) out.push({ id: '', node: own[lastChapter] });
  own.forEach((n, i) => {
    if (i > lastChapter) out.push({ id: n.id || `#${i}`, node: n });
  });
  if (!out.length && own.length) out.push({ id: '', node: own[own.length - 1] });
  return out;
}

let drawn = [];
let editor = null;
// the page's own sections were moved (layout.js): the added ones go back after their own section
window.addEventListener('seed:sections', () => (drawn.length || editor) && renderSections(drawn));

/** Draw the sections (again). `edit` is given by the on-page editor only. */
export function renderSections(list, edit = editor) {
  const m = main();
  if (!m) return;
  editor = edit || null;
  drawn = Array.isArray(list) ? list : [];
  m.querySelectorAll(':scope > [data-csec], :scope > .seed-add').forEach((n) => n.remove());
  editor?.forget('sec:');

  const where = spots();
  const last = where[where.length - 1];
  const groups = new Map(where.map((s) => [s.id, []]));
  for (const s of drawn) if (editor || !isEmpty(s)) (groups.get(s.after) || groups.get(last?.id) || []).push(s);

  for (const spot of where) {
    let at = spot.node;
    const put = (node) => {
      at.after(node);
      at = node;
    };
    const group = groups.get(spot.id);
    if (editor) put(addBar(spot.id, group, 0));
    group.forEach((s, i) => {
      put(build(s, spot.id, group, i));
      if (editor) put(addBar(spot.id, group, i + 1));
    });
  }
  window.dispatchEvent(new Event('seed:layout'));
}

/** Nothing to show yet (just added in the panel and not written): visitors do not get an empty band. */
function isEmpty(s) {
  if (s.type === 'form') return !s.form;
  if (s.type === 'image') return !s.image_url;
  if (s.type === 'photos') return !photosOf(s).length;
  const cards = s.type === 'cards' && (s.items || []).some((c) => c.title || c.text);
  return !s.title && !s.body && !s.image_url && !cards;
}

/* ---------------------------------------------------------------- one section */

/** Picture sizes, and the size each kind has until one is chosen in the panel. */
const SIZES = ['small', 'medium', 'large', 'full'];
const USUAL_SIZE = { image: 'full', 'text-image': 'large', photos: 'medium' };
const sizeOf = (s) => (SIZES.includes(s.size) ? s.size : USUAL_SIZE[s.type] || 'large');
const photosOf = (s) => (Array.isArray(s.photos) ? s.photos : []).filter((p) => safeUrl(p?.url));

function build(s, spotId, group, index) {
  const sec = el('section', `section csec csec--${s.type}${s.style === 'tint' ? ' section--tint' : s.style === 'dark' ? ' section--dark' : ''}`);
  sec.setAttribute('data-csec', s.id);
  const box = el('div', 'container');
  sec.append(box);
  const key = (f) => `sec:${s.id}:${f}`;

  const heading = () => {
    if (!s.title && !editor) return null;
    const h = el('h2', 'section-title csec__title', s.title);
    editor?.field(h, key('title'), { placeholder: 'Heading' });
    return h;
  };
  const text = (placeholder = 'Click here and write…') => {
    if (!s.body && !editor) return null;
    const d = el('div', 'article csec__body');
    d.innerHTML = s.body || ''; // cleaned by the panel when it is saved (sanitize-html allow-list)
    editor?.field(d, key('body'), { block: true, placeholder });
    return d;
  };
  const button = () => {
    const href = cleanHref(s.button_link);
    if (!editor && (!s.button_label || !href)) return null;
    const a = el('a', 'btn btn--gold csec__btn');
    a.href = href || '#';
    const label = el('span', '', s.button_label);
    a.append(label);
    editor?.field(label, key('button_label'), { placeholder: 'Words on the button' });
    return a;
  };
  const picture = (className) => {
    const src = safeUrl(s.image_url);
    if (!src && !editor) return null;
    const fig = el('figure', className);
    if (src) {
      const img = el('img');
      Object.assign(img, { src, alt: s.title || '', loading: 'lazy', decoding: 'async' });
      if (editor) img.dataset.seedImg = `sec:${s.id}`;
      fig.append(img);
    } else {
      const b = el('button', 'csec__nopic', 'Choose a picture');
      b.type = 'button';
      b.setAttribute('data-seed-ui', '');
      b.addEventListener('click', () => editor.send({ type: 'image', key: `sec:${s.id}` }));
      fig.append(b);
    }
    return fig;
  };
  const add = (parent, ...nodes) => parent.append(...nodes.filter(Boolean));

  if (s.type === 'text-image') {
    const grid = el('div', `split csec__split csec__split--${sizeOf(s)}${s.image_side === 'left' ? ' split--rev' : ''}`);
    const words = el('div', 'csec__words');
    add(words, heading(), text(), button());
    add(grid, words, picture('csec__img'));
    box.append(grid);
  } else if (s.type === 'banner') {
    box.classList.add('csec__center');
    add(box, heading(), text('A line or two that invites people to act'), button());
  } else if (s.type === 'cards') {
    add(box, heading(), text('A short introduction (optional)'));
    const grid = el('div', 'cards3 csec__cards');
    (s.items || []).forEach((c, i) => {
      if (!editor && !c.title && !c.text) return;
      const card = el('div', 'csec-card');
      const h = el('h3', 'csec-card__title', c.title);
      const p = el('p', 'csec-card__text', c.text);
      editor?.field(h, key(`items.${i}.title`), { placeholder: 'Title' });
      editor?.field(p, key(`items.${i}.text`), { placeholder: 'A few words' });
      card.append(h, p);
      grid.append(card);
    });
    box.append(grid);
  } else if (s.type === 'image') {
    const fig = picture(`csec__wide csec__wide--${sizeOf(s)}`);
    if (fig && (s.title || editor)) {
      const cap = el('figcaption', 'csec__caption', s.title);
      editor?.field(cap, key('title'), { placeholder: 'A line under the picture (optional)' });
      fig.append(cap);
    }
    add(box, fig);
  } else if (s.type === 'photos') {
    add(box, heading(), text('A short introduction (optional)'));
    const photos = photosOf(s);
    if (!photos.length) {
      // only in the editor: visitors never get an empty section
      const b = el('button', 'csec__nopic', 'Add photos');
      b.type = 'button';
      b.setAttribute('data-seed-ui', '');
      b.addEventListener('click', () => editor.send({ type: 'section-photos', id: s.id }));
      box.append(b);
    } else if (s.layout === 'carousel') {
      const wrap = el('div', `csec-carousel csec-carousel--${sizeOf(s)}`);
      wrap.append(carousel(photos.map((p) => ({ src: safeUrl(p.url), alt: p.caption || s.title || '', caption: p.caption || '' }))));
      box.append(wrap);
    } else {
      const grid = el('div', `csec-photos csec-photos--${sizeOf(s)}`);
      for (const p of photos) {
        const fig = el('figure', 'csec-photo');
        const b = el('button');
        b.type = 'button';
        b.dataset.full = safeUrl(p.url);
        b.setAttribute('aria-label', p.caption ? `Open the photo: ${p.caption}` : 'Open the photo full screen');
        const img = el('img');
        Object.assign(img, { src: safeUrl(p.url), alt: p.caption || s.title || '', loading: 'lazy', decoding: 'async' });
        b.append(img);
        fig.append(b);
        if (p.caption) fig.append(el('figcaption', '', p.caption));
        grid.append(fig);
      }
      box.append(grid);
    }
  } else if (s.type === 'form') {
    box.classList.add('csec__narrow');
    add(box, heading(), text('A short introduction (optional)'));
    if (s.form) box.append(renderForm(s.form, { pageName: document.title }));
    else if (editor) box.append(el('p', 'csec__note', 'No form is chosen yet. Use “Settings” on this section to choose one of your forms.'));
  } else {
    box.classList.add('csec__narrow');
    add(box, heading(), text());
  }

  if (editor) sec.prepend(tools(s, spotId, group, index));
  return sec;
}

/* ---------------------------------------------------------------- in the on-page editor */

const ids = (group) => group.map((s) => s.id);

/** "Add a section here": the panel asks which kind, then sends the new list. */
function addBar(spotId, group, index) {
  const bar = el('div', 'seed-add');
  bar.setAttribute('data-seed-ui', '');
  const b = el('button', '', '+ Add a section here');
  b.type = 'button';
  b.addEventListener('click', () => {
    const order = ids(group);
    order.splice(index, 0, 'new');
    editor.send({ type: 'section-add', after: spotId, order });
  });
  bar.append(b);
  return bar;
}

/** Move up, move down, picture, settings, delete. */
function tools(s, spotId, group, index) {
  const bar = el('div', 'seed-sectools');
  bar.setAttribute('data-seed-ui', '');
  const btn = (label, title, fn) => {
    const b = el('button', '', label);
    b.type = 'button';
    b.title = title;
    b.addEventListener('click', fn);
    bar.append(b);
  };
  const where = spots();
  const at = where.findIndex((w) => w.id === spotId);
  const groupOf = (spot) => drawn.filter((d) => d.after === spot.id || (spot === where[where.length - 1] && !where.some((w) => w.id === d.after)));
  const move = (dir) => {
    const order = ids(group);
    const to = index + dir;
    if (to >= 0 && to < order.length) {
      order.splice(index, 1);
      order.splice(to, 0, s.id);
      return editor.send({ type: 'section-move', id: s.id, after: spotId, order });
    }
    const next = where[at + dir];
    if (!next) return;
    const other = ids(groupOf(next)).filter((id) => id !== s.id);
    if (dir < 0) other.push(s.id);
    else other.unshift(s.id);
    editor.send({ type: 'section-move', id: s.id, after: next.id, order: other });
  };
  bar.append(el('span', 'seed-sectools__name', `${NAMES[s.type] || 'Section'}${s.status === 'draft' ? ' · hidden' : ''}`));
  if (index > 0 || at > 0) btn('↑', 'Move up', () => move(-1));
  if (index < group.length - 1 || at < where.length - 1) btn('↓', 'Move down', () => move(1));
  if (s.type === 'text-image' || s.type === 'image') btn('Picture', 'Choose or change the picture', () => editor.send({ type: 'image', key: `sec:${s.id}` }));
  if (s.type === 'photos') btn('Photos', 'Add, remove and reorder the photos', () => editor.send({ type: 'section-photos', id: s.id }));
  if (s.type in USUAL_SIZE) {
    const at = SIZES.indexOf(sizeOf(s));
    if (at > 0) btn('− Size', 'Make the pictures smaller', () => editor.send({ type: 'section-size', id: s.id, change: -1 }));
    if (at < SIZES.length - 1) btn('+ Size', 'Make the pictures bigger', () => editor.send({ type: 'section-size', id: s.id, change: 1 }));
  }
  if (s.type === 'cards') {
    if ((s.items || []).length < 6) btn('+ Card', 'Add a card', () => editor.send({ type: 'section-cards', id: s.id, change: 1 }));
    if ((s.items || []).length > 1) btn('− Card', 'Remove the last card', () => editor.send({ type: 'section-cards', id: s.id, change: -1 }));
  }
  btn('Settings', 'Background, picture size, grid or carousel, button link, form…', () => editor.send({ type: 'section-settings', id: s.id }));
  btn('Delete', 'Remove this section', () => editor.send({ type: 'section-delete', id: s.id }));
  return bar;
}

const NAMES = { text: 'Text', 'text-image': 'Text and picture', banner: 'Banner', cards: 'Cards', image: 'Picture', photos: 'Photos', form: 'Form' };
