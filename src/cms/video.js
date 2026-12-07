import { esc, fmtDate, playerUrl, safeUrl } from './format.js';

/**
 * Video tiles for videos from the admin panel (News and Videos pages): YouTube, Instagram,
 * Facebook and Vimeo links, other links, and uploaded files. Instagram reels and posts
 * play upright in the viewer; everything else plays widescreen.
 */
const NAMES = { youtube: 'YouTube', instagram: 'Instagram', facebook: 'Facebook', vimeo: 'Vimeo', file: 'Video', link: 'Video' };
const videos = new Map();

/** youtube | instagram | facebook | vimeo | file | link (the panel sends it; older panels don't) */
export function platformOf(v) {
  if (v.platform && NAMES[v.platform]) return v.platform;
  if (v.source === 'upload') return 'file';
  const url = `${v.embed_url || ''} ${v.video_url || ''}`;
  if (/youtube|youtu\.be/.test(url)) return 'youtube';
  if (/instagram\.com/.test(url)) return 'instagram';
  if (/facebook\.com|fb\.watch/.test(url)) return 'facebook';
  if (/vimeo\.com/.test(url)) return 'vimeo';
  return 'link';
}

export function videoTile(v) {
  videos.set(String(v.id), v);
  const platform = platformOf(v);
  const thumb = safeUrl(v.thumbnail_url);
  const meta = [v.category, fmtDate(v.created_at)].filter(Boolean).map(esc).join(' · ');
  return `<article class="mtile mtile--${platform}" data-video="${Number(v.id)}" tabindex="0" role="button" aria-label="Play video: ${esc(v.title)}">
      <div class="mtile__img${thumb ? '' : ' mtile__img--empty'}">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" decoding="async" />` : '<img class="mtile__logo" src="assets/img/logo-footer.png" alt="" width="104" height="62" />'}<span class="mtile__play" aria-hidden="true"></span>${platform === 'file' || platform === 'link' ? '' : `<span class="mtile__source">${NAMES[platform]}</span>`}</div>
      ${meta ? `<p class="mtile__when">${meta}</p>` : ''}<h4>${esc(v.title)}</h4>${v.description ? `<p>${esc(v.description)}</p>` : ''}
    </article>`;
}

/** Clicking (or Enter on) a tile in `list` plays it. */
export function bindVideoTiles(list, player) {
  const play = (tile) => tile && playVideo(videos.get(tile.dataset.video), player);
  list.addEventListener('click', (e) => play(e.target.closest('.mtile[data-video]')));
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const tile = e.target.closest('.mtile[data-video]');
    if (!tile) return;
    e.preventDefault();
    play(tile);
  });
}

export function playVideo(v, { openFile, openFrame }) {
  if (!v) return;
  const file = v.source === 'upload' && safeUrl(v.video_url);
  if (file) return openFile(file, v.title, safeUrl(v.thumbnail_url));
  const embed = v.embed_url && playerUrl(v.embed_url, { autoplay: true });
  if (embed) return openFrame(embed, v.title, { portrait: platformOf(v) === 'instagram' });
  const link = safeUrl(v.video_url);
  if (link) window.open(link, '_blank', 'noopener');
}
