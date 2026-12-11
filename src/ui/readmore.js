/**
 * "Read more" for long texts. A text with data-more="on" (switched on in the admin panel's
 * on-page editor, see src/cms/editmode.js) shows its first lines, with a button under it
 * that opens the rest. Texts short enough to fit are left alone.
 */
const LINES = 6;
const texts = new Set();

export function initReadMore() {
  refresh();
  window.addEventListener('seed:text', refresh); // words or options changed in the panel
  window.addEventListener('seed:more', refresh); // new long texts: people from the panel, words just typed in the editor
  let timer;
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 150);
  });
  document.fonts?.ready.then(refresh);
}

function refresh() {
  for (const el of texts) if (!el.isConnected || el.getAttribute('data-more') !== 'on') remove(el);
  document.querySelectorAll('[data-more="on"]').forEach(measure);
}

function measure(el) {
  const cs = getComputedStyle(el);
  const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
  const limit = Math.round(line * (Number(el.dataset.moreLines) || LINES));
  el.style.setProperty('--more-h', `${limit}px`);
  texts.add(el);
  const long = el.scrollHeight > limit + line * 1.5; // a line or two more is not worth a button
  el.classList.toggle('has-more', long);
  if (!long) {
    el.classList.remove('is-open');
    el.style.maxHeight = 'none';
    el._more?.remove();
    el._more = null;
    return;
  }
  if (!el.classList.contains('is-open')) el.style.maxHeight = '';
  if (!el._more) {
    const btn = (el._more = document.createElement('button'));
    btn.type = 'button';
    btn.className = 'more-btn';
    btn.setAttribute('data-seed-ui', '');
    btn.addEventListener('click', () => toggle(el));
    label(el);
  }
  if (el.nextSibling !== el._more) el.after(el._more);
}

function label(el) {
  const open = el.classList.contains('is-open');
  el._more.textContent = open ? 'Show less' : 'Read more';
  el._more.setAttribute('aria-expanded', String(open));
}

function toggle(el) {
  const open = !el.classList.contains('is-open');
  el.style.maxHeight = `${el.scrollHeight}px`; // a height the browser can animate from or to
  if (open) {
    el.classList.add('is-open');
  } else {
    void el.offsetHeight;
    el.classList.remove('is-open');
    el.style.maxHeight = '';
    // closing a long text from its end: keep its start in view
    if (el.getBoundingClientRect().top < 100) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  label(el);
  setTimeout(() => {
    if (el.classList.contains('is-open')) el.style.maxHeight = 'none';
    window.dispatchEvent(new Event('seed:layout'));
  }, 650);
}

function remove(el) {
  texts.delete(el);
  el.classList.remove('has-more', 'is-open');
  el.style.removeProperty('--more-h');
  el.style.maxHeight = '';
  el._more?.remove();
  el._more = null;
}
