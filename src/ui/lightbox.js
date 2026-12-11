import gsap from 'gsap';

/** Full-screen viewer for gallery photos, prize posters, photo carousels and videos. */
const PHOTO_BUTTONS = '.tile button[data-full], .poster button[data-full], .carousel__slide button[data-full], .csec-photo button[data-full]';

export function initLightbox({ lenis }) {
  const box = document.getElementById('lightbox');
  if (!box) return { openVideo: () => {}, openFrame: () => {}, openFile: () => {}, openPhotos: () => {} };
  const stage = box.querySelector('.lightbox__stage');
  const caption = box.querySelector('.lightbox__caption');
  let shots = []; // [{ src, alt, caption }]
  let idx = 0;
  let lastFocus = null;
  const shotOf = (btn) => ({
    src: btn.dataset.full,
    alt: btn.querySelector('img')?.alt || '',
    caption: (btn.closest('figure, .carousel__slide')?.querySelector('figcaption, .carousel__caption')?.innerText || '').replace(/\s+/g, ' ').trim(),
  });
  // photos to page through: the photos of the same carousel or photo section, or the visible gallery tiles and posters
  const groupOf = (btn) => {
    const own = btn.closest('.carousel, .csec-photos');
    return [...(own ? own.querySelectorAll('.carousel__slide button[data-full], .csec-photo button[data-full]') : document.querySelectorAll('.tile:not(.is-hidden) button[data-full], .poster button[data-full]'))];
  };

  const showImage = (i) => {
    idx = (i + shots.length) % shots.length;
    const shot = shots[idx];
    const img = new Image();
    img.src = shot.src;
    img.alt = shot.alt;
    stage.replaceChildren(img);
    caption.textContent = [shots.length > 1 ? `${idx + 1} / ${shots.length}` : '', shot.caption].filter(Boolean).join(' · ');
    gsap.fromTo(img, { autoAlpha: 0, scale: 0.97 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'power3.out' });
  };
  const open = (fn) => {
    lastFocus = document.activeElement;
    box.hidden = false;
    lenis?.stop();
    gsap.fromTo(box, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35 });
    fn();
    box.querySelector('.lightbox__close').focus();
  };
  const close = () =>
    gsap.to(box, {
      autoAlpha: 0, duration: 0.3,
      onComplete: () => {
        box.hidden = true;
        box.classList.remove('is-video', 'is-portrait');
        stage.replaceChildren();
        if (!document.body.classList.contains('menu-open')) lenis?.start();
        lastFocus?.focus();
      },
    });
  /** Any embeddable player (YouTube, Vimeo, Facebook; Instagram reels and posts upright). */
  const openFrame = (src, title = '', { portrait = false } = {}) =>
    open(() => {
      box.classList.add('is-video');
      box.classList.toggle('is-portrait', portrait);
      const f = document.createElement('iframe');
      f.src = src;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      f.title = title;
      stage.replaceChildren(f);
      caption.textContent = title;
    });
  /** A video file uploaded to the admin panel. */
  const openFile = (src, title = '', poster = null) =>
    open(() => {
      box.classList.add('is-video');
      const v = document.createElement('video');
      v.src = src;
      v.controls = true;
      v.autoplay = true;
      v.playsInline = true;
      if (poster) v.poster = poster;
      v.setAttribute('aria-label', title);
      stage.replaceChildren(v);
      caption.textContent = title;
    });
  const openVideo = (id, title = '') => openFrame(`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`, title);

  /** A list of photos ({ src, alt, caption }) as a full-screen carousel. */
  const openPhotos = (list, start = 0) => {
    if (!list.length) return;
    shots = list;
    open(() => showImage(start));
  };

  document.addEventListener('click', (e) => {
    const btn = e.target.closest(PHOTO_BUTTONS);
    if (!btn) return;
    const group = groupOf(btn);
    openPhotos(group.map(shotOf), group.indexOf(btn));
  });
  // swipe between photos on touch screens
  let touchX = null;
  box.addEventListener('touchstart', (e) => (touchX = e.touches.length === 1 ? e.touches[0].clientX : null), { passive: true });
  box.addEventListener('touchend', (e) => {
    if (touchX === null || box.classList.contains('is-video')) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) showImage(idx + (dx < 0 ? 1 : -1));
  }, { passive: true });
  box.querySelector('.lightbox__close').addEventListener('click', close);
  box.querySelector('.lightbox__nav--prev').addEventListener('click', () => showImage(idx - 1));
  box.querySelector('.lightbox__nav--next').addEventListener('click', () => showImage(idx + 1));
  box.addEventListener('click', (e) => e.target === box && close());
  window.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close();
    if (!box.classList.contains('is-video')) {
      if (e.key === 'ArrowRight') showImage(idx + 1);
      if (e.key === 'ArrowLeft') showImage(idx - 1);
    }
  });
  return { openVideo, openFrame, openFile, openPhotos };
}
