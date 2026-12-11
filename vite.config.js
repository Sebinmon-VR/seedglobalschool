import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import fs from 'node:fs';
import { annotate } from './tools/site-content.js';
import { CALENDAR_YEAR, EVENTS, MONTHS, TAGS } from './src/data/events.js';

const root = import.meta.dirname;
const pages = ['index', 'about', 'academics', 'subjects', 'sports', 'arts', 'admissions', 'events', 'news', 'post', 'gallery', 'videos', 'careers', 'cca', 'faculty', 'pta', 'facilities', 'contact', 'disclosure', 'page'];
// page.html shows the pages made in the admin panel; it has no words or pictures of its own to edit
const editablePages = pages.filter((p) => p !== 'page');

const pageOf = (file) => file.split(/[\\/]/).pop().replace(/\.html$/, '');
const readPartial = (file) => fs.readFileSync(resolve(root, 'partials', file), 'utf-8');

/**
 * Tiny build-time include: <!-- @include header.html --> pulls in partials/header.html.
 * Every piece of text also gets its data-t key here (tools/site-content.js), so it can be
 * changed in the admin panel's "Website text". Partials are keyed once, as page "all".
 */
function htmlIncludes() {
  return {
    name: 'seed-html-includes',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const page = annotate(html, { source: pageOf(ctx.filename) }).html;
        return page.replace(/<!--\s*@include\s+([\w./-]+)\s*-->/g, (_, file) =>
          annotate(readPartial(file), { source: 'all', fragment: true }).html,
        );
      },
    },
    handleHotUpdate({ file, server }) {
      if (file.replace(/\\/g, '/').includes('/partials/')) server.ws.send({ type: 'full-reload' });
    },
  };
}

/**
 * site-images.json: every picture the pages use (public/assets/img/...), with where it
 * appears. The SEED Web Admin panel reads this list for its "Website images" section,
 * where staff can replace any picture; src/cms/site.js then shows the replacement.
 */
const PAGE_NAMES = {
  index: 'Home', about: 'About', academics: 'Academics', subjects: 'Subjects', sports: 'Sports', arts: 'Arts',
  admissions: 'Admissions', events: 'Events', news: 'News',
  post: 'Articles', gallery: 'Gallery', videos: 'Videos', careers: 'Careers', cca: 'CCA', faculty: 'Faculty', pta: 'PTA', facilities: 'Facilities', contact: 'Contact', disclosure: 'Disclosure', header: 'Menu', footer: 'Footer',
};
const ENTITIES = { amp: '&', quot: '"', '#39': "'", rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', nbsp: ' ' };
const decode = (s) => s.replace(/&(\w+|#\d+);/g, (m, e) => ENTITIES[e] ?? m);
const humanize = (key) => key.split('/').pop().replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** The admin panel edits page by page: header and footer are on every page ("all"). */
const pageIdOf = (name) => (name === 'header' || name === 'footer' ? 'all' : name);
const DOC_LINK = /<a\b[^>]*\bhref="(docs\/([^"]+)\.(?:pdf|jpe?g|png|webp|docx?|xlsx?|pptx?))"[^>]*>([\s\S]*?)<\/a>/gi;
const textOf = (html) => decode(html.replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

function collectSiteImages() {
  const sources = [...editablePages.map((p) => [p, `${p}.html`]), ['header', 'partials/header.html'], ['footer', 'partials/footer.html']];
  const found = new Map();
  for (const [name, file] of sources) {
    const html = fs.readFileSync(resolve(root, file), 'utf-8');
    // documents (fee structure, calendar, CBSE certificates…) can be replaced too
    for (const [, src, docName, inner] of html.matchAll(DOC_LINK)) {
      const key = `docs/${docName}`;
      const entry = found.get(key) || { key, src, label: '', pages: [], page_ids: [], kind: 'document' };
      // name it after its most descriptive link ("Academic calendar 2025–26", not "Download the calendar")
      const label = textOf(inner);
      const rank = (l) => (l ? (/^(download|see|open|view)\b/i.test(l) ? 1 : 2) * 1000 + l.length : 0);
      if (rank(label) > rank(entry.label)) entry.label = label;
      if (!entry.pages.includes(PAGE_NAMES[name])) entry.pages.push(PAGE_NAMES[name]);
      if (!entry.page_ids.includes(pageIdOf(name))) entry.page_ids.push(pageIdOf(name));
      found.set(key, entry);
    }
    for (const [tag] of html.matchAll(/<[a-z][^>]*>/gi)) {
      const alt = decode(tag.match(/\balt="([^"]*)"/)?.[1] || tag.match(/\bdata-title="([^"]*)"/)?.[1] || '');
      for (const [, src, key] of tag.matchAll(/\b(?:src|data-full|data-img|data-thumb)="(assets\/img\/([^"]+)\.(?:webp|jpe?g|png|gif|avif))"/gi)) {
        const entry = found.get(key) || { key, src, label: '', pages: [], page_ids: [] };
        if (!entry.label && alt) entry.label = alt;
        if (!entry.pages.includes(PAGE_NAMES[name])) entry.pages.push(PAGE_NAMES[name]);
      if (!entry.page_ids.includes(pageIdOf(name))) entry.page_ids.push(pageIdOf(name));
        found.set(key, entry);
      }
    }
  }
  const order = Object.values(PAGE_NAMES);
  return [...found.values()]
    .map((e) => ({ ...e, label: e.label || humanize(e.key), group: e.pages.find((p) => p !== 'Menu' && p !== 'Footer') || e.pages[0] }))
    .sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.label.localeCompare(b.label));
}

