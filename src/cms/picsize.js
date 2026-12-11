/**
 * Sizes of the website's own pictures, chosen in the admin panel's on-page editor ("− Size" /
 * "+ Size" on a picture). A size is saved with the website's words, under
 * "img/<picture>@data-size" (e.g. "img/team/principal@data-size" = "medium"), and applies
 * wherever that picture is used.
 *
 * full is the picture as the page was designed; large, medium and small make it smaller in
 * its place (85%, 70%, 50%). A picture that sets its own height (most of them) shrinks with
 * the page closing up around it; one that fills a frame of a fixed shape (a tile, a collage)
 * shrinks inside its frame. Styles: main.css, "picture sizes".
 */
const IMG_PATH = /(?:^|\/)assets\/img\/(.+)\.(?:webp|jpe?g|png|gif|avif)$/i;
export const PIC_SIZES = ['small', 'medium', 'large', 'full'];

/** Which built-in picture an <img> shows ("team/principal"), or null. */
export const picKeyOf = (img) => img.dataset.seedImg || (img.getAttribute('src') || '').match(IMG_PATH)?.[1] || null;
export const picSizeKey = (picture) => `img/${picture}@data-size`;
/** "team/principal" from "img/team/principal@data-size"; null for any other key. */
export const pictureOfKey = (key) => /^img\/(.+)@data-size$/.exec(key)?.[1] || null;
export const picSizeOf = (img) => (PIC_SIZES.includes(img.dataset.size) ? img.dataset.size : 'full');

function sizePicture(img, size) {
  delete img.dataset.size;
  delete img.dataset.sizeMode;
  if (!PIC_SIZES.includes(size) || size === 'full') return;
  const apply = () => {
    const before = img.offsetHeight;
    img.dataset.size = size;
    img.dataset.sizeMode = 'flow';
    // its height did not follow its width: it fills a frame, so it shrinks inside the frame instead
    if (before > 0 && Math.abs(img.offsetHeight - before) < 2) img.dataset.sizeMode = 'fit';
    window.dispatchEvent(new Event('seed:layout'));
  };
  if (img.complete && img.naturalWidth) apply();
  else {
    img.dataset.size = size; // remembered while the picture loads
    img.addEventListener('load', () => img.dataset.size === size && apply(), { once: true });
  }
}

/** Give every copy of a picture on the page its size. Returns how many there are. */
export function sizePictures(picture, size) {
  let n = 0;
  document.querySelectorAll('img').forEach((img) => {
    if (picKeyOf(img) !== picture) return;
    n += 1;
    sizePicture(img, size);
  });
  return n;
}
