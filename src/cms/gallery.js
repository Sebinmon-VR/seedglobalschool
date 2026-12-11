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
 *  - "Latest photos" with album filters. The panel starts with the site's own ten photos
 *    (to change, add to or remove), so the built-in ones show only while the panel has none.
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
    // the panel's Photo gallery starts with the site's own photos, so they are not shown twice
    for (const id of ['own-photos-head', 'photo-grid']) document.getElementById(id)?.toggleAttribute('hidden', feed.has);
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

  /* ---------- school years (June–May): one tab per year, newest first ---------- */
  const yearOf = new Map(albums.map((a) => [a.album, a.academic_year || schoolYear(a.event_date || a.first_at || a.updated_at)]));
  const years = [...new Set(yearOf.values())].filter(Boolean).sort().reverse();
  const tabs = document.getElementById('album-years');
  const setUrl = (params) => {
    const url = new URL(location.href);
    for (const [k, v] of Object.entries(params)) v ? url.searchParams.set(k, v) : url.searchParams.delete(k);
    url.hash = 'albums';
    history.replaceState(null, '', url);
  };
  function showYear(year) {
    list.querySelectorAll('.album-card').forEach((c) => (c.hidden = !!year && yearOf.get(c.dataset.album) !== year));
    tabs?.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.year === year);
      b.setAttribute('aria-pressed', String(b.dataset.year === year));
    });
    relayout();
  }
  if (tabs && years.length > 1) {
    tabs.innerHTML = [['', 'All years'], ...years.map((y) => [y, y])]
      .map(([y, label]) => `<button type="button" data-year="${esc(y)}" aria-pressed="false">${esc(label)}</button>`)
      .join('');
    tabs.hidden = false;
    tabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-year]');
      if (!btn) return;
      const year = btn.dataset.year;
      showYear(year);
      const first = albums.find((a) => !year || yearOf.get(a.album) === year);
      if (first) open(first.album);
      setUrl({ year, album: first?.album });
    });
  }

  const params = new URLSearchParams(location.search);
  const wanted = params.get('album');
  const wantedYear = params.get('year')?.replace('-', '–');
  const startAlbum = albums.find((a) => a.album === wanted) || albums.find((a) => wantedYear && yearOf.get(a.album) === wantedYear) || albums[0];
  section.hidden = false;
  showYear(wanted ? yearOf.get(startAlbum.album) || '' : years.includes(wantedYear) ? wantedYear : '');
  await open(startAlbum.album);
  appear([...list.children], reduced);
  if (wanted || wantedYear) requestAnimationFrame(() => scrollToEl(section));

  list.addEventListener('click', (e) => {
    const card = e.target.closest('[data-album]');
    if (!card) return;
    open(card.dataset.album);
    setUrl({ album: card.dataset.album });
    scrollToEl(section);
  });
}

/** The school year (June to May) a date falls in, like "2025–26", in Indian time. */
export function schoolYear(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric' }).formatToParts(d);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value);
  const start = m >= 6 ? y : y - 1;
  return `${start}–${String(start + 1).slice(2)}`;
}
