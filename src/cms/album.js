import { cms, cmsEnabled } from './api.js';
import { loadPhotoFeed } from './photos.js';
import { relayout } from './list.js';

/**
 * Sports and Arts pages: photos from the matching album in the admin panel's Photo
 * gallery. <section data-album="sport"> uses the first album with a word in its name
 * that starts with one of the listed words (e.g. "Sports Day 2026"). The section
 * stays hidden until that album has a photo.
 */
export async function initAlbums({ reduced }) {
  const blocks = [...document.querySelectorAll('[data-album]')];
  if (!blocks.length || !cmsEnabled) return;
  try {
    const names = ((await cms.albums()).items || []).map((a) => a.album).filter(Boolean);
    for (const block of blocks) {
      const words = block.dataset.album.split(',').map((w) => w.trim()).filter(Boolean);
      const re = new RegExp(`\\b(${words.join('|')})`, 'i');
      const album = names.find((n) => re.test(n));
      if (!album) continue;
      const { has } = await loadPhotoFeed({ list: block.querySelector('.album-list'), more: block.querySelector('.album-more'), reduced, album });
      block.hidden = !has;
      if (has) relayout();
    }
  } catch (err) {
    console.info('[SEED] Could not load photos from the control panel:', err.message);
  }
}
