/**
 * The page's own sections, arranged from the admin panel's on-page editor: each section a page
 * was built with (after its opening journey) can be hidden, shown again, and moved up or down.
 *
 * Nothing is deleted: a hidden section stays in the page and only stops being shown, so it can
 * always be brought back. The choices are saved with the website's words:
 *   "sec/<page>/<section>@data-hidden"   "on" (hidden) or "off"
 *   "sec/<page>@data-order"              the sections' names in order, e.g. "story,leadership,join"
 * <section> is the section's id, or "n<position>" when it has none.
 *
 * Sections added in the panel (sections.js) are separate: they follow the built-in section
 * they were placed after, so they move with it.
 */
const NAME = /^[a-z0-9][a-z0-9_.-]*$/;
const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
const mainEl = () => document.getElementById('main') || document.querySelector('main');

let original = null; // [{ key, node }] as the page was built

/** The page's own sections after its opening journey, each with its name. */
function own() {
  if (original) return original;
  const m = mainEl();
  if (!m || !NAME.test(page)) return (original = []);
  const kids = [...m.children].filter((n) => !n.hasAttribute('data-csec') && !n.hasAttribute('data-seed-ui') && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(n.tagName));
  const lastChapter = kids.reduce((at, n, i) => (n.classList.contains('chapter') ? i : at), -1);
  const used = new Set();
  original = [];
  kids.forEach((node, i) => {
    if (i <= lastChapter) return;
    let key = NAME.test(node.id) && !used.has(node.id) ? node.id : `n${i}`;
    while (used.has(key)) key += 'x';
    used.add(key);
    node.dataset.secKey = key;
    original.push({ key, node });
  });
  return original;
}

export const hiddenKey = (section) => `sec/${page}/${section}@data-hidden`;
export const orderKey = () => `sec/${page}@data-order`;
/** { page, section } for a "hidden" key, { page } for an "order" key, null for any other key. */
export function layoutKey(key) {
  const hidden = /^sec\/([^/@]+)\/([^/@]+)@data-hidden$/.exec(key);
  if (hidden) return { page: hidden[1], section: hidden[2] };
  const order = /^sec\/([^/@]+)@data-order$/.exec(key);
  return order ? { page: order[1] } : null;
}

/** The sections' names as they stand on the page now. */
export const currentOrder = () => {
  const list = own();
  const at = new Map(list.map((s) => [s.node, s.key]));
  return [...(mainEl()?.children || [])].filter((n) => at.has(n)).map((n) => at.get(n));
};

function setOrder(keys) {
  const list = own();
  if (!list.length) return;
  const byKey = new Map(list.map((s) => [s.key, s.node]));
  const wanted = [...new Set(keys.filter((k) => byKey.has(k)))];
  // sections the list does not name keep their place among the others, in the page's own order
  const all = [...wanted, ...list.map((s) => s.key).filter((k) => !wanted.includes(k))];
  if (all.join() === currentOrder().join()) return;
  // start from whatever stands before the first of them (the last chapter of the journey, if any)
  let at = byKey.get(currentOrder()[0]).previousElementSibling;
  while (at && (at.hasAttribute('data-csec') || at.classList.contains('seed-add'))) at = at.previousElementSibling;
  const parent = list[0].node.parentElement;
  for (const key of all) {
    const node = byKey.get(key);
    if (at) at.after(node);
    else parent.prepend(node);
    at = node;
  }
  window.dispatchEvent(new Event('seed:sections')); // sections added in the panel go back after their own section
}

/** Put one saved choice on the page. Returns false when it is for another page. */
export function applyLayout(key, value) {
  const k = layoutKey(key);
  if (!k || k.page !== page) return false;
  if (k.section) {
    const sec = own().find((s) => s.key === k.section);
    if (!sec) return false;
    sec.node.toggleAttribute('data-off', String(value).trim() === 'on');
    return true;
  }
  setOrder(String(value).split(',').map((s) => s.trim()).filter(Boolean));
  return own().length > 0;
}

/** Back to the page as it was built. */
export function restoreLayout(key) {
  const k = layoutKey(key);
  if (!k || k.page !== page) return;
  if (k.section) own().find((s) => s.key === k.section)?.node.removeAttribute('data-off');
  else setOrder(own().map((s) => s.key));
}

/* ---------------------------------------------------------------- in the on-page editor */

/** "Hide", "Show again", move up and down on each of the page's own sections. */
export function layoutEditor({ send }) {
  const list = own();
  if (!list.length) return { saved() {} };
  let baseOrder = currentOrder().join();
  const baseHidden = new Map(list.map((s) => [s.key, s.node.hasAttribute('data-off')]));

  const el = (tag, className, text) => Object.assign(document.createElement(tag), { className: className || '', textContent: text ?? '' });
  const draw = () => {
    const order = currentOrder();
    for (const { key, node } of list) {
      node.querySelector(':scope > .seed-sectools')?.remove();
      const bar = el('div', 'seed-sectools');
      bar.setAttribute('data-seed-ui', '');
      const off = node.hasAttribute('data-off');
      const btn = (label, title, fn) => {
        const b = el('button', '', label);
        b.type = 'button';
        b.title = title;
        b.addEventListener('click', fn);
        bar.append(b);
      };
      const at = order.indexOf(key);
      bar.append(el('span', 'seed-sectools__name', off ? 'Hidden on the website' : 'Page section'));
      if (at > 0) btn('↑', 'Move this section up', () => move(key, -1));
      if (at < order.length - 1) btn('↓', 'Move this section down', () => move(key, 1));
      btn(off ? 'Show again' : 'Hide', off ? 'Show this section on the website again' : 'Take this section off the website (you can bring it back)', () => toggle(key, node));
      node.prepend(bar);
    }
  };
  const toggle = (key, node) => {
    const off = !node.hasAttribute('data-off');
    node.toggleAttribute('data-off', off);
    send({ type: 'change', key: hiddenKey(key), value: off === baseHidden.get(key) ? null : off ? 'on' : 'off' });
    draw();
    window.dispatchEvent(new Event('seed:layout'));
  };
  const move = (key, dir) => {
    const order = currentOrder();
    const from = order.indexOf(key);
    const to = from + dir;
    if (from < 0 || to < 0 || to >= order.length) return;
    order.splice(to, 0, order.splice(from, 1)[0]);
    setOrder(order);
    send({ type: 'change', key: orderKey(), value: order.join() === baseOrder ? null : order.join() });
    draw();
    list.find((s) => s.key === key)?.node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    window.dispatchEvent(new Event('seed:layout'));
  };
  draw();
  return {
    /** The panel saved: what is on the page is now what is saved. */
    saved() {
      baseOrder = currentOrder().join();
      for (const s of list) baseHidden.set(s.key, s.node.hasAttribute('data-off'));
    },
  };
}
