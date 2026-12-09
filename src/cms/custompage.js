import { cms, cmsEnabled, editMode } from './api.js';
import { safeUrl } from './format.js';
import { renderForm } from './form.js';
import { renderSections } from './sections.js';

/**
 * A page made in the admin panel under "Pages" (page.html?slug=...): its title, short
 * introduction, picture, content and, when it has one, a form from "Forms".
 * A line in the content that says only [form short-name] is replaced by that form.
 *
 * Opened by the panel for editing (editmode.js), the page comes from the panel itself, so a
 * draft can be written too, and its title, introduction and content can be typed on the page.
 */
export async function initCustomPage() {
  const $ = (id) => document.getElementById(id);
  const article = $('cpage');
  const slug = new URLSearchParams(location.search).get('slug');

  const unavailable = (offline) => {
    $('cpage-title').textContent = offline ? 'This page can’t be loaded right now' : 'We couldn’t find that page';
    $('cpage-summary').textContent = offline ? 'Please check your connection and try again in a moment.' : 'It may have been moved or taken down.';
    $('cpage-summary').hidden = false;
    const home = Object.assign(document.createElement('a'), { className: 'btn btn--gold', href: 'index.html', textContent: 'Go to the home page' });
    $('cpage-body').replaceChildren(home);
    article.setAttribute('aria-busy', 'false');
  };

  if (!slug || !cmsEnabled) return unavailable(false);
  if (editMode) return editPage($, article);
  let page;
  try {
    page = await cms.page(slug);
  } catch (err) {
    return unavailable(err.status !== 404);
  }

  document.title = `${page.title} | SEED Global School`;
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title);
  if (page.summary) {
    document.querySelector('meta[name="description"]')?.setAttribute('content', page.summary);
    $('cpage-summary').textContent = page.summary;
    $('cpage-summary').hidden = false;
  }
  $('cpage-crumb').textContent = page.menu_label || page.title;
  $('cpage-title').textContent = page.title;
  const cover = safeUrl(page.cover_image_url);
  if (cover) {
    $('cpage-cover-img').src = cover;
    $('cpage-cover').hidden = false;
  }

  // The panel sanitises the content on the server (sanitize-html allow-list), so it is
  // inserted as-is. Tables get a scroll wrapper so they don't widen the page on phones.
  const body = $('cpage-body');
  body.innerHTML = page.content || '';
  body.querySelectorAll('img').forEach((img) => {
    img.loading = 'lazy';
    img.decoding = 'async';
  });
  body.querySelectorAll('table').forEach((t) => {
    const wrap = document.createElement('div');
    wrap.className = 'article__table';
    t.replaceWith(wrap);
    wrap.appendChild(t);
  });
  body.hidden = !body.childNodes.length;

  if (page.form) {
    $('cpage-form').replaceChildren(renderForm(page.form, { pageName: page.title }));
    $('cpage-form').hidden = false;
  }
  article.setAttribute('aria-busy', 'false');
  renderSections(page.sections || []); // sections added to this page in the panel
  window.dispatchEvent(new Event('seed:layout'));

  // [form short-name] on a line of its own
  const spots = [...body.querySelectorAll('p, div')].filter((p) => !p.children.length && /^\[form\s+[a-z0-9-]+\]$/i.test(p.textContent.trim()));
  await Promise.all(
    spots.map(async (p) => {
      try {
        const def = await cms.form(p.textContent.trim().slice(5, -1).trim().toLowerCase());
        p.replaceWith(renderForm(def, { pageName: page.title }));
      } catch {
        p.remove();
      }
    }),
  );
  if (spots.length) window.dispatchEvent(new Event('seed:layout'));
}

/** The page as the panel holds it, with its title, introduction and content open for typing. */
async function editPage($, article) {
  const { initData, editableField } = await import('./editmode.js');
  const { record } = await initData;
  if (!record) return;
  document.title = `${record.title} | SEED Global School`;
  $('cpage-crumb').textContent = record.menu_label || record.title;
  $('cpage-title').textContent = record.title;
  $('cpage-summary').textContent = record.summary || '';
  const cover = safeUrl(record.cover_image_url);
  if (cover) {
    $('cpage-cover-img').src = cover;
    $('cpage-cover').hidden = false;
  }
  const body = $('cpage-body');
  body.innerHTML = record.content || '';
  body.hidden = false;
  editableField($('cpage-title'), 'page:title', { placeholder: 'Title of the page' });
  editableField($('cpage-summary'), 'page:summary', { placeholder: 'A short introduction (optional)' });
  editableField(body, 'page:content', { block: true, placeholder: 'Click here and write your page…' });
  if (record.form_slug) {
    try {
      $('cpage-form').replaceChildren(renderForm(await cms.form(record.form_slug), { pageName: record.title }));
      $('cpage-form').hidden = false;
    } catch {
      /* the form is hidden or gone: the page is shown without it */
    }
  }
  article.setAttribute('aria-busy', 'false');
  window.dispatchEvent(new Event('seed:layout'));
}
