import gsap from 'gsap';

/** Header (scrolled state, active link), full-screen menu with hover imagery, footer year. */
export function initChrome({ lenis, reduced }) {
  const body = document.body;
  const header = document.getElementById('header');
  const menu = document.getElementById('menu');
  const btn = document.getElementById('menu-toggle');
  const menuImg = document.getElementById('menu-img');

  const here = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav a, .menu__list a').forEach((a) => {
    if (a.getAttribute('href').split('#')[0] === here) a.classList.add('is-active');
  });
  document.querySelectorAll('.js-year').forEach((el) => (el.textContent = new Date().getFullYear()));

  // header dropdowns (Academics, Student life): CSS opens them on hover and keyboard
  // focus; a button opener also toggles on click/tap, and Escape closes
  document.querySelectorAll('.nav__item').forEach((item) => {
    const opener = item.querySelector('.nav__trigger');
    const set = (open) => {
      item.classList.toggle('is-open', open);
      if (opener.tagName === 'BUTTON') opener.setAttribute('aria-expanded', String(open));
    };
    if (opener.tagName === 'BUTTON') opener.addEventListener('click', () => set(!item.classList.contains('is-open')));
    item.addEventListener('mouseleave', () => set(false));
    item.addEventListener('focusout', (e) => !item.contains(e.relatedTarget) && set(false));
    item.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      set(false);
      item.classList.add('is-shut'); // hide it even though focus stays inside
      opener.focus();
    });
    item.addEventListener('pointerenter', () => item.classList.remove('is-shut'));
    item.addEventListener('focusin', (e) => e.target !== opener && item.classList.remove('is-shut'));
  });

  const setMenu = (open) => {
    body.classList.toggle('menu-open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.querySelector('.menu-btn__label').textContent = open ? 'Close' : 'Menu';
    menu.setAttribute('aria-hidden', String(!open));
    if (open) {
      lenis?.stop();
      if (!reduced) {
        gsap.fromTo(menu.querySelectorAll('.menu__list a'), { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.9, ease: 'expo.out', stagger: 0.05, delay: 0.3 });
        gsap.fromTo(menuImg, { scale: 1.15 }, { scale: 1, duration: 1.6, ease: 'expo.out', delay: 0.2 });
      }
    } else {
      lenis?.start();
    }
  };
  btn.addEventListener('click', () => setMenu(!body.classList.contains('menu-open')));
  window.addEventListener('keydown', (e) => e.key === 'Escape' && body.classList.contains('menu-open') && setMenu(false));

  // the picture beside the menu changes with the hovered page
  menu.querySelectorAll('.menu__list a[data-img]').forEach((a) => {
    const pre = new Image();
    pre.src = a.dataset.img;
    a.addEventListener('pointerenter', () => {
      if (menuImg.getAttribute('src') === a.dataset.img) return;
      gsap.to(menuImg, {
        autoAlpha: 0.2, duration: 0.2,
        onComplete: () => {
          menuImg.src = a.dataset.img;
          gsap.to(menuImg, { autoAlpha: 1, duration: 0.5 });
        },
      });
    });
  });

  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 30);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  return { setMenu };
}
