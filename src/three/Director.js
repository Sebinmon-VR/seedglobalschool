import * as THREE from 'three';
import { clamp, lerp, easeInOut, smoothstep } from './utils.js';

/**
 * Each chapter of the page owns a "stage" in the life of the tree, and each
 * tree stage stands for a stage in a child's growth at SEED:
 *   hero (seed: a child arrives) → roots (belonging) → trunk (sapling: Pre-Primary)
 *   → branches (Primary) → leaves (Upper Primary) → canopy (character)
 *   → bloom (talents) → fruit (confidence) → harvest (new seeds: ready for the world)
 * The director interpolates between these keyframes as the visitor scrolls.
 *   shift > 0 => tree sits on the right of the screen (text on the left)
 *   age       => 0 little Pre-Primary children … 1 Upper Primary
 *   water     => how hard the watering can is pouring
 *   gather    => children step forward together under the grown tree and wave
 */
const DAY = {
  skyTop: '#cfe1d8', skyBottom: '#f6efe3', sunColor: '#fff0cf',
  hemiSky: '#e4f4ff', hemiGround: '#7a6646',
  sun: 2.6, hemi: 1.25, sunGlow: 0.75, stars: 0, fireflies: 0, pollen: 0.6, wind: 0.7, petals: 0, soil: 1,
  water: 0, gather: 0, fill: 0.65,
  // camera tweaks a chapter can set with data-camera="shift:0, zoom:1.1" (see World)
  zoom: 1, lift: 0, phoneLift: 0.16, phoneZoom: 1,
};

export const STAGES = {
  hero: {
    ...DAY, tx: 0, ty: 0.5, tz: 0, dist: 7.6, az: 14, el: 19, shift: 0.2,
    grow: 0, roots: 0, leaves: 1, bloom: 0, fruit: 0, age: 0,
    skyTop: '#dbe5d8', skyBottom: '#f6efe3', wind: 0.5,
  },
  roots: {
    ...DAY, tx: 0, ty: -1.2, tz: 0, dist: 10.2, az: -16, el: -4, shift: -0.26,
    grow: 0.075, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.04, water: 1, soil: 0.16,
    skyTop: '#06120f', skyBottom: '#12302a', sunColor: '#ffd9a0', hemiSky: '#a6dccd', hemiGround: '#3a2a1a',
    sun: 1.5, hemi: 0.8, sunGlow: 0.1, stars: 0.35, fireflies: 0.4, pollen: 0.9, wind: 0.4, fill: 0.45,
  },
  trunk: {
    ...DAY, tx: 0, ty: 2.2, tz: 0, dist: 11, az: 28, el: 10, shift: 0.25,
    grow: 0.43, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.18, water: 0.85, soil: 0.96,
    skyTop: '#cde0d6', skyBottom: '#f4eee3',
  },
  branches: {
    ...DAY, tx: 0, ty: 4.0, tz: 0, dist: 13.8, az: -32, el: 13, shift: -0.31,
    grow: 0.8, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.34,
    skyTop: '#bcd5da', skyBottom: '#f0f0e7',
  },
  leaves: {
    ...DAY, tx: 0, ty: 4.9, tz: 0, dist: 13.8, az: 42, el: 7, shift: 0.25,
    grow: 1, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.5,
    skyTop: '#c8dcbf', skyBottom: '#f4f0e2', wind: 0.9,
  },
  canopy: {
    ...DAY, tx: 0, ty: 5.0, tz: 0, dist: 15, az: -10, el: 12, shift: -0.26,
    grow: 1, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.63,
    skyTop: '#0e2622', skyBottom: '#35553f', sunColor: '#ffcf8f', hemiSky: '#a8cdb6', hemiGround: '#2a2416',
    sun: 1.8, hemi: 0.8, sunGlow: 0.5, pollen: 0.9, fireflies: 0.3, fill: 0.95,
  },
  bloom: {
    ...DAY, tx: 0, ty: 5.4, tz: 0, dist: 13, az: -46, el: 5, shift: 0.32,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 0, age: 0.76, petals: 1,
    skyTop: '#f1ccd3', skyBottom: '#fbf1ea', sunColor: '#ffe6e0', hemiSky: '#fff0f4', pollen: 0.8,
  },
  fruit: {
    ...DAY, tx: 0, ty: 4.6, tz: 0, dist: 14.6, az: 30, el: 6, shift: -0.33,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 1, age: 0.9, petals: 0.35,
    skyTop: '#eea063', skyBottom: '#fbe0bf', sunColor: '#ffb469', hemiSky: '#ffe2c4', hemiGround: '#6e5232',
    sun: 2.5, hemi: 1.05, sunGlow: 1.1, pollen: 0.9,
  },
  harvest: {
    ...DAY, tx: 0, ty: 3.3, tz: 0.8, dist: 15.5, az: 6, el: 7, shift: 0.25,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 1, age: 1, gather: 1, petals: 0.12,
    skyTop: '#0f1730', skyBottom: '#a65a4e', sunColor: '#ffb48a', hemiSky: '#8da7d6', hemiGround: '#2a1d18',
    sun: 2.0, hemi: 0.95, sunGlow: 1.0, stars: 0.8, fireflies: 0.9, pollen: 0.2, wind: 0.5, fill: 1.5,
  },
};