function siteImagesManifest() {
  const json = () => JSON.stringify({ generated: new Date().toISOString(), images: collectSiteImages() }, null, 2);
  return {
    name: 'seed-site-images',
    configureServer(server) {
      server.middlewares.use('/site-images.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(json());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'site-images.json', source: json() });
    },
  };
}

/**
 * site-content.json: every editable piece of text, link and video on the site, plus the
 * built-in academic calendar. The SEED Web Admin panel reads it for "Website text" and
 * "Academic calendar"; src/cms/content.js shows what staff change there.
 */
const PAGE_LABELS = {
  all: 'Every page: header, menu & footer', index: 'Home', about: 'About', academics: 'Academics', subjects: 'Subjects',
  sports: 'Sports', arts: 'Arts', admissions: 'Admissions', events: 'Events', news: 'News & notices', post: 'News article page',
  gallery: 'Photo gallery', videos: 'Videos', careers: 'Careers', cca: 'Activities (CCA)', faculty: 'Faculty', pta: 'PTA', facilities: 'Facilities', contact: 'Contact', disclosure: 'Public disclosure',
};

function collectSiteContent() {
  const items = [];
  for (const file of ['header.html', 'footer.html']) items.push(...annotate(readPartial(file), { source: 'all', fragment: true }).items);
  for (const p of editablePages) items.push(...annotate(fs.readFileSync(resolve(root, `${p}.html`), 'utf-8'), { source: p }).items);
  const calendar = {
    year: CALENDAR_YEAR,
    tags: Object.entries(TAGS).map(([value, label]) => ({ value, label })),
    events: MONTHS.flatMap((month) => (EVENTS[month] || []).map((e) => ({ month, day: e.day, title: e.title, note: e.note, tag: e.tag }))),
  };
  return {
    version: 1,
    generated: new Date().toISOString(),
    pages: [{ id: 'all', label: PAGE_LABELS.all, url: 'index.html' }, ...editablePages.map((p) => ({ id: p, label: PAGE_LABELS[p] || p, url: `${p}.html` }))],
    items,
    calendar,
  };
}

/** Serve a generated JSON file in dev (any origin may read it) and write it into dist/. */
function jsonFile(fileName, make) {
  return {
    name: `seed-${fileName}`,
    configureServer(server) {
      server.middlewares.use(`/${fileName}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.end(JSON.stringify(make(), null, 2));
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName, source: JSON.stringify(make(), null, 2) });
    },
  };
}

/**
 * site-youtube.json: the videos of the school's YouTube channel, newest first, for the video
 * rows on the Videos and Gallery pages (src/ui/video-row.js). YouTube's public feed gives the
 * 15 newest; src/data/youtube.json holds the list as it was last saved, so older videos stay.
 * The site is rebuilt every day (.github/workflows/deploy.yml), which is how a new video
 * appears by itself. If YouTube does not answer, the saved list is used as it is.
 */
const YT_SAVED = resolve(root, 'src/data/youtube.json');
const unxml = (s) => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" })[e]);
async function collectYoutube() {
  const saved = JSON.parse(fs.readFileSync(YT_SAVED, 'utf-8'));
  let fresh = [];
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${saved.channel}`, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const xml = await res.text();
      fresh = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
        .map(([, e]) => ({ id: e.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1], title: unxml(e.match(/<title>([^<]*)<\/title>/)?.[1] || '').replace(/\s+/g, ' ').trim(), published: e.match(/<published>(\d{4}-\d\d-\d\d)/)?.[1] }))
        .filter((v) => v.id && v.title);
    }
  } catch {
    /* no connection while building: the saved list is shown */
  }
  const ids = new Set(fresh.map((v) => v.id));
  return { channel: saved.channel, generated: new Date().toISOString(), fresh: fresh.length, videos: [...fresh, ...saved.videos.filter((v) => !ids.has(v.id))] };
}
function youtubeList() {
  let list;
  const json = async () => JSON.stringify(await (list ||= collectYoutube()));
  return {
    name: 'seed-site-youtube.json',
    configureServer(server) {
      server.middlewares.use('/site-youtube.json', async (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(await json());
      });
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'site-youtube.json', source: await json() });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [htmlIncludes(), siteImagesManifest(), jsonFile('site-content.json', collectSiteContent), youtubeList()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: Object.fromEntries(pages.map((p) => [p, resolve(root, `${p}.html`)])),
    },
  },
});
