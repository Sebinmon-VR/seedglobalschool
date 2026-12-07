import { EVENTS, MONTHS, CALENDAR_YEAR, TAGS } from '../data/events.js';

/**
 * The academic calendar shown on the Events, Sports, Arts, Subjects and News pages.
 * It is the one edited in the admin panel ("Academic calendar") when there is one,
 * otherwise the built-in src/data/events.js. Pages subscribe with onCalendar() and
 * re-render when the panel's calendar arrives.
 *
 * Shape: { year, months: ['Jun', …], events: { Jun: [{ day, title, note, tag, album, photos }] } }
 */
const SCHOOL_YEAR = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May'];
const builtIn = { year: CALENDAR_YEAR, months: MONTHS, events: EVENTS };

let current = builtIn;
const listeners = new Set();

export const getCalendar = () => current;

/** Call fn now and whenever the calendar changes. */
export function onCalendar(fn) {
  listeners.add(fn);
  fn(current);
  return () => listeners.delete(fn);
}

/** The panel's calendar ({ year, events: [{ month, day, title, note, tag, album, photos }] }), or null. */
export function setCalendar(data) {
  const next = fromPanel(data) || builtIn;
  if (next === current || JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  for (const fn of listeners) fn(current);
}

function fromPanel(data) {
  if (!data || !Array.isArray(data.events)) return null;
  const events = {};
  for (const e of data.events) {
    if (!SCHOOL_YEAR.includes(e?.month) || !e.title || !(Number(e.day) >= 1 && Number(e.day) <= 31)) continue;
    (events[e.month] ||= []).push({
      day: String(Number(e.day)).padStart(2, '0'),
      title: String(e.title),
      note: String(e.note || ''),
      tag: TAGS[e.tag] ? e.tag : 'celebration',
      album: String(e.album || ''),
      photos: Number(e.photos) || 0,
    });
  }
  for (const list of Object.values(events)) list.sort((a, b) => Number(a.day) - Number(b.day));
  const months = SCHOOL_YEAR.filter((m) => events[m]?.length);
  return months.length ? { year: String(data.year || ''), months, events } : null;
}

/** Link to the photos of a day, when it has some. */
export const albumLink = (album) => `gallery.html?album=${encodeURIComponent(album)}#albums`;
