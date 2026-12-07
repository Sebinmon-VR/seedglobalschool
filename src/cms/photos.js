import { cms } from './api.js';
import { esc, safeUrl } from './format.js';
import { pager, appear } from './list.js';

/**
 * Photos from the panel's Photo gallery, with album filters and "More photos".
 * Used on the Gallery page ("Latest photos", also opened from an album card or a
 * gallery.html?album=… link) and the News page, and for one album (`album`, no
 * filters) on the Sports and Arts pages.
 * Resolves to { has: at least one published photo, select(album): show one album }.
 */
export async function loadPhotoFeed({ list, more, filters, reduced, perPage = 9, album: only = '', start = '' }) {
  let album = only || start;
  const p = pager({ list, more, reduced, fetchPage: (page) => cms.gallery({ page, limit: perPage, album }), render: photoTile });
  let [first, albums] = await Promise.all([p.next(), filters ? cms.albums().catch(() => ({ items: [] })) : { items: [] }]);
  if (!first?.total && album && !only) {
    // an album link that no longer has photos: show all of them instead
    album = '';
    p.reset();
    first = await p.next();
  }
  if (!first?.total) return { has: false, select: async () => {} };

  async function select(name) {
    if (name === album) return;
    album = name;
    filters?.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.album === album);
      b.setAttribute('aria-pressed', String(b.dataset.album === album));
    });
    p.reset();
    try {
      if (await p.next()) appear([...list.children], reduced);
    } catch (err) {
      console.info('[SEED] Could not load the album:', err.message);
    }
  }

  const names = (albums.items || []).map((a) => a.album).filter(Boolean);
  if (filters && names.length > 1) {
    filters.innerHTML = ['', ...names]
      .map((n) => `<button type="button" data-album="${esc(n)}"${n === album ? ' class="is-on"' : ''} aria-pressed="${n === album}">${esc(n || 'All')}</button>`)
      .join('');
    filters.hidden = false;
    filters.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-album]');
      if (btn) select(btn.dataset.album);
    });
  }
  return { has: true, select };
}

export function photoTile(g) {
  const url = safeUrl(g.url);
  if (!url) return '';
  // the panel fills in a title from the file name ("IMG 2034"), so prefer the caption or album
  const label = g.caption || g.album || g.title || '';
  return `<figure class="tile"><button data-full="${esc(url)}" aria-label="${esc(label ? `Open photo: ${label}` : 'Open photo')}"><img src="${esc(url)}" alt="${esc(g.caption || g.title || '')}" loading="lazy" decoding="async" /></button>${label ? `<figcaption>${esc(label)}</figcaption>` : ''}</figure>`;
}