/* Opening scenes for the inner pages: each page has its own view of the tree */
Object.assign(STAGES, {
  // About: a cut-away of the whole tree, roots glowing through the soil
  aboutHero: {
    ...DAY, tx: 0, ty: 1.2, tz: 0, dist: 15.5, az: 22, el: 3, shift: 0.24,
    grow: 0.7, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.4, soil: 0.3,
    skyTop: '#d4e6dd', skyBottom: '#f6efe3', fill: 0.8,
  },
  // Academics: starts as a sprout, then grows through Pre-Primary (trunk),
  // Primary (branches) and Upper Primary (leaves) as the visitor scrolls
  academicsHero: { ...STAGES.hero, skyTop: '#bad7e0', skyBottom: '#f3f2e8' },
  // Admissions: golden fruit at golden hour
  admissionsHero: {
    ...DAY, tx: 0, ty: 4.8, tz: 0, dist: 14.5, az: -26, el: 8, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 1, age: 0.9, petals: 0.3,
    skyTop: '#eea063', skyBottom: '#fbe0bf', sunColor: '#ffb469', hemiSky: '#ffe2c4', hemiGround: '#6e5232',
    sun: 2.5, hemi: 1.05, sunGlow: 1.1, pollen: 0.9,
  },
  // Events: a tree in full pink blossom, petals drifting
  eventsHero: {
    ...DAY, tx: 0, ty: 5.6, tz: 0, dist: 14, az: 74, el: 6, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 0, age: 0.7, petals: 1,
    skyTop: '#f1ccd3', skyBottom: '#fbf1ea', sunColor: '#ffe6e0', hemiSky: '#fff0f4', pollen: 0.8,
  },
  // Gallery: the canopy at night, full of fireflies
  galleryHero: {
    ...DAY, tx: 0, ty: 5.0, tz: 0, dist: 16, az: -60, el: 13, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0.6, fruit: 0, age: 0.7,
    skyTop: '#06151d', skyBottom: '#123b38', sunColor: '#9fc3ff', hemiSky: '#7aa7c7', hemiGround: '#1a1a14',
    sun: 0.9, hemi: 0.55, sunGlow: 0.2, stars: 1, fireflies: 1, pollen: 0.1, fill: 0.9,
  },
  // Videos: the blossoming tree at twilight, like the lights going down before a show
  videosHero: {
    ...DAY, tx: 0, ty: 5.2, tz: 0, dist: 15, az: 28, el: 10, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0.9, fruit: 0, age: 0.75, petals: 0.5,
    skyTop: '#1b1638', skyBottom: '#5b3a5e', sunColor: '#ffb9a0', hemiSky: '#9f8fd0', hemiGround: '#1d1620',
    sun: 1.3, hemi: 0.7, sunGlow: 0.6, stars: 0.7, fireflies: 0.7, pollen: 0.2, fill: 1.1,
  },
  // Faculty: the full canopy in warm afternoon light, sheltering everything beneath it
  facultyHero: {
    ...DAY, tx: 0, ty: 4.8, tz: 0, dist: 15.5, az: 18, el: 12, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0.2, fruit: 0.4, age: 1,
    skyTop: '#bcd8e4', skyBottom: '#f8efdc', sunColor: '#ffe7c2', hemiSky: '#eef6ff', sun: 2.6, pollen: 0.5, wind: 0.7,
  },
  // PTA: the tree from low down at golden hour, roots and branches together
  ptaHero: {
    ...DAY, tx: 0, ty: 3.6, tz: 0, dist: 16.5, az: -120, el: 5, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0.5, fruit: 0.6, age: 0.95,
    skyTop: '#a9c7dd', skyBottom: '#f7e6cc', sunColor: '#ffd9a8', hemiSky: '#fff1df', sun: 2.4, pollen: 0.6, wind: 0.8,
  },
  // Facilities: the whole island in clear daylight, room to grow all around
  facilitiesHero: {
    ...DAY, tx: 0, ty: 3.4, tz: 0, dist: 19, az: 60, el: 18, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.85,
    skyTop: '#b2d6e8', skyBottom: '#f4f2e6', sunColor: '#fff4d8', hemiSky: '#eaf6ff', sun: 2.8, pollen: 0.7, wind: 1.0,
  },
  // Teacher training: a young, growing tree on a fresh morning
  trainingHero: {
    ...DAY, tx: 0, ty: 3.2, tz: 0, dist: 13.5, az: -24, el: 8, shift: 0.24,
    grow: 0.75, roots: 1, leaves: 0.8, bloom: 0, fruit: 0, age: 0.45,
    skyTop: '#c6e0dc', skyBottom: '#f6f2e4', sunColor: '#fff5dc', hemiSky: '#eef8f4', sun: 2.6, pollen: 0.8, wind: 0.9,
  },
  // CCA: the tree in blossom on a bright, playful morning, petals and pollen in the air
  ccaHero: {
    ...DAY, tx: 0, ty: 5.0, tz: 0, dist: 14.5, az: 96, el: 11, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0.8, fruit: 0.3, age: 0.8, petals: 0.7,
    skyTop: '#c9dcef', skyBottom: '#fbf2e2', sunColor: '#fff1d2', hemiSky: '#f1f6ff', sun: 2.7, pollen: 0.9, wind: 1.0,
  },
  // Careers: the tree in fruit on a warm, clear morning: a place to grow
  careersHero: {
    ...DAY, tx: 0, ty: 4.4, tz: 0, dist: 15.5, az: -36, el: 9, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0.3, fruit: 1, age: 0.9,
    skyTop: '#bfdbe6', skyBottom: '#f8f1df', sunColor: '#fff0cc', hemiSky: '#eaf6ff', sun: 2.6, pollen: 0.6, wind: 0.8,
  },
  // Contact: the whole tree at dusk, ready to welcome visitors
  contactHero: {
    ...DAY, tx: 0, ty: 3.8, tz: 0, dist: 17.5, az: -14, el: 8, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 1, age: 1, petals: 0.12,
    skyTop: '#0f1730', skyBottom: '#a65a4e', sunColor: '#ffb48a', hemiSky: '#8da7d6', hemiGround: '#2a1d18',
    sun: 2.0, hemi: 0.95, sunGlow: 1.0, stars: 0.8, fireflies: 0.9, pollen: 0.2, fill: 1.4,
  },
  // News: the grown tree on a bright, breezy morning, the day's news in the air
  newsHero: {
    ...DAY, tx: 0, ty: 4.6, tz: 0, dist: 15, az: 52, el: 15, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.6,
    skyTop: '#c4dfec', skyBottom: '#f7f3e6', sunColor: '#fff4d6', hemiSky: '#eaf6ff', pollen: 1, wind: 1.1,
  },
  // Subjects: the tree in full leaf on a clear morning, a leaf for every lesson
  subjectsHero: {
    ...DAY, tx: 0, ty: 4.4, tz: 0, dist: 14.5, az: -78, el: 10, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.5,
    skyTop: '#bfdcd2', skyBottom: '#f5f1e4', wind: 0.9, pollen: 0.8,
  },
  // Sports: the whole tree from low down, like from the field, on a bright and breezy day
  sportsHero: {
    ...DAY, tx: 0, ty: 4.2, tz: 0, dist: 16, az: 112, el: 4, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 0, fruit: 0, age: 0.8,
    skyTop: '#a9d4ec', skyBottom: '#f7f2dc', sunColor: '#fff3cf', hemiSky: '#e6f5ff', sun: 2.9, wind: 1.4, pollen: 0.7,
  },
  // Arts: the tree in blossom under a soft lilac sky, petals drifting like confetti
  artsHero: {
    ...DAY, tx: 0, ty: 5.4, tz: 0, dist: 14, az: 148, el: 9, shift: 0.24,
    grow: 1, roots: 1, leaves: 1, bloom: 1, fruit: 0, age: 0.75, petals: 1,
    skyTop: '#dccbe8', skyBottom: '#fbefe8', sunColor: '#ffe9e0', hemiSky: '#f6efff', pollen: 0.8,
  },
});

