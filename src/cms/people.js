import { cms, cmsEnabled } from './api.js';
import { esc, fmtDate, paragraphs, safeUrl } from './format.js';
import { appear, relayout } from './list.js';

/**
 * Faculty and PTA pages, from the admin panel:
 *  - Faculty & PTA: teachers grouped by section (Faculty page); the groups whose name
 *    starts with "PTA" are the PTA committee (PTA page)
 *  - Student strength: children and teachers in each section (Faculty page)
 *  - Notices with the category "PTA" (PTA page)
 * Everything stays hidden (or shows the built-in content) until the panel has it.
 */
const ORDER = ['leadership', 'montessori', 'pre-primary', 'primary', 'upper primary', 'middle school', 'subject teachers', 'specialist teachers', 'administration & support', 'administration'];
const rank = (g) => {
  const i = ORDER.indexOf(g.toLowerCase());
  return i < 0 ? ORDER.length : i;
};
const isPta = (g) => /^pta\b/i.test(g);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const $ = (id) => document.getElementById(id);

export async function initPeople({ reduced, scrollToEl }) {
  if (!cmsEnabled) return;
  const tasks = [];
  if ($('faculty-list')) tasks.push(faculty({ reduced, scrollToEl }), strength({ reduced }));
  if ($('committee-list')) tasks.push(committee({ reduced }));
  if ($('pta-notice-list')) tasks.push(ptaNotices({ reduced }));
  await Promise.all(tasks.map((t) => t.catch((err) => console.info('[SEED] Could not load from the control panel:', err.message))));
  relayout();
}

/* ---------------------------------------------------------------- faculty */

async function faculty({ reduced, scrollToEl }) {
  const { items } = await cms.people();
  const people = items.filter((p) => !isPta(p.group || ''));
  if (!people.length) return;
  const groups = groupBy(people);
  $('faculty-list').innerHTML = groups.map(([name, list]) => groupBlock(name, list)).join('');
  $('faculty-static').hidden = true;
  appear([...$('faculty-list').querySelectorAll('.person')], reduced);

  const nav = $('faculty-groups');
  if (nav && groups.length > 1) {
    nav.innerHTML = groups.map(([name]) => `<button type="button" data-group="${esc(slug(name))}">${esc(name)}</button>`).join('');
    nav.hidden = false;
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-group]');
      if (btn) scrollToEl($(`group-${btn.dataset.group}`));
    });
  }
}

function groupBy(people) {
  const map = new Map();
  for (const p of people) {
    const g = (p.group || 'Our team').trim();
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(p);
  }
  return [...map].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
}

const groupBlock = (name, list) => `<section class="faculty-group" id="group-${esc(slug(name))}">
    <header class="faculty-group__head"><h3>${esc(name)}</h3><span>${list.length} ${list.length === 1 ? 'person' : 'people'}</span></header>
    <ul class="team team--people">${list.map(person).join('')}</ul>
  </section>`;

function person(p) {
  const photo = safeUrl(p.photo_url);
  const initials = String(p.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const lines = [p.role, p.subject && p.subject !== p.role ? p.subject : null].filter(Boolean).map(esc).join(' · ');
  return `<li class="person">
      <figure>${photo ? `<img src="${esc(photo)}" alt="${esc(p.name)}" loading="lazy" decoding="async" />` : `<span class="person__initials" aria-hidden="true">${esc(initials)}</span>`}</figure>
      <h4>${esc(p.name)}</h4>
      ${lines ? `<p>${lines}</p>` : ''}
      ${p.qualification ? `<p class="person__qual">${esc(p.qualification)}</p>` : ''}
      ${p.bio ? `<p class="person__bio">${esc(p.bio)}</p>` : ''}
    </li>`;
}

/* ---------------------------------------------------------------- student strength */

async function strength({ reduced }) {
  const section = $('strength');
  const home = await cms.home();
  const s = home.strength;
  const rows = (s?.sections || []).filter((r) => r && r.name && Number.isFinite(Number(r.children)));
  if (!section || !rows.length) return;
  const n = (v) => Number(v).toLocaleString('en-IN');
  const total = Number(s.total) || rows.reduce((a, r) => a + Number(r.children), 0);
  $('strength-list').innerHTML =
    rows
      .map(
        (r) => `<div class="strength__item">
        <dt>${n(r.children)}</dt>
        <dd><strong>${esc(r.name)}</strong>${r.note ? `<span>${esc(r.note)}</span>` : ''}<span>${n(r.children)} ${Number(r.children) === 1 ? 'child' : 'children'}${r.teachers ? ` · ${n(r.teachers)} ${r.teachers === 1 ? 'teacher' : 'teachers'}` : ''}</span></dd>
      </div>`,
      )
      .join('') +
    `<div class="strength__item strength__item--total"><dt>${n(total)}</dt><dd><strong>Children in all</strong><span>Across every section</span></dd></div>`;
  if (s.year) $('strength-note').textContent = `Children and teachers in each section in ${s.year}.`;
  section.hidden = false;
  appear([...$('strength-list').children], reduced);
}

/* ---------------------------------------------------------------- PTA */

async function committee({ reduced }) {
  const { items } = await cms.people({ prefix: 'PTA' });
  if (!items.length) return;
  const groups = groupBy(items);
  $('committee-list').innerHTML = groups.length === 1
    ? `<ul class="team team--people">${groups[0][1].map(person).join('')}</ul>`
    : groups.map(([name, list]) => groupBlock(name, list)).join('');
  $('committee').hidden = false;
  appear([...$('committee-list').querySelectorAll('.person')], reduced);
}

async function ptaNotices({ reduced }) {
  const { items } = await cms.notices({ category: 'PTA', limit: 6 });
  if (!items.length) return;
  $('pta-notice-list').innerHTML = items
    .map((n) => {
      const file = safeUrl(n.attachment_url);
      return `<li class="pta-notice${n.priority === 'urgent' ? ' is-urgent' : ''}">
        <p class="pta-notice__date">${esc(fmtDate(n.published_at))}</p>
        <h3>${esc(n.title)}</h3>
        ${n.body ? `<div class="pta-notice__body">${paragraphs(n.body)}</div>` : ''}
        ${file ? `<a class="link-arrow" href="${esc(file)}" target="_blank" rel="noopener">${esc(n.attachment_name || 'Download the attachment')}</a>` : ''}
      </li>`;
    })
    .join('');
  $('pta-notices').hidden = false;
  appear([...$('pta-notice-list').children], reduced);
}
