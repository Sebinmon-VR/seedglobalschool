import { cms, cmsEnabled } from './api.js';
import { safeUrl } from './format.js';

/**
 * Photos of one day or event (an album in the admin panel's Photo gallery).
 * "See photos" links (<a data-album-photos="<album>" href="gallery.html?album=…">) on the
 * calendar and events open them as a full-screen carousel; without the panel (or if it
 * can't be reached) they simply go to the album on the Gallery page.
 */
const cache = new Map();

/** Up to 100 photos as [{ src, alt, caption }], newest first. */
export function albumPhotos(album) {
  if (!cache.has(album)) {
    const request = cms
      .gallery({ album, limit: 100 })
      .then(({ items }) =>
        items.map((g) => ({ src: safeUrl(g.url), alt: g.caption || g.title || album, caption: g.caption || '' })).filter((p) => p.src),
      );
    request.catch(() => cache.delete(album));
    cache.set(album, request);
  }
  return cache.get(album);
}

export function initAlbumLinks({ openPhotos }) {
  if (!cmsEnabled) return;
  document.addEventListener('click', async (e) => {
    const link = e.target.closest('a[data-album-photos]');
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    link.classList.add('is-loading');
    try {
      const photos = await albumPhotos(link.dataset.albumPhotos);
      if (photos.length) openPhotos(photos, 0);
      else location.href = link.href;
    } catch {
      location.href = link.href;
    } finally {
      link.classList.remove('is-loading');
    }
  });
}
