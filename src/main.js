import './styles/main.css';
import './styles/redesign.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { initChrome } from './ui/chrome.js';
import { initJourney } from './journey.js';
import { initCmsSite } from './cms/site.js';
import { startSiteContent } from './cms/content.js';
import { editMode } from './cms/api.js';
import { initFloatingPhotos } from './ui/floating-photos.js';
import { initReadMore } from './ui/readmore.js';

/* Home: the seed-to-tree journey (loader → seed drop → growth on scroll) */
gsap.registerPlugin(ScrollTrigger);
startSiteContent(); // words and links changed in the admin panel, before anything is animated
// inside the panel's on-page editor the page stays still: no intro, no smooth scroll
const reduced = editMode || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (editMode) import('./cms/editmode.js').then((m) => m.startEditMode());
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

const lenis = reduced ? null : new Lenis({ lerp: 0.08, wheelMultiplier: 0.85, touchMultiplier: 1.15 });
lenis?.on('scroll', ScrollTrigger.update);
gsap.ticker.lagSmoothing(0);
gsap.ticker.add((t) => lenis?.raf(t * 1000));

initChrome({ lenis, reduced });
initJourney({ lenis, reduced, intro: 'seed' });
initFloatingPhotos();
initReadMore(); // long texts that start short, with "Read more"
initCmsSite(); // replaced pictures, notice ticker and "Live now" badge from the admin panel
window.addEventListener('load', () => ScrollTrigger.refresh());
window.addEventListener('seed:layout', () => ScrollTrigger.refresh());
