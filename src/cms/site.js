import { loadSections } from './sections.js';
import { cms, cmsEnabled, editMode } from './api.js';
import { esc, safeUrl } from './format.js';

/**
 * Site-wide things controlled from the admin panel (words, links and the calendar are in
 * src/cms/content.js):
 *  - pictures replaced under "Website images" and documents under "Website documents"
 *    (the built-in file shows until then)
 *  - the scrolling notice ticker in the top bar (notices marked "Show in ticker")
 *  - a "Live now" badge while an event is live (Go live button, or between its start and end)
 *  - a "Hiring" tag on the Careers links while the panel has open positions
 *  - links to the pages made under "Pages" (in the menus and footer), and the built-in pages
 *    hidden there (their links are removed; opening one leads to the home page)
 */
export function initCmsSite() {
  if (!cmsEnabled) return;
  renderTicker(readTicker()); // the notices of the last visit, until the panel answers
  cms
    .home()
    .then((home) => {
      // (in the panel's on-page editor a hidden page stays open, so it can still be edited)
      if (!editMode && hidePages(home.hidden_pages || [])) return; // this page is hidden: on the way to the home page
      addPageLinks(home.pages || []);
      if (!editMode) loadSections(home); // in the panel's editor they come from the panel, drafts included
      swapSiteImages(home.site_images || {});
      renderTicker(home.ticker || []);
      writeTicker(home.ticker || []);
      renderLiveBadge(home.live_events || []);
      markHiring(Number(home.open_jobs) || 0);
    })
    .catch((err) => console.info('[SEED] Control panel content is unavailable:', err.message));
}

/**
 * Replace built-in pictures (assets/img/<key>.webp) with the ones uploaded in the panel.
 * Keys match the list in site-images.json, e.g. "team/principal" or "gallery/yoga-day".
 */
const IMG_PATH = /(?:^|\/)assets\/img\/(.+)\.(?:webp|jpe?g|png|gif|avif)$/i;
const DOC_PATH = /(?:^|\/)docs\/(.+)\.(?:pdf|jpe?g|png|webp|docx?|xlsx?|pptx?)$/i;
function swapSiteImages(replacements) {
  if (!Object.keys(replacements).length) return;
  const lookup = (value) => {
    const m = String(value || '').match(IMG_PATH);
    return (m && safeUrl(replacements[m[1]])) || null;
  };
  // documents replaced under "Website documents" (keys like "docs/Academic-Calendar-2025-26")
  document.querySelectorAll('a[href*="docs/"]').forEach((a) => {
    const m = a.getAttribute('href').match(DOC_PATH);
    const url = m && safeUrl(replacements[`docs/${m[1]}`]);
    if (url) a.setAttribute('href', url);
  });
  // links and lightbox sources: just point them at the new file
  for (const attr of ['data-full', 'data-img', 'data-thumb']) {
    document.querySelectorAll(`[${attr}*="assets/img/"]`).forEach((el) => {
      const url = lookup(el.getAttribute(attr));
      if (url) el.setAttribute(attr, url);
    });
  }
  // visible pictures: load the new file first so the old one never blinks out
  document.querySelectorAll('img[src*="assets/img/"]').forEach((img) => {
    const url = lookup(img.getAttribute('src'));
    if (!url) return;
    img.dataset.seedImg = img.getAttribute('src').match(IMG_PATH)[1]; // which built-in picture this is (for the on-page editor)
    img.removeAttribute('srcset');
    if (img.loading === 'lazy' && !img.complete) {
      img.src = url;
      return;
    }
    const next = new Image();
    next.src = url;
    next.decode().then(
      () => (img.src = url),
      () => (img.src = url),
    );
  });
}

/**
 * The last ticker notices are kept in the browser and shown at once on the next visit: on
 * phones the ticker is a strip of its own above the logo bar, and the page would otherwise
 * jump down when the notices arrive.
 */
const TICKER_KEY = 'seed-ticker';
function readTicker() {
  try {
    const items = JSON.parse(localStorage.getItem(TICKER_KEY) || '[]');
    return Array.isArray(items) ? items.filter((n) => n && n.title) : [];
  } catch {
    return [];
  }
}
function writeTicker(items) {
  try {
    localStorage.setItem(TICKER_KEY, JSON.stringify(items.map(({ id, title, priority }) => ({ id, title, priority }))));
  } catch {
    /* private mode or storage full: the ticker simply arrives with the panel's answer */
  }
}

