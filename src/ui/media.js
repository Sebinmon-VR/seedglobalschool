import gsap from 'gsap';
import { MONTH_NAMES, TAGS } from '../data/events.js';
import { onCalendar, albumLink } from '../cms/calendar.js';
import { playerUrl } from '../cms/format.js';

const MONTH_INDEX = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** "See photos" for a day with an album in the admin panel's Photo gallery */
const photosLink = (e) =>
  e.album && e.photos ? `<a class="cal__photos" href="${esc(albumLink(e.album))}" data-album-photos="${esc(e.album)}">See ${e.photos} photo${e.photos === 1 ? '' : 's'}</a>` : '';

/** Events calendar, gallery filters, cinema video player and signature tiles. */
export function initMedia({ reduced, openVideo, scrollToEl }) {
  /* ---------- events calendar (the admin panel's, or the built-in one) ---------- */
  const monthsEl = document.getElementById('cal-months');
  const listEl = document.getElementById('cal-list');
  if (monthsEl && listEl) {
    const titleEl = document.getElementById('cal-title');
    const noteEl = document.getElementById('cal-note');
    const nowKey = Object.keys(MONTH_INDEX).find((k) => MONTH_INDEX[k] === new Date().getMonth());
    let cal = null;
    let shown = null;
    const show = (m) => {
      shown = m;
      const list = cal.events[m] || [];
      monthsEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.month === m)));
      titleEl.textContent = MONTH_NAMES[m];
      noteEl.textContent = m === nowKey ? 'This month at SEED' : `${list.length} highlights`;
      listEl.innerHTML = list
        .map((e) => `<li><span class="cal__date"><b>${esc(e.day)}</b><small>${esc(m)}</small></span><div><h4>${esc(e.title)}</h4><p>${esc(e.note)}</p>${photosLink(e)}</div><span class="tag">${TAGS[e.tag] || ''}</span></li>`)
        .join('');
      if (!reduced) gsap.fromTo(listEl.children, { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'expo.out', stagger: 0.05 });
    };
    onCalendar((c) => {
      cal = c;
      monthsEl.replaceChildren(
        ...c.months.map((m) => {
          const b = document.createElement('button');
          b.setAttribute('role', 'tab');
          b.dataset.month = m;
          b.innerHTML = `${MONTH_NAMES[m]}<small>${c.events[m]?.length ?? 0}</small>`;
          if (m === nowKey) b.classList.add('is-now');
          b.addEventListener('click', () => show(m));
          return b;
        }),
      );
      show(c.months.includes(shown) ? shown : c.months.includes(nowKey) ? nowKey : c.months[0]);
    });
  }

  /* ---------- a year of one kind of event (Sports, Arts, Subjects pages) ----------
     <ul class="cal__list" data-events-tag="sports" data-events-match="Sports">: events with
     that tag, or whose title matches; the next one to come is marked */
  const yearLists = [...document.querySelectorAll('[data-events-tag], [data-events-match]')];
  if (yearLists.length) {
    onCalendar((cal) => {
      const now = new Date();
      const order = (m) => (MONTH_INDEX[m] - 5 + 12) % 12; // the school year starts in June
      const today = order(Object.keys(MONTH_INDEX)[now.getMonth()]) * 100 + now.getDate();
      yearLists.forEach((list) => {
        const tag = list.dataset.eventsTag;
        const match = list.dataset.eventsMatch ? new RegExp(list.dataset.eventsMatch, 'i') : null;
        const picked = cal.months.flatMap((m) => (cal.events[m] || []).filter((e) => e.tag === tag || match?.test(e.title)).map((e) => ({ ...e, m })));
        const next = picked.find((e) => order(e.m) * 100 + Number(e.day) >= today) || picked[0];
        list.innerHTML = picked
          .map((e) => `<li${e === next ? ' class="is-next"' : ''}><span class="cal__date"><b>${esc(e.day)}</b><small>${esc(e.m)}</small></span><div><h4>${esc(e.title)}</h4><p>${esc(e.note)}</p>${photosLink(e)}</div>${e === next ? '<span class="tag">Next</span>' : ''}</li>`)
          .join('');
      });
      window.dispatchEvent(new Event('seed:layout'));
    });
  }

  /* ---------- gallery filters ---------- */
  const filterBtns = [...document.querySelectorAll('[data-filter]')];
  const tiles = [...document.querySelectorAll('#photo-grid .tile')];
  filterBtns.forEach((btn) =>
    btn.addEventListener('click', () => {
      const f = btn.dataset.filter;
      filterBtns.forEach((b) => b.classList.toggle('is-on', b === btn));
      tiles.forEach((t) => t.classList.toggle('is-hidden', f !== 'all' && t.dataset.cat !== f));
      const shown = tiles.filter((t) => !t.classList.contains('is-hidden'));
      if (!reduced) gsap.fromTo(shown, { y: 16, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.6, ease: 'expo.out', stagger: 0.04 });
      window.dispatchEvent(new Event('seed:layout'));
    }),
  );

  /* ---------- cinema: episode list drives the big screen ----------
     Each episode is a YouTube video (data-id), an embeddable player (data-embed: Vimeo,
     Facebook…) or a video file (data-file). The Videos page adds the admin panel's
     featured videos to the list (src/cms/videos.js) and sends "seed:episodes". */
  const screen = document.getElementById('screen');
  const episodes = document.getElementById('episodes');
  if (screen && episodes) {
    const poster = document.getElementById('screen-poster');
    const thumb = document.getElementById('screen-thumb');
    const title = document.getElementById('screen-title');
    let current = null;
    const label = (btn) => [btn.querySelector('strong')?.textContent, btn.querySelector('em')?.textContent].filter(Boolean).join(' · ');
    const stop = () => {
      screen.querySelector('iframe, video')?.remove();
      poster.hidden = false;
    };
    const show = (btn) => {
      if (!btn) return;
      current = btn;
      episodes.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b === btn));
      title.textContent = label(btn);
      thumb.src = btn.dataset.thumb || 'assets/img/logo-footer.png';
      thumb.classList.toggle('is-zoom', btn.hasAttribute('data-zoom'));
    };
    const play = () => {
      if (!current) return;
      stop();
      let el;
      if (current.dataset.file) {
        el = document.createElement('video');
        el.src = current.dataset.file;
        el.controls = true;
        el.autoplay = true;
        el.playsInline = true;
        el.setAttribute('aria-label', title.textContent);
      } else {
        const src = current.dataset.embed
          ? playerUrl(current.dataset.embed, { autoplay: true })
          : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(current.dataset.id)}?autoplay=1&rel=0`;
        if (!src) return;
        el = document.createElement('iframe');
        el.src = src;
        el.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        el.allowFullscreen = true;
        el.title = title.textContent;
      }
      screen.appendChild(el);
      poster.hidden = true;
    };
    poster.addEventListener('click', play);
    episodes.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      show(btn);
      play();
    });
    // the first episode on the poster; refreshed when its words or video change in the admin panel
    show(episodes.querySelector('button.is-on') || episodes.querySelector('button'));
    window.addEventListener('seed:text', () => poster.hidden === false && show(current));
    window.addEventListener('seed:episodes', () => {
      stop();
      show(episodes.querySelector('button'));
    });
  }

  /* ---------- signature tiles ---------- */
  document.querySelectorAll('.mtile').forEach((card) => {
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const go = () => {
      if (card.dataset.video) openVideo(card.dataset.video, card.dataset.title);
      else if (card.dataset.href) location.href = card.dataset.href;
      else if (card.dataset.open) scrollToEl(document.getElementById(card.dataset.open));
    };
    card.addEventListener('click', go);
    card.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go()));
  });
}
