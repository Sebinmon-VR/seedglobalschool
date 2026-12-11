import { esc, safeUrl } from './format.js';
import { appear } from './list.js';

/**
 * The Faculty page's team, in three tiers with a dividing line between them:
 *   1. Principal        2. Heads of School        3. Faculty (teachers, by section)
 * People come from the admin panel's Faculty & PTA. A person's tier is read from their
 * role (or from a group named "Principal" / "Heads of School"); everyone else is a
 * teacher, shown under their group (section). The Principal and Heads of School written
 * in the page stay until the panel lists its own.
 */
const ORDER = ['leadership', 'montessori', 'pre-primary', 'primary', 'upper primary', 'middle school', 'subject teachers', 'specialist teachers', 'administration & support', 'administration'];
const rank = (g) => {
  const i = ORDER.indexOf(g.toLowerCase());
  return i < 0 ? ORDER.length : i;
};
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const $ = (id) => document.getElementById(id);
const DEPUTY = /\b(vice|assistant|deputy)\b/i;

export function tierOf(p) {
  const role = String(p.role || '');
  const group = String(p.group || '').trim();
  if (/^principal$/i.test(group) || (/\bprincipal\b/i.test(role) && !DEPUTY.test(role))) return 'principal';
  if (/^(heads? of school|hos)$/i.test(group) || /head of school|\bhos\b|\bprincipal\b|head\s?(mistress|master)/i.test(role)) return 'heads';
  return 'faculty';
}

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const photoOf = (p) => {
  const photo = safeUrl(p.photo_url);
  return photo
    ? `<img src="${esc(photo)}" alt="${esc(p.name)}" loading="lazy" decoding="async" />`
    : `<span class="person__initials" aria-hidden="true">${esc(initials(p.name))}</span>`;
};
const roleLine = (p) => [p.role, p.subject && p.subject !== p.role ? p.subject : null].filter(Boolean).map(esc).join(' · ');

/** The Principal: their About text from the panel is shown as the quote beside the portrait. */
const leadPerson = (p) => `<article class="lead-person">
    <figure>${photoOf(p)}</figure>
    <div class="lead-person__text">
      <h4>${esc(p.name)}</h4>
      <p class="lead-person__role">${[p.role || 'Principal', p.qualification].filter(Boolean).map(esc).join(' · ')}</p>
      ${p.bio ? `<blockquote>${esc(p.bio)}</blockquote>` : ''}
      <a class="link-arrow" href="about.html#leadership">Read the Principal's message</a>
    </div>
  </article>`;

/** A Head of School also shows their "About" text from the panel: a few lines or a message. */
const person = (p, { message = false } = {}) => `<li class="person">
    <figure>${photoOf(p)}</figure>
    <div class="person__text">
      <h4>${esc(p.name)}</h4>
      ${roleLine(p) ? `<p>${roleLine(p)}</p>` : ''}
      ${p.qualification ? `<p class="person__qual">${esc(p.qualification)}</p>` : ''}
      ${message && p.bio ? `<p class="person__msg" data-more="on" data-more-lines="5">${esc(p.bio)}</p>` : ''}
    </div>
  </li>`;

function groupBy(people) {
  const map = new Map();
  for (const p of people) {
    const g = (p.group || 'Our teachers').trim();
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(p);
  }
  return [...map].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
}

/** Office and support groups are counted as people, not teachers. */
const STAFF = /admin|support|office|staff/i;
const countOf = (n, staff) => (staff ? `${n} ${n === 1 ? 'person' : 'people'}` : `${n} ${n === 1 ? 'teacher' : 'teachers'}`);
const groupBlock = ([name, list]) => `<section class="faculty-sub" id="group-${esc(slug(name))}">
    <header class="faculty-sub__head"><h4>${esc(name)}</h4><span>${countOf(list.length, STAFF.test(name))}</span></header>
    <ul class="people people--faculty">${list.map((p) => person(p)).join('')}</ul>
  </section>`;

export function renderTeam(people, { reduced, scrollToEl } = {}) {
  const tiers = { principal: [], heads: [], faculty: [] };
  for (const p of people) tiers[tierOf(p)].push(p);
  const fresh = [];

  if (tiers.principal.length && $('team-principal')) {
    $('team-principal').innerHTML = tiers.principal.map(leadPerson).join('');
    fresh.push(...$('team-principal').children);
  }
  if (tiers.heads.length && $('team-heads')) {
    $('team-heads').innerHTML = tiers.heads.map((p) => person(p, { message: true })).join('');
    fresh.push(...$('team-heads').children);
  }
  if (tiers.faculty.length && $('team-faculty')) {
    const groups = groupBy(tiers.faculty);
    $('team-faculty').innerHTML = groups.map(groupBlock).join('');
    fresh.push(...$('team-faculty').querySelectorAll('.person'));
    const n = tiers.faculty.length;
    if ($('team-count')) $('team-count').textContent = groups.some(([name]) => STAFF.test(name)) ? `${n} teachers and staff` : countOf(n, false);
    const nav = $('team-groups');
    if (nav && groups.length > 1) {
      nav.innerHTML = groups.map(([name]) => `<button type="button" data-group="${esc(slug(name))}">${esc(name)}</button>`).join('');
      nav.hidden = false;
      nav.addEventListener('click', (e) => {
        const el = e.target.closest('[data-group]') && $(`group-${e.target.closest('[data-group]').dataset.group}`);
        if (!el) return;
        if (scrollToEl) scrollToEl(el);
        else el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    document.querySelectorAll('[data-team-teachers]').forEach((el) => (el.hidden = false));
  }
  appear(fresh, reduced);
  window.dispatchEvent(new Event('seed:more')); // long messages get their "Read more" (src/ui/readmore.js)
}
