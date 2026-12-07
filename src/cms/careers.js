import gsap from 'gsap';
import { cms, cmsEnabled } from './api.js';
import { esc, fmtDate } from './format.js';
import { appear, relayout } from './list.js';

/**
 * Careers page (careers.html), from the admin panel's Careers:
 *  - open positions (published, not past their closing date), each with its details
 *    and an Apply button that picks it in the form; careers.html#job-<slug> opens one
 *  - the application form posts the details and the CV to the panel's Applications
 *    inbox (the CV is stored privately there). Without the panel, or if it can't be
 *    reached, the visitor is offered an email to HR instead.
 */
const HR_EMAIL = 'hr@seedglobalschool.com';
const MAX_CV_MB = 5;
const CV_TYPES = /\.(pdf|docx?)$/i;
const TYPE_LABEL = { 'full-time': 'Full-time', 'part-time': 'Part-time', contract: 'Contract', visiting: 'Visiting', internship: 'Internship' };
const $ = (id) => document.getElementById(id);

export async function initCareers({ reduced, scrollToEl }) {
  const form = $('apply-form');
  if (form) initForm(form);
  const list = $('job-list');
  if (!list) return;
  const empty = $('jobs-empty');
  if (!cmsEnabled) {
    empty.hidden = false;
    return;
  }
  let jobs = [];
  try {
    jobs = (await cms.jobs()).items || [];
  } catch (err) {
    console.info('[SEED] Could not load job openings from the control panel:', err.message);
  }
  empty.hidden = jobs.length > 0;
  if (!jobs.length) return relayout();

  list.innerHTML = jobs.map(jobCard).join('');
  appear([...list.children], reduced);
  const select = $('apply-job');
  select?.insertAdjacentHTML('beforeend', jobs.map((j) => `<option value="${Number(j.id)}">${esc(j.title)}</option>`).join(''));

  list.addEventListener('click', (e) => {
    const more = e.target.closest('.job__more');
    if (more) return toggle(more.closest('.job'), reduced);
    const apply = e.target.closest('[data-apply]');
    if (apply && select) {
      e.preventDefault();
      select.value = apply.dataset.apply;
      scrollToEl($('apply'));
      setTimeout(() => form?.elements.name.focus({ preventScroll: true }), 900);
    }
  });
  relayout();

  // careers.html#job-<slug>: open that opening
  const target = location.hash.startsWith('#job-') && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target) {
    toggle(target, true);
    requestAnimationFrame(() => scrollToEl(target));
  }
}

function jobCard(j) {
  const meta = [j.department, j.subject].filter(Boolean).map(esc).join(' · ');
  const facts = [
    j.closing_date && `Apply by ${esc(fmtDate(`${j.closing_date}T12:00:00+05:30`))}`,
    j.vacancies > 1 && `${Number(j.vacancies)} positions`,
    j.location && esc(j.location),
    j.salary && esc(j.salary),
  ].filter(Boolean);
  const hasDetails = j.description || j.requirements;
  return `<article class="job" id="job-${esc(j.slug)}">
    <div class="job__main">
      <p class="job__meta"><span class="job__type">${esc(TYPE_LABEL[j.employment_type] || 'Full-time')}</span>${meta ? `<span>${meta}</span>` : ''}</p>
      <h3 class="job__title">${esc(j.title)}</h3>
      ${j.summary ? `<p class="job__summary">${esc(j.summary)}</p>` : ''}
      ${facts.length ? `<p class="job__facts">${facts.join('<span aria-hidden="true"> · </span>')}</p>` : ''}
    </div>
    <div class="job__actions">
      ${hasDetails ? `<button class="btn btn--outline job__more" type="button" aria-expanded="false" aria-controls="job-${Number(j.id)}-details">Read more</button>` : ''}
      <a class="btn btn--gold" href="#apply" data-apply="${Number(j.id)}">Apply</a>
    </div>
    ${hasDetails ? `<div class="job__details" id="job-${Number(j.id)}-details" hidden>
      ${j.description ? `<div class="article">${j.description}</div>` : ''}
      ${j.requirements ? `<h4>What we are looking for</h4><div class="article">${j.requirements}</div>` : ''}
    </div>` : ''}
  </article>`;
}

function toggle(card, instant) {
  const btn = card?.querySelector('.job__more');
  const details = card?.querySelector('.job__details');
  if (!btn || !details) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Show less' : 'Read more';
  card.classList.toggle('is-open', open);
  details.hidden = !open;
  if (open && !instant) gsap.fromTo(details, { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'expo.out' });
  relayout();
}

/* ---------------------------------------------------------------- the application form */

function initForm(form) {
  const status = form.querySelector('.enquiry__status');
  const button = form.querySelector('[type="submit"]');
  const say = (...parts) => {
    status.replaceChildren(...parts);
    status.classList.remove('is-error');
  };
  const fail = (...parts) => {
    status.replaceChildren(...parts);
    status.classList.add('is-error');
  };
  const mailLink = (text) => {
    const job = form.elements.job_id.selectedOptions[0]?.textContent || 'General application';
    return Object.assign(document.createElement('a'), {
      href: `mailto:${HR_EMAIL}?subject=${encodeURIComponent(`Career application: ${job}`)}`,
      textContent: text,
    });
  };
  let sending = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const f = form.elements;
    const cv = f.cv.files[0];
    const bad = {
      name: !f.name.value.trim(),
      phone: !/^[+\d][\d\s-]{6,}$/.test(f.phone.value.trim()),
      email: !!f.email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.value.trim()),
      cv: !cv || !CV_TYPES.test(cv.name) || cv.size > MAX_CV_MB * 1024 * 1024,
    };
    for (const [name, wrong] of Object.entries(bad)) f[name].setAttribute('aria-invalid', String(wrong));
    if (Object.values(bad).some(Boolean)) {
      fail(
        bad.cv && cv
          ? `Please attach your CV as a PDF or Word file, up to ${MAX_CV_MB} MB.`
          : 'Please fill in the highlighted fields: your name, a valid phone number and your CV.',
      );
      gsap.fromTo(form, { x: -8 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' });
      return;
    }

    if (!cmsEnabled) {
      say('Thank you! Please email your CV to ', mailLink(HR_EMAIL), ' and mention the position.');
      return;
    }
    sending = true;
    button.disabled = true;
    say('Sending your application…');
    try {
      const data = new FormData(form);
      if (!data.get('job_id')) data.delete('job_id');
      const res = await cms.sendApplication(data);
      say(res?.message || 'Thank you! Your application has reached the school. We will contact you if your profile matches.');
      form.reset();
      form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    } catch (err) {
      if (err.status === 422 || err.status === 400 || err.status === 413 || err.status === 429) {
        for (const name of Object.keys(err.fields || {})) f[name]?.setAttribute('aria-invalid', 'true');
        fail(err.message);
      } else {
        fail('We couldn’t send your application just now. Please email it to ', mailLink(HR_EMAIL), ' or call +91 85939 90033.');
      }
    } finally {
      sending = false;
      button.disabled = false;
    }
  });
}
