/**
 * A photo carousel for one day or event: one large photo at a time, arrows, a counter
 * and a strip of thumbnails. Swiping uses the browser's own scroll snapping, so it
 * feels natural on phones; the arrow keys work when it has focus. Each photo opens
 * full screen in the lightbox (it is a `button[data-full]`, like the gallery tiles).
 *
 * photos: [{ src, alt, caption }]
 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function carousel(photos, { title = '', meta = '', link = null } = {}) {
  const el = document.createElement('div');
  el.className = 'carousel';
  el.tabIndex = 0;
  el.setAttribute('role', 'region');
  el.setAttribute('aria-roledescription', 'carousel');
  el.setAttribute('aria-label', title ? `Photos: ${title}` : 'Photos');
  const n = photos.length;
  el.innerHTML = `
    <div class="carousel__head">
      <div><h3 class="carousel__title">${esc(title)}</h3>${meta ? `<p class="carousel__meta">${esc(meta)}</p>` : ''}</div>
      <div class="carousel__tools"><span class="carousel__count" aria-live="polite">1 / ${n}</span>${link ? `<a class="link-arrow" href="${esc(link.href)}">${esc(link.text)}</a>` : ''}</div>
    </div>
    <div class="carousel__viewport">
      <ul class="carousel__track">${photos
        .map(
          (p, i) => `<li class="carousel__slide" aria-roledescription="slide" aria-label="${i + 1} of ${n}">
            <button type="button" data-full="${esc(p.src)}" aria-label="Open photo ${i + 1} full screen"><img src="${esc(p.src)}" alt="${esc(p.alt)}" ${i > 1 ? 'loading="lazy" ' : ''}decoding="async" /></button>
            ${p.caption ? `<p class="carousel__caption">${esc(p.caption)}</p>` : ''}
          </li>`,
        )
        .join('')}</ul>
      <button class="carousel__nav carousel__nav--prev" type="button" aria-label="Previous photo"></button>
      <button class="carousel__nav carousel__nav--next" type="button" aria-label="Next photo"></button>
    </div>
    ${n > 1 ? `<div class="carousel__thumbs">${photos.map((p, i) => `<button type="button" data-go="${i}" aria-label="Photo ${i + 1}"><img src="${esc(p.src)}" alt="" loading="lazy" decoding="async" /></button>`).join('')}</div>` : ''}`;

  const track = el.querySelector('.carousel__track');
  const count = el.querySelector('.carousel__count');
  const prev = el.querySelector('.carousel__nav--prev');
  const next = el.querySelector('.carousel__nav--next');
  const thumbs = [...el.querySelectorAll('[data-go]')];
  let index = 0;

  const go = (i) => {
    const to = Math.max(0, Math.min(n - 1, i));
    track.scrollTo({ left: to * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const update = () => {
    index = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    count.textContent = `${index + 1} / ${n}`;
    prev.disabled = index === 0;
    next.disabled = index >= n - 1;
    thumbs.forEach((t, i) => t.classList.toggle('is-on', i === index));
    // keep the current thumbnail in view (only the strip scrolls, never the page)
    const strip = thumbs[index]?.parentElement;
    if (strip) strip.scrollTo({ left: thumbs[index].offsetLeft - (strip.clientWidth - thumbs[index].clientWidth) / 2, behavior: 'smooth' });
  };
  let frame = 0;
  track.addEventListener('scroll', () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }, { passive: true });
  prev.addEventListener('click', () => go(index - 1));
  next.addEventListener('click', () => go(index + 1));
  thumbs.forEach((t) => t.addEventListener('click', () => go(Number(t.dataset.go))));
  el.addEventListener('keydown', (e) => {
    if (e.target.closest('.carousel__thumbs') && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.key === 'ArrowLeft') go(index - 1);
    else if (e.key === 'ArrowRight') go(index + 1);
    else return;
    e.preventDefault();
  });
  el.classList.toggle('carousel--single', n < 2);
  requestAnimationFrame(update);
  return el;
}
