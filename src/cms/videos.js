import { cms, cmsEnabled } from './api.js';
import { esc, safeUrl } from './format.js';
import { pager, appear } from './list.js';
import { videoTile, bindVideoTiles, platformOf } from './video.js';
import { youtubeId } from './content.js';
import { buildRow } from '../ui/video-row.js';

/**
 * Videos page, from the admin panel's Videos:
 *  - videos marked "Feature" (with a thumbnail, not Instagram) lead the big player's list,
 *    followed by the site's own YouTube episodes
 *  - Instagram reels and posts: a row of their own, each showing as Instagram shows it
 *  - "All videos": every other video, filtered by category
 * Without the panel the page keeps its built-in YouTube episodes.
 */
const PER_PAGE = 9;

export async function initVideos({ reduced, openFrame, openFile }) {
  if (!cmsEnabled) return;
  await Promise.all([featured().catch(() => {}), instagram().catch(() => {}), all({ reduced, openFrame, openFile }).catch((err) => console.info('[SEED] Could not load videos from the control panel:', err.message))]);
}

/** The panel's featured videos at the top of the player's episode list. */
async function featured() {
  const list = document.getElementById('episodes');
  if (!list) return;
  const { items } = await cms.videos({ featured: 1, limit: 8 });
  const own = new Set([...list.querySelectorAll('button[data-id]')].map((b) => b.dataset.id));
  const picked = items.filter((v) => platformOf(v) !== 'instagram' && safeUrl(v.thumbnail_url) && !own.has(youtubeId(v.video_url || '')));
  if (!picked.length) return;
  const html = picked
    .map((v) => {
      const file = v.source === 'upload' ? safeUrl(v.video_url) : null;
      const embed = !file && safeUrl(v.embed_url);
      if (!file && !embed) return '';
      const src = file ? `data-file="${esc(file)}"` : `data-embed="${esc(embed)}"`;
      return `<li><button ${src} data-thumb="${esc(safeUrl(v.thumbnail_url))}"><span></span><strong>${esc(v.title)}</strong><em>${esc(v.category || 'New')}</em></button></li>`;
    })
    .join('');
  list.insertAdjacentHTML('afterbegin', html);
  // number them again: 01, 02…
  list.querySelectorAll('button > span:first-child').forEach((s, i) => (s.textContent = String(i + 1).padStart(2, '0')));
  window.dispatchEvent(new Event('seed:episodes'));
}

/** Instagram reels and posts side by side; Instagram draws each one (picture, play button, caption). */
async function instagram() {
  const row = document.getElementById('insta-row');
  if (!row) return;
  const { items } = await cms.videos({ limit: 50 });
  const reels = items.filter((v) => platformOf(v) === 'instagram' && /^https:\/\/www\.instagram\.com\/(p|reel|tv)\/[\w-]+\/embed$/.test(v.embed_url || '')).slice(0, 24);
  if (!reels.length) return;
  buildRow(
    row,
    reels.map((v) => `<li><div class="icard"><iframe src="${esc(v.embed_url)}" title="${esc(v.title)}" loading="lazy" scrolling="no" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div></li>`).join(''),
    'Instagram reels',
  );
  // Instagram tells the page how tall each one is
  window.addEventListener('message', (e) => {
    if (e.origin !== 'https://www.instagram.com') return;
    let msg = e.data;
    try {
      if (typeof msg === 'string') msg = JSON.parse(msg);
    } catch {
      return;
    }
    const h = Number(msg?.details?.height);
    if (msg?.type !== 'MEASURE' || !(h > 200 && h < 1600)) return;
    const frame = [...row.querySelectorAll('iframe')].find((f) => f.contentWindow === e.source);
    if (frame) frame.style.height = `${Math.round(h)}px`;
  });
  row.hidden = false;
  document.getElementById('insta-hint')?.remove();
  window.dispatchEvent(new Event('seed:layout'));
}

/** Every video, with category filters and "More videos". */
async function all({ reduced, openFrame, openFile }) {
  const section = document.getElementById('all-videos');
  const list = document.getElementById('video-list');
  const more = document.getElementById('video-more');
  const filters = document.getElementById('video-filters');
  if (!section || !list) return;
  let category = '';
  const p = pager({ list, more, reduced, fetchPage: (page) => cms.videos({ page, limit: PER_PAGE, category }), render: (v) => (platformOf(v) === 'instagram' ? '' : videoTile(v)) });
  const first = await p.next();
  if (!first?.total || !list.children.length) return; // nothing, or only Instagram (shown in its own row)
  bindVideoTiles(list, { openFrame, openFile });
  section.hidden = false;
  appear([...list.children], reduced);

  // categories from the panel (only worth filtering when there are a few)
  const { items } = await cms.videos({ limit: 50 }).catch(() => ({ items: [] }));
  const names = [...new Set(items.filter((v) => platformOf(v) !== 'instagram').map((v) => v.category).filter(Boolean))];
  if (!filters || names.length < 2) return;
  filters.innerHTML = ['', ...names]
    .map((n) => `<button type="button" data-category="${esc(n)}"${n ? '' : ' class="is-on"'} aria-pressed="${!n}">${esc(n || 'All')}</button>`)
    .join('');
  filters.hidden = false;
  filters.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-category]');
    if (!btn || btn.dataset.category === category) return;
    category = btn.dataset.category;
    filters.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('is-on', b === btn);
      b.setAttribute('aria-pressed', String(b === btn));
    });
    p.reset();
    if (await p.next().catch(() => null)) appear([...list.children], reduced);
  });
}