const COLOR_KEYS = ['skyTop', 'skyBottom', 'sunColor', 'hemiSky', 'hemiGround'];

function materialise(stage) {
  const s = { ...stage };
  for (const k of COLOR_KEYS) s[k] = new THREE.Color(stage[k]);
  return s;
}

/** data-camera="shift:0, zoom:1.1, lift:0.02, phoneLift:0" → { shift: 0, zoom: 1.1, … } */
function cameraOverrides(el) {
  const out = {};
  for (const part of (el.dataset.camera || '').split(',')) {
    const [key, value] = part.split(':').map((x) => x.trim());
    if (key && value !== '' && Number.isFinite(Number(value))) out[key] = Number(value);
  }
  return out;
}

export class Director {
  constructor(sections) {
    this.sections = sections;
    this.states = sections.map((el) => materialise({ ...(STAGES[el.dataset.stage] || STAGES.hero), ...cameraOverrides(el) }));
    this.numKeys = Object.keys(this.states[0]).filter((k) => !COLOR_KEYS.includes(k));
    this.current = materialise(STAGES[sections[0].dataset.stage]);
    this.target = materialise(STAGES[sections[0].dataset.stage]);
    this.index = 0;
    this.progress = 0;
    this.measure();
  }

  /**
   * Pinned chapters (desktop, and the home page on phones): each chapter is a
   * sticky "frame". The stage is reached shortly after the frame pins (arrive),
   * held while the visitor reads, then the tree grows on toward the next stage
   * (leave → next arrive).
   * Unpinned chapters (inner pages on phones): one keyframe per chapter,
   * reached while its open window is on screen.
   */
  measure() {
    const vh = window.innerHeight;
    const max = Math.max(1, document.documentElement.scrollHeight - vh);
    this.max = max;
    const keys = [];
    this.anchors = [];
    this.sections.forEach((el, i) => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      if (i === 0) {
        keys.push({ y: 0, i });
        this.anchors.push(0);
        return;
      }
      const frame = el.querySelector('.frame');
      const pinned = frame && getComputedStyle(frame).position === 'sticky';
      if (!pinned) {
        const y = top + vh * 0.1;
        keys.push({ y, i });
        this.anchors.push(y);
        return;
      }
      const pin = Math.max(0, el.offsetHeight - vh);
      const arrive = top + pin * Number(el.dataset.arrive ?? 0.12);
      const leave = top + pin * Number(el.dataset.leave ?? 0.68);
      keys.push({ y: arrive, i }, { y: leave, i });
      this.anchors.push(arrive);
    });
    // keep strictly increasing and inside the scroll range
    let prev = -1;
    for (const k of keys) {
      k.y = clamp(k.y, prev + 1, max);
      prev = k.y;
    }
    this.keys = keys;
  }

  /** Recompute target from scroll position then ease the current state toward it. */
  update(scrollY, dt, snap = false) {
    const K = this.keys;
    let j = 0;
    while (j < K.length - 2 && scrollY >= K[j + 1].y) j++;
    const a = K[j];
    const b = K[j + 1] ?? a;
    const t = b.y > a.y ? clamp((scrollY - a.y) / (b.y - a.y)) : 0;
    const e = easeInOut(t);
    const from = this.states[a.i];
    const to = this.states[b.i];
    for (const k of this.numKeys) this.target[k] = lerp(from[k], to[k], e);
    for (const k of COLOR_KEYS) this.target[k].copy(from[k]).lerp(to[k], e);

    const f = snap ? 1 : 1 - Math.exp(-dt * 5);
    for (const k of this.numKeys) this.current[k] += (this.target[k] - this.current[k]) * f;
    for (const k of COLOR_KEYS) this.current[k].lerp(this.target[k], f);

    this.index = a.i === b.i ? a.i : t > 0.5 ? b.i : a.i;
    this.progress = clamp(scrollY / this.max);
    return this.current;
  }

  /** How open the seed is (0 intact → 1 sprouted). */
  get seedOpen() {
    return smoothstep(0.0, 0.05, this.current.grow);
  }
}
