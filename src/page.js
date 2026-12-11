import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { initChrome } from './ui/chrome.js';
import { initLightbox } from './ui/lightbox.js';
import { initForms, initTabs } from './ui/forms.js';
import { initMedia } from './ui/media.js';
import { initJourney } from './journey.js';
import { initCmsSite } from './cms/site.js';
import { startSiteContent } from './cms/content.js';
import { editMode } from './cms/api.js';
import { initAlbumLinks } from './cms/albumPhotos.js';
import { initFloatingPhotos } from './ui/floating-photos.js';
import { initReadMore } from './ui/readmore.js';
import { initVideoRows } from './ui/video-row.js';

/* Inner pages: About, Academics, Admissions, Events, News, Gallery, Videos, Careers, Contact, Disclosure, articles */
gsap.registerPlugin(ScrollTrigger, SplitText);
// words, links and the calendar changed in the admin panel: before anything is animated
startSiteContent();
// inside the panel's on-page editor the page stays still: no split headings, no smooth scroll
const reduced = editMode || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (editMode) import('./cms/editmode.js').then((m) => m.startEditMode());

const hasJourney = !!document.querySelector('[data-stage]');
if (hasJourney && !location.hash) {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
}
const lenis = reduced ? null : new Lenis({ lerp: 0.085, wheelMultiplier: 0.9 });
if (lenis) {
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
const scrollToEl = (el) => {
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: -100, duration: 1.6 });
  else el.scrollIntoView({ block: 'start' });
};

initChrome({ lenis, reduced });
const journey = hasJourney ? initJourney({ lenis, reduced, intro: 'fade' }) : null;
initFloatingPhotos();
const { openVideo, openFrame, openFile, openPhotos } = initLightbox({ lenis });
initForms();
initTabs(reduced);
initMedia({ reduced, openVideo, scrollToEl });
initReadMore(); // long texts that start short, with "Read more"
initVideoRows({ openVideo }); // the YouTube channel's videos as a row to slide through

// content managed in the SEED Web Admin panel (src/cms/)
initCmsSite();
initAlbumLinks({ openPhotos }); // "See photos" on the calendar and events: that day's photos as a carousel
if (document.body.classList.contains('page--news')) {
  import('./cms/news.js').then(({ initNews }) => initNews({ reduced, openFrame, openFile, scrollToEl }));
}
if (document.body.classList.contains('page--post')) {
  import('./cms/post.js').then(({ initPost }) => initPost());
}
if (document.body.classList.contains('page--custom')) {
  import('./cms/custompage.js').then(({ initCustomPage }) => initCustomPage());
}
if (document.getElementById('latest-photos')) {
  import('./cms/gallery.js').then(({ initGallery }) => initGallery({ reduced, scrollToEl }));
}
if (document.getElementById('job-list') || document.getElementById('apply-form')) {
  import('./cms/careers.js').then(({ initCareers }) => initCareers({ reduced, scrollToEl }));
}
if (document.getElementById('team-faculty') || document.getElementById('committee-list') || document.getElementById('pta-notice-list')) {
  import('./cms/people.js').then(({ initPeople }) => initPeople({ reduced, scrollToEl }));
}
if (document.getElementById('video-list')) {
  import('./cms/videos.js').then(({ initVideos }) => initVideos({ reduced, openFrame, openFile }));
}
if (document.querySelector('[data-album]')) {
  import('./cms/album.js').then(({ initAlbums }) => initAlbums({ reduced }));
}

// same-page anchors scroll smoothly
document.querySelectorAll('a[href*="#"]').forEach((a) => {
  const [path, hash] = a.getAttribute('href').split('#');
  const here = location.pathname.split('/').pop() || 'index.html';
  if (!hash || (path && path !== here)) return;
  a.addEventListener('click', (e) => {
    const el = document.getElementById(hash);
    if (!el) return;
    e.preventDefault();
    document.body.classList.remove('menu-open');
    scrollToEl(el);
  });
});

/* ---------- reveal animations ---------- */
if (!reduced) {
  document.querySelectorAll('.section [data-split], .page-hero [data-split]').forEach((el) => {
    // kept so src/cms/content.js can re-split a heading whose words change
    el._seedSplit = SplitText.create(el, {
      type: 'words,lines',
      mask: 'lines',
      autoSplit: true,
      onSplit: (self) =>
        gsap.from(self.words, { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.04, scrollTrigger: { trigger: el, start: 'top 88%', once: true } }),
    });
  });
  // reveal as soon as an item enters the viewport (IntersectionObserver is reliable with smooth scroll)
  const items = [...document.querySelectorAll('[data-reveal]')].filter((el) => !el.closest('.chapter'));
  if ('IntersectionObserver' in window) {
    gsap.set(items, { autoAlpha: 0, y: 30 });
    let queue = [];
    let timer = null;
    const flush = () => {
      gsap.to(queue, { autoAlpha: 1, y: 0, duration: 1, ease: 'expo.out', stagger: 0.07, overwrite: true });
      queue = [];
      timer = null;
    };
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        queue.push(en.target);
      });
      if (queue.length && !timer) timer = setTimeout(flush, 30);
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.01 });
    items.forEach((el) => io.observe(el));
  }
  gsap.utils.toArray('.page-hero__banner img, .frame-img img').forEach((img) => {
    gsap.fromTo(img, { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: img, start: 'top bottom', end: 'bottom top', scrub: true } });
  });
  document.querySelectorAll('.section [data-count]').forEach((el) => {
    const end = Number(el.dataset.count);
    const plain = el.hasAttribute('data-plain');
    const obj = { v: plain ? end - 30 : 0 };
    const fmt = (v) => (plain ? String(Math.round(v)) : Math.round(v).toLocaleString('en-IN'));
    el.textContent = fmt(obj.v);
    gsap.to(obj, { v: end, duration: 2.2, ease: 'power3.out', onUpdate: () => (el.textContent = fmt(obj.v)), scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
  });
}

window.addEventListener('seed:layout', () => ScrollTrigger.refresh());
window.addEventListener('load', async () => {
  await journey?.ready;
  ScrollTrigger.refresh();
  if (location.hash) {
    const el = document.getElementById(location.hash.slice(1));
    if (el) setTimeout(() => (lenis ? lenis.scrollTo(el, { offset: -100, immediate: true }) : el.scrollIntoView()), 60);
  }
});
