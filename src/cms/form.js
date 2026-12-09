import gsap from 'gsap';
import { cms } from './api.js';

/**
 * A form built in the SEED Web Admin panel under "Forms", drawn with the same look as the
 * site's enquiry form. def comes from the panel's public API:
 *   { slug, name, description, submit_label, success_message,
 *     fields: [{ id, type, label, required, placeholder, help, options }] }
 *   type: text | textarea | email | phone | number | date | select | radio | checkboxes | checkbox
 * Answers go to the panel's Submissions inbox. Everything is built with DOM nodes, so words
 * typed in the panel can never turn into markup here.
 */
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter(Boolean));
  return node;
};

const INPUT = {
  text: { type: 'text' },
  email: { type: 'email', autocomplete: 'email', inputmode: 'email' },
  phone: { type: 'tel', autocomplete: 'tel', inputmode: 'tel' },
  number: { type: 'text', inputmode: 'decimal' },
  date: { type: 'date' },
};
const WIDE = new Set(['textarea', 'radio', 'checkboxes', 'checkbox']);

function fieldNode(f) {
  const caption = () => el('span', { text: f.label }, f.required ? null : el('em', { text: ' (optional)' }));
  const help = f.help ? el('small', { class: 'cms-form__help', text: f.help }) : null;

  if (f.type === 'checkbox') {
    return el('div', { class: 'cms-form__group', 'data-field': f.id }, el('label', { class: 'cms-form__choice' }, el('input', { type: 'checkbox', name: f.id, value: 'yes' }), el('span', { text: f.label })), help);
  }
  if (f.type === 'radio' || f.type === 'checkboxes') {
    return el(
      'fieldset',
      { class: 'cms-form__group', 'data-field': f.id },
      el('legend', {}, caption()),
      el(
        'div',
        { class: 'cms-form__choices' },
        ...(f.options || []).map((o) => el('label', { class: 'cms-form__choice' }, el('input', { type: f.type === 'radio' ? 'radio' : 'checkbox', name: f.id, value: o }), el('span', { text: o }))),
      ),
      help,
    );
  }
  let control;
  if (f.type === 'textarea') control = el('textarea', { name: f.id, rows: '4', placeholder: f.placeholder });
  else if (f.type === 'select') control = el('select', { name: f.id }, el('option', { value: '', text: 'Choose…' }), ...(f.options || []).map((o) => el('option', { value: o, text: o })));
  else control = el('input', { name: f.id, placeholder: f.placeholder, ...(INPUT[f.type] || INPUT.text) });
  if (f.required) control.required = true;
  return el('label', { 'data-field': f.id }, caption(), control, help);
}

/** Read the answers: { id: value } (lists for tick boxes, true/false for a single tick box). */
function answers(form, fields) {
  const out = {};
  for (const f of fields) {
    const named = [...form.querySelectorAll(`[name="${f.id}"]`)];
    if (f.type === 'checkboxes') out[f.id] = named.filter((i) => i.checked).map((i) => i.value);
    else if (f.type === 'checkbox') out[f.id] = !!named[0]?.checked;
    else if (f.type === 'radio') out[f.id] = named.find((i) => i.checked)?.value || '';
    else out[f.id] = (named[0]?.value || '').trim();
  }
  return out;
}

const filled = (f, v) => (Array.isArray(v) ? v.length > 0 : v === true || (typeof v === 'string' && v !== ''));

/**
 * Build the form. pageName says where it was filled in (shown with the submission in the panel).
 * Returns the element to put on the page.
 */
export function renderForm(def, { pageName = document.title } = {}) {
  const fields = Array.isArray(def.fields) ? def.fields : [];
  const status = el('p', { class: 'enquiry__status', role: 'status', 'aria-live': 'polite' });
  const button = el('button', { class: 'btn btn--gold', type: 'submit', text: def.submit_label || 'Send' });
  const trap = el('input', { name: 'website', tabindex: '-1', autocomplete: 'off' });
  const form = el('form', { class: 'enquiry cms-form', novalidate: true, 'data-cms-form': def.slug });

  // short answers sit two to a row, like the enquiry form; long ones and choices take the full width
  let row = null;
  for (const f of fields) {
    const node = fieldNode(f);
    if (WIDE.has(f.type)) {
      row = null;
      form.append(node);
    } else if (row && row.childElementCount < 2) {
      row.append(node);
    } else {
      row = el('div', { class: 'enquiry__row' }, node);
      form.append(row);
    }
  }
  form.append(el('label', { class: 'enquiry__trap', 'aria-hidden': 'true' }, 'Leave this empty', trap), button, status);

  const say = (text, error = false) => {
    status.textContent = text;
    status.classList.toggle('is-error', error);
  };
  const mark = (id, bad) => {
    const wrap = form.querySelector(`[data-field="${id}"]`);
    if (!wrap) return;
    wrap.classList.toggle('is-invalid', bad);
    wrap.querySelectorAll('input, select, textarea').forEach((c) => c.setAttribute('aria-invalid', String(bad)));
  };
  form.addEventListener('input', (e) => {
    const wrap = e.target.closest('[data-field]');
    if (wrap?.classList.contains('is-invalid')) mark(wrap.dataset.field, false);
  });

  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const data = answers(form, fields);
    let ok = true;
    for (const f of fields) {
      const v = data[f.id];
      const bad = (f.required && !filled(f, v)) || (f.type === 'phone' && v && !/^[+\d][\d\s()-]{6,}$/.test(v)) || (f.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
      mark(f.id, bad);
      if (bad) ok = false;
    }
    if (!ok) {
      say('Please check the highlighted answers.', true);
      gsap.fromTo(form, { x: -8 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' });
      form.querySelector('.is-invalid input, .is-invalid select, .is-invalid textarea')?.focus();
      return;
    }
    sending = true;
    button.disabled = true;
    say('Sending…');
    try {
      const res = await cms.submitForm(def.slug, { ...data, page: pageName, website: trap.value });
      say(res?.message || def.success_message || 'Thank you! Your message has reached the school office.');
      form.reset();
    } catch (err) {
      if (err.status === 422 && err.fields) {
        for (const id of Object.keys(err.fields)) mark(id, true);
        say(Object.keys(err.fields).length === 1 ? Object.values(err.fields)[0] : err.message, true);
      } else if (err.status === 422 || err.status === 429 || err.status === 404) {
        say(err.message, true);
      } else {
        say('We couldn’t send this just now. Please try again in a moment, or call +91 85939 90033.', true);
      }
    } finally {
      sending = false;
      button.disabled = false;
    }
  });

  return el(
    'div',
    { class: 'form-card form-card--light cms-form-card', 'data-cms': true },
    def.name ? el('h2', { class: 'cms-form__title', text: def.name }) : null,
    def.description ? el('p', { class: 'cms-form__intro', text: def.description }) : null,
    form,
  );
}
