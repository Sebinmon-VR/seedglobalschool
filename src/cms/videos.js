import { cms, cmsEnabled } from './api.js';
import { esc, safeUrl } from './format.js';
import { pager, appear } from './list.js';
import { videoTile, bindVideoTiles, platformOf } from './video.js';
import { youtubeId } from './content.js';

/**
 * Videos page, from the admin panel's Videos:
 *  - videos marked "Feature" (with a thumbnail, not Instagram) lead the big player's list,
 *    followed by the site's own YouTube episodes
 *  - "All videos": every video, filtered by category, Instagram reels and posts included
 * Without the panel the page keeps its built-in YouTube episodes.
 */
const PER_PAGE = 9;

export async function initVideos({ reduced, openFrame, openFile }) {
  if (!cmsEnabled) return;
  await Promise.all([featured().catch(() => {}), all({ reduced, openFrame, openFile }).catch((err) => console.info('[SEED] Could not load videos from the control panel:', err.message))]);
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

/** Every video, with category filters and "More videos". */
async function all({ reduced, openFrame, openFile }) {
  const section = document.getElementById('all-videos');
  const list = document.getElementById('video-list');
  const more = document.getElementById('video-more');
  const filters = document.getElementById('video-filters');
  if (!section || !list) return;
  let category = '';
  const p = pager({ list, more, reduced, fetchPage: (page) => cms.videos({ page, limit: PER_PAGE, category }), render: videoTile });
  const first = await p.next();
  if (!first?.total) return;
  bindVideoTiles(list, { openFrame, openFile });
  section.hidden = false;
  appear([...list.children], reduced);

  // categories from the panel (only worth filtering when there are a few)
  const { items } = await cms.videos({ limit: 50 }).catch(() => ({ items: [] }));
  const names = [...new Set(items.map((v) => v.category).filter(Boolean))];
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