let tickerShown = '';
function renderTicker(list) {
  const el = document.getElementById('cms-ticker');
  if (!el) return;
  const items = list.map((n) => ({ id: Number(n.id) || 0, title: String(n.title || ''), priority: n.priority })).filter((n) => n.title);
  const shown = JSON.stringify(items);
  if (shown === tickerShown) return; // the same notices as before: the scrolling is not restarted
  tickerShown = shown;
  document.documentElement.classList.toggle('has-ticker', items.length > 0); // styles: main.css, "notice ticker"
  if (!items.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const links = (hidden) =>
    items
      .map(
        (n) =>
          `<a href="news.html#notice-${n.id}"${n.priority === 'urgent' ? ' class="is-urgent"' : ''}${hidden ? ' tabindex="-1"' : ''}>${esc(n.title)}</a>`,
      )
      .join('');
  // two identical sets so the loop is seamless; the copy is hidden from screen readers
  el.innerHTML = `<span class="ticker__label">Notices</span>
    <div class="ticker__window"><div class="ticker__track">
      <span class="ticker__set">${links(false)}</span><span class="ticker__set" aria-hidden="true">${links(true)}</span>
    </div></div>`;
  const chars = items.reduce((n, i) => n + i.title.length, 0);
  el.style.setProperty('--ticker-dur', `${Math.max(18, chars * 0.22 + items.length * 2)}s`);
  el.hidden = false;
}

function renderLiveBadge(events) {
  if (!events.length || document.body.classList.contains('page--news')) return;
  const e = events[0];
  const a = document.createElement('a');
  a.className = 'live-pill';
  a.href = 'news.html#live';
  a.setAttribute('data-cms', '');
  a.innerHTML = `<span class="live-dot" aria-hidden="true"></span><strong>Live now</strong><span class="live-pill__title">${esc(e.title)}</span>`;
  document.body.appendChild(a);
  // visible near the top of the page; fades out once the visitor scrolls into the content
  const update = () => a.classList.toggle('is-away', window.scrollY > window.innerHeight * 0.6);
  window.addEventListener('scroll', update, { passive: true });
  update();
}

/** "Hiring" next to the Careers links in the top bar and menu while there are openings. */
function markHiring(count) {
  if (!count) return;
  document.querySelectorAll('.topbar a[href="careers.html"], .menu__info a[href="careers.html"]').forEach((a) => {
    a.classList.add('is-hiring');
    a.setAttribute('aria-label', `Careers: ${count} open position${count === 1 ? '' : 's'}`);
  });
}

/* ---------------------------------------------------------------- pages from the panel */

const pad2 = (n) => String(n).padStart(2, '0');
const renumberMenu = () => document.querySelectorAll('.menu__list a > span:first-child').forEach((s, i) => (s.textContent = pad2(i + 1)));

/**
 * Built-in pages hidden under "Pages" in the panel: every link to them goes (menus, footer,
 * buttons; a link inside a sentence keeps its words), and a visitor who opens one is sent to
 * the home page. Returns true when this very page is hidden.
 */
function hidePages(hidden) {
  if (!hidden.length) return false;
  const here = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  if (hidden.includes(here)) {
    location.replace('index.html');
    return true;
  }
  document.querySelectorAll('a[href]').forEach((a) => {
    const m = a.getAttribute('href').match(/^([a-z0-9-]+)\.html(?:[#?].*)?$/i);
    if (!m || !hidden.includes(m[1])) return;
    if (a.classList.contains('nav__trigger')) {
      a.removeAttribute('href'); // the opener of a dropdown: the list under it stays
      a.setAttribute('role', 'button');
      a.tabIndex = 0;
    } else if (a.closest('.site-header, .menu, .footer') || a.matches('.btn, .link-arrow')) {
      a.remove();
    } else {
      const span = document.createElement('span');
      span.append(...a.childNodes);
      a.replaceWith(span);
    }
  });
  document.querySelectorAll('.nav__item').forEach((item) => {
    if (!item.querySelector('.nav__menu a')) item.remove();
  });
  renumberMenu();
  return false;
}

/**
 * Pages made under "Pages" in the panel get their links: in the full menu and the footer, and
 * in one of the top bar's lists when the panel says so (menu_group: about | academics |
 * student-life | gallery). menu_group "none" gets no link at all.
 */
function addPageLinks(pages) {
  const list = document.querySelector('.menu__list');
  const footer = document.querySelector('.footer__col[aria-label="Explore"]');
  const menuImg = document.getElementById('menu-img');
  const current = document.body.classList.contains('page--custom') ? new URLSearchParams(location.search).get('slug') : null;
  const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text || '' });
  const short = (s) => (s && s.length > 52 ? `${s.slice(0, 50).trimEnd()}…` : s || '');

  for (const p of pages) {
    if (!p.slug || p.menu_group === 'none') continue;
    const link = () => {
      const a = document.createElement('a');
      a.href = `page.html?slug=${encodeURIComponent(p.slug)}`;
      a.setAttribute('data-cms', '');
      if (current === p.slug) a.classList.add('is-active');
      return a;
    };
    const label = p.menu_label || p.title;

    const dropdown = document.querySelector(`.nav__item[data-menu-group="${p.menu_group}"] .nav__menu`);
    if (dropdown) {
      const a = link();
      a.append(make('strong', label), make('span', short(p.summary)));
      dropdown.append(a);
    }
    if (list) {
      const a = link();
      a.append(make('span', ''), make('strong', label), make('em', short(p.summary)));
      const img = safeUrl(p.cover_image_url);
      if (img && menuImg) a.addEventListener('pointerenter', () => menuImg.setAttribute('src', img));
      list.append(a);
    }
    if (footer) {
      const a = link();
      a.textContent = label;
      footer.append(a);
    }
  }
  renumberMenu();
}
