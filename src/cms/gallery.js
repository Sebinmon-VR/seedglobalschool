import { cms, cmsEnabled } from './api.js';
import { esc, fmtDate, safeUrl } from './format.js';
import { loadPhotoFeed } from './photos.js';
import { albumPhotos } from './albumPhotos.js';
import { relayout, appear } from './list.js';
import { carousel } from '../ui/carousel.js';

/**
 * Gallery (photos) page, from the admin panel's Photo gallery:
 *  - "Albums": one per day or event (photos uploaded from Events & live or the Academic
 *    calendar land in an album named after it). The chosen album plays as a carousel
 *    above the album cards: the newest one, or the one in gallery.html?album=<name>
 *    (links from the calendar and events).
 *  - "Latest photos" with album filters, above the site's built-in photos.
 * Both stay hidden until the panel has photos.
 */
export async function initGallery({ reduced, scrollToEl }) {
  const block = document.getElementById('latest-photos');
  if (!block || !cmsEnabled) return;
  try {
    const [feed, albums] = await Promise.all([
      loadPhotoFeed({
        list: document.getElementById('photo-list'),
        more: document.getElementById('photo-more'),
        filters: document.getElementById('album-filters'),
        reduced,
      }),
      cms.albums().catch(() => ({ items: [] })),
    ]);
    block.hidden = !feed.has;
    if (feed.has) await initAlbums((albums.items || []).filter((a) => a.album && a.count), { reduced, scrollToEl });
    relayout();
  } catch (err) {
    console.info('[SEED] Could not load photos from the control panel:', err.message);
  }
}

async function initAlbums(albums, { reduced, scrollToEl }) {
  const section = document.getElementById('albums');
  const show = document.getElementById('album-show');
  const list = document.getElementById('album-list');
  if (!section || !show || !list || !albums.length) return;
  const metaOf = (a) => {
    const when = fmtDate(a.event_date || a.updated_at);
    return `${Number(a.count)} photo${a.count === 1 ? '' : 's'}${when ? ` · ${when}` : ''}`;
  };

  list.innerHTML = albums
    .map((a) => {
      const cover = safeUrl(a.cover_url);
      return `<button class="album-card" type="button" data-album="${esc(a.album)}" aria-pressed="false">
        <span class="album-card__img">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" decoding="async" />` : ''}</span>
        <span class="album-card__text"><strong>${esc(a.album)}</strong><span>${esc(metaOf(a))}</span></span>
      </button>`;
    })
    .join('');

  let current = null;
  async function open(name) {
    const album = albums.find((a) => a.album === name) || albums[0];
    if (album.album === current) return;
    current = album.album;
    list.querySelectorAll('.album-card').forEach((c) => {
      const on = c.dataset.album === current;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
    try {
      const photos = await albumPhotos(current);
      if (album.album !== current) return; // another album was chosen meanwhile
      show.replaceChildren(carousel(photos, { title: current, meta: metaOf(album) }));
      appear([show.firstElementChild], reduced);
      relayout();
    } catch (err) {
      console.info('[SEED] Could not load the album:', err.message);
    }
  }

  const wanted = new URLSearchParams(location.search).get('album');
  section.hidden = false;
  await open(wanted || albums[0].album);
  appear([...list.children], reduced);
  if (wanted) requestAnimationFrame(() => scrollToEl(section));

  list.addEventListener('click', (e) => {
    const card = e.target.closest('[data-album]');
    if (!card) return;
    open(card.dataset.album);
    const url = new URL(location.href);
    url.searchParams.set('album', card.dataset.album);
    url.hash = 'albums';
    history.replaceState(null, '', url);
    scrollToEl(section);
  });
}
