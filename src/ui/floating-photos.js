/* The photo collages around the tree (.ph[data-depth]) drift at different speeds while
   each chapter holds (bigger depth = closer = faster), so they feel layered. Wide screens only. */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function initFloatingPhotos() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  gsap.matchMedia().add('(min-width: 901px)', () => {
    document.querySelectorAll('.ph[data-depth]').forEach((ph) => {
      const d = Number(ph.dataset.depth) || 1;
      gsap.fromTo(ph, { y: 70 * d }, {
        y: -70 * d,
        ease: 'none',
        scrollTrigger: { trigger: ph.closest('.chapter'), start: 'top bottom', end: 'bottom top', scrub: true },
      });
    });
  });
}
