/**
 * A row of videos to slide through: arrows on a computer, a swipe on a phone (the browser's
 * own scroll snapping, as in carousel.js).
 *
 *  - [data-youtube-row]: every video of the school's YouTube channel, newest first, from
 *    site-youtube.json (written when the site is built, see vite.config.js). A video plays
 *    in the site's own viewer. data-limit="12" shows only the newest ones.
 *  - buildRow() is also used for the Instagram reels of the Videos page (src/cms/videos.js).
 *
 * The part of the page that holds a row ([data-video-section]) stays hidden until it has videos.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const when = (d) => (/^\d{4}-\d\d-\d\d$/.test(d || '') ? `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '');

/** Put cards (HTML of <li> items) in `el` as a row with arrows. Returns the track. */
export function buildRow(el, cards, label) {
  el.innerHTML = `<ul class="vrow__track" tabindex="0" role="region" aria-label="${esc(label)}">${cards}</ul>
    <button class="vrow__nav vrow__nav--prev" type="button" aria-label="Earlier videos"></button>
    <button class="vrow__nav vrow__nav--next" type="button" aria-label="More videos"></button>`;
  const track = el.querySelector('.vrow__track');
  const prev = el.querySelector('.vrow__nav--prev');
  const next = el.querySelector('.vrow__nav--next');
  const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  const slide = (dir) => track.scrollBy({ left: dir * Math.max(260, track.clientWidth * 0.82), behavior: smooth() });
  const update = () => {
    const max = track.scrollWidth - track.clientWidth;
    prev.disabled = track.scrollLeft <= 4;
    next.disabled = track.scrollLeft >= max - 4;
    el.classList.toggle('vrow--still', max <= 4); // everything fits: no arrows
  };
  let frame = 0;
  track.addEventListener('scroll', () => (frame ||= requestAnimationFrame(() => ((frame = 0), update()))), { passive: true });
  prev.addEventListener('click', () => slide(-1));
  next.addEventListener('click', () => slide(1));
  track.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    slide(e.key === 'ArrowRight' ? 1 : -1);
  });
  window.addEventListener('resize', update);
  requestAnimationFrame(update);
  return track;
}

export async function initVideoRows({ openVideo }) {
  const rows = [...document.querySelectorAll('[data-youtube-row]')];
  if (!rows.length) return;
  const data = await fetch(new URL('site-youtube.json', document.baseURI))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const videos = (data?.videos || []).filter((v) => v && /^[\w-]{11}$/.test(v.id) && v.title);
  if (!videos.length) return;
  const channel = /^[\w-]{10,40}$/.test(data.channel || '') ? `https://www.youtube.com/channel/${data.channel}` : 'https://www.youtube.com/';

  for (const el of rows) {
    const limit = Number(el.dataset.limit) || videos.length;
    const cards = videos
      .slice(0, limit)
      .map(
        (v, i) => `<li><button class="vcard" type="button" data-yt="${v.id}" aria-label="Play video: ${esc(v.title)}">
          <span class="vcard__img"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="" ${i > 3 ? 'loading="lazy" ' : ''}decoding="async" /><span class="vcard__play" aria-hidden="true"></span></span>
          <strong>${esc(v.title)}</strong>${when(v.published) ? `<em>${when(v.published)}</em>` : ''}
        </button></li>`,
      )
      .join('');
    const last = `<li><a class="vcard vcard--more" href="${el.dataset.more || channel}"${el.dataset.more ? '' : ' target="_blank" rel="noopener"'}><span class="vcard__img"><span>${el.dataset.more ? 'See every video' : 'More on YouTube'}</span></span></a></li>`;
    const track = buildRow(el, cards + (limit < videos.length || !el.dataset.limit ? last : ''), 'Videos from our YouTube channel');
    track.addEventListener('click', (e) => {
      const card = e.target.closest('[data-yt]');
      if (card) openVideo(card.dataset.yt, card.querySelector('strong')?.textContent || '');
    });
    // a video taken off YouTube leaves no picture: its card goes too
    track.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => img.closest('li')?.remove(), { once: true }));
    const section = el.closest('[data-video-section]');
    if (section) section.hidden = false;
  }
  window.dispatchEvent(new Event('seed:layout'));
}
