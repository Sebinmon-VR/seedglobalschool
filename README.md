# SEED Global School: website

An immersive 3D scrolling website for SEED Global School (Maranchery, Ponnani, Kerala).

When the page loads, a seed drops onto a floating island of earth. As the visitor scrolls, it grows into a tree, and the page moves through nine "chapters". Each stage of the tree stands for a stage in a child's growth at SEED. Each chapter holds while its text appears, then the tree grows on into the next stage:

| Tree stage | The child | Chapter content | Scene |
|---|---|---|---|
| Seed | Arrives | Hero: "Foster blooming minds" | The seed falls, bounces and lands with a golden dust burst |
| Roots | Belonging | Feeling safe and known; school facts | The camera dives below ground and roots glow through the soil |
| Sapling | Pre-Primary (age 4–6): first independence | Montessori areas | The seed cracks open and the trunk rises |
| Branches | Primary (Grade 1–3): curiosity reaching out | Primary subjects | Branches spread out |
| Leaves | Upper Primary (Grade 4–7): knowledge | Labs, library, SEED Talks | Thousands of leaves open |
| Canopy | Character | The eight values | The full canopy at dusk |
| Blossom | Talents | Events and gallery photos | Blossoms and falling petals |
| Fruit | Confidence | Prizes and Achievers' Day | Golden fruit at golden hour |
| New seeds | Ready for the world; a new child begins | Admissions and campus visit | The grown tree at dusk, with fireflies |

The `data-stage` keys behind these (in `src/three/Director.js`) are `hero`, `roots`, `trunk`, `branches`, `leaves`, `canopy`, `bloom`, `fruit` and `harvest`. The Academics page reuses `trunk`, `branches` and `leaves` for Pre-Primary, Primary and Upper Primary.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173  (always open through this, not by double-clicking index.html)
npm run build      # production build → dist/
npm run preview    # serve the production build
```

To deploy, upload the contents of `dist/` to any static host.

## Pages

| Page | File | What's on it |
|---|---|---|
| Home | `index.html` | A CBSE affiliation badge in the first screen (links to the disclosure page), then the 3D seed-to-tree journey: each stage shows a collage of photos beside the tree and a short caption linking to the pages below, then "Life at SEED" rows of photos |
| About | `about.html` | Story, vision and mission, values, Principal's message, Heads of School, the Trust |
| Faculty | `faculty.html` | The team in three tiers with a dividing line between them: the Principal, the Heads of School (each with a message, from their *About* text in the panel) and the teachers grouped by section, all from the admin panel's **Faculty & PTA** (a person's role decides the tier). Until the panel lists them, the built-in Principal and Heads of School are shown. Student strength by section, also from the panel |
| PTA | `pta.html` | What the Parent Teacher Association does, the PTA executive committee (panel groups whose name starts with *PTA*), meetings from the academic calendar, and notices with the category *PTA* |
| Academics | `academics.html` | Pre-Primary, Primary and Upper Primary, curriculum, SEED Smile, SEED Aspire, campus |
| Facilities | `facilities.html` | Science, maths, computer and language labs, library, classrooms, Montessori classrooms, garden and playground. Each photo is its own file in `public/assets/img/facilities/` (the labs and classrooms have placeholders until real photos are added in **Website images**) |
| Subjects | `subjects.html` | Subjects at each stage (tabs), six subject areas, labs and library, learning days from the calendar, the Maths Exhibition video |
| Sports | `sports.html` | Sports and games, yoga, karate and the Sports Meet, the sports dates from the calendar, sports photos from the admin panel |
| Arts | `arts.html` | Six art forms, the prize posters, the arts dates from the calendar, arts photos from the admin panel |
| Activities (CCA) | `cca.html` | Co-Curricular Activities: robotics, taekwondo, chess, abacus, music, dance, clay modelling, craft and drawing, and photos from a CCA album in the admin panel (an album whose name starts with *CCA*, *Co-curricular*, *Robotics*, *Taekwondo*, *Chess*, *Abacus*, *Clay*, *Craft* or *Drawing*) |
| Admissions | `admissions.html` | Who can apply, the 4 steps, fee and calendar documents, enquiry form |
| Events | `events.html` | Month-by-month calendar (with "See photos" on days that have an album) and signature celebrations |
| News & Notices | `news.html` | Live stream, notice board, news posts, upcoming events, photos and videos, all from the admin panel |
| Article | `post.html?slug=…` | One news post from the admin panel, with share links and "More news" |
| Photos | `gallery.html` | Albums from the admin panel by school year (year tabs; the panel sets each album's year), one per day or event ( the chosen one plays as a carousel; `gallery.html?album=<name>` opens one), latest photos with album filters, the built-in photo mosaic, prize-winner posters |
| Videos | `videos.html` | Featured video player (the panel's featured videos, then the built-in YouTube episodes) and every video from the admin panel: YouTube, Instagram, Facebook, Vimeo and uploads, with category filters |
| Careers | `careers.html` | Open positions from the admin panel (each with details and Apply; `careers.html#job-<slug>` opens one), what working at SEED offers, and an application form with a CV upload that goes to the panel's Applications inbox |
| Contact | `contact.html` | Address, phones and email, map, message form, careers |
| Disclosure | `disclosure.html` | CBSE Mandatory Public Disclosure |

In the header bar, **About** opens About SEED, Faculty and PTA, **Academics** opens Programmes, Subjects and Facilities, **Student life** opens Sports, Arts, Activities (CCA) and Events, and **Gallery** opens Photos and Videos (on hover, keyboard focus or tap). Below 1280px wide the bar shows only the Menu button. The header, full-screen menu and footer are shared. They live in `partials/header.html` and `partials/footer.html` and are pulled into every page at build time with `<!-- @include header.html -->`.

## Updating content

| What | Where |
|---|---|
| **Page text, links, YouTube videos, page titles** | The admin panel: **Website text** (the built-in words live in each page's `.html` file) |
| Navigation, menu, footer | `partials/header.html`, `partials/footer.html` |
| **Events calendar** | The admin panel: **Academic calendar**. Until it has one, the site shows the built-in `src/data/events.js` (also offered in the panel as the starting point). The current month is highlighted automatically. The Sports and Arts pages list the events tagged `sports` and `arts`, and Subjects lists events by title (`data-events-match`); the next one is marked |
| Gallery photos | `public/assets/img/gallery/` + the `#photo-grid` mosaic in `gallery.html` (`data-cat` drives the filters; `tile--big`, `tile--wide` and `tile--tall` set each photo's size) |
| Subjects, Sports and Arts photos | One file per spot in `public/assets/img/subjects/`, `sports/` and `arts/` (`-1` large, `-2` medium, `-3` small, plus `arts-card` for the Arts link card), so each can be replaced in the admin panel |
| Home page photos | One file per spot in `public/assets/img/home/` (`<stage>-1` large, `-2` medium, `-3` small), so each can be replaced on its own in the admin panel. The "Life at SEED" rows use the gallery's photos |
| Videos | The admin panel: **Videos**. The built-in episodes are the `#episodes` list in `videos.html` (their titles and YouTube links can be changed in **Website text**) |
| CBSE documents, fee structure, calendar PDF | The admin panel: **Website documents** replaces any of them (built-in files: `public/docs/`, linked from `disclosure.html` and others) |
| Styles | `src/styles/main.css`, with `src/styles/redesign.css` layered on top (photo collages, gallery mosaic, Bricolage Grotesque headings, yellow and leaf-green accents) |
| **News, notices, live, events, photos, videos** | The admin panel (see below). No code changes needed |
| **Replacing any picture** | The admin panel: **Website images** |

## Admin panel (SEED Web Admin)

Day-to-day content is managed in the SEED Web Admin control panel ([github.com/Sebinmon-VR/seedwebadmin](https://github.com/Sebinmon-VR/seedwebadmin)), at `https://seedwebadmin.azurewebsites.net`. The site reads the panel's public API in the browser; the code is in `src/cms/`.

| In the panel | On the website |
|---|---|
| **Posts** | News page cards, and `post.html?slug=…` for each article |
| **Notices** | News page notice board (pinned and urgent first, attachments). Notices marked *Show in ticker* scroll in the top bar on every page (on phones: a slim strip above the logo bar, which slides away on scrolling down) |
| **Events & live** | News page "Coming up" chapter and events list. While an event is live (**Go live**, or between its start and end), a *Live now* badge shows near the top of every page and the stream plays on the News page |
| **Photo gallery** | Photos page: an album card for each album, the chosen album as a carousel, and "Latest photos" (above the built-in photos); also the News page. An album whose name starts with *Sport* shows on the Sports page, and one starting with *Art*, *Kalo*, *Music*, *Dance* or *Oppana* on the Arts page |
| **Photos for a day or event** | Upload many photos at once from **Events & live** (Photos) or the **Academic calendar** (Add photos): they go into an album named after the event or day. On the site, "See N photos" on that event or calendar day opens them as a full-screen carousel, and the album appears on the Photos page |
| **Videos** | Videos page and News page (YouTube, Instagram reels and posts, Facebook, Vimeo or uploaded files; Instagram plays upright). Videos marked *Feature* (with a thumbnail, not Instagram) lead the Videos page player. Instagram and Facebook videos need a thumbnail uploaded in the panel |
| **Website text** | Every heading, paragraph, button, list item, link, phone number, page title and search description, the chapter names in the side guide and the built-in YouTube videos. Header, menu and footer are edited once for every page. *Reset* brings back the original |
| **Academic calendar** | The Events page calendar, the dates on the Sports, Arts and Subjects pages and the News page "Coming up" (until the panel has upcoming events of its own) |
| **Website documents** | Every document the site links to (`public/docs/`). A replaced file is linked everywhere the original was |
| **Website images** | Every picture built into the site. A replaced picture shows on every page that uses it; *Reset* brings back the original |
| **Enquiries** | The Admissions and Contact forms post here (source "Website · Admissions" / "Website · Contact") |
| **Faculty & PTA** | Faculty page (grouped by section) and the PTA committee on the PTA page |
| **Student strength** | The Faculty page's "Our school in numbers" (children per section, with the number of teachers in the matching Faculty group) |
| **Careers: Job openings** | The Careers page lists published openings until their closing date. While there are any, a *Hiring* tag shows next to Careers in the top bar and menu |
| **Careers: Applications** | The Careers page form posts here with the applicant's CV (PDF or Word, up to 5 MB). CVs are kept privately in the panel and only signed-in admins can download them. If the panel can't be reached, the form offers an email to hr@seedglobalschool.com |

**Setup (once):**

1. In Azure (the panel's Web App → Settings → Environment variables), set `ALLOWED_ORIGINS` to every address the website is served from, for example `https://sebinmon-vr.github.io,https://www.seedglobalschool.com,https://seedglobalschool.com`. Until then the browser blocks the site from reading the panel.
2. In the panel, go to **Website settings → Website address** and enter where the website lives, for example `https://sebinmon-vr.github.io/seedglobalschool`. **Website images** and **Website documents** read their lists from `<website address>/site-images.json`, and **Website text** and **Academic calendar** from `<website address>/site-content.json`. Deploy the site once after this update so both files exist.

**How it fits together:**

- `npm run build` writes `dist/site-images.json`, listing every picture under `public/assets/img/` and every document under `public/docs/` that a page uses, with where it appears. It is generated from the HTML (see `vite.config.js`), so new pictures and documents show up in the panel automatically after the next deploy.
- `npm run build` also writes `dist/site-youtube.json`: the videos of the school's YouTube channel, newest first, shown as a row on the Videos and Gallery pages (`src/ui/video-row.js`). YouTube's public feed gives the 15 newest; `src/data/youtube.json` keeps the older ones. The site is rebuilt every morning (`.github/workflows/deploy.yml`), so a new video appears within a day. Instagram reels are added in the panel under Videos and show in their own row on the Videos page.
- `npm run build` also writes `dist/site-content.json`: every piece of text, link and video on every page, and the built-in calendar. `tools/site-content.js` finds them and gives each a key such as `about/story/h2-e1794f` (page, section id, tag and a hash of the original words), written into the built page as `data-t="…"`. The header, menu and footer use the page `all`. The rules for what counts as one piece of text are at the top of that file.
- On each page load the site makes one request to the panel (`/api/public/home`) for the ticker, live events, replaced pictures and documents (`src/cms/site.js`), changed words and the calendar (`src/cms/content.js`, `src/cms/calendar.js`). The last words and calendar are kept in the browser, so returning visitors see them at once; animated headings are re-split when their words change.
- **When editing the HTML:** rewriting a piece of text gives it a new key, so a change made to it in the panel stops showing (the panel lists it under "No longer on the website" so it can be copied across). Moving text around keeps its key. Add `data-no-edit` to anything a script fills in, so it isn't offered for editing. The News and article pages load their own lists (`src/cms/news.js`, `src/cms/post.js`).
- If the panel can't be reached, the site still works: built-in words, pictures, documents and calendar stay (or the last ones the visitor saw), the News page shows a "coming soon" note, "See photos" links go to the album on the Photos page, and the forms offer WhatsApp instead.
- The panel's address is set in `src/cms/api.js`. To use another one, build with `VITE_CMS_URL=https://… npm run build`. Set it to an empty string to switch the connection off (the forms then open WhatsApp, as before).
- To work against a local copy of the panel: run it with `ALLOWED_ORIGINS=http://localhost:5173` and start the site with `VITE_CMS_URL=http://localhost:4000 npm run dev`.

## Children characters (planting → growing up)

**Currently switched off.** To show them, set `STUDENTS_ON = true` at the top of `src/three/Kids.js`.

Four students can live in the scene. By default they are built in code (`src/three/KidCharacter.js`), styled after the SEED character sheet: a big round head, large brown eyes, rosy cheeks, messy dark-brown hair, a cream T-shirt, dark-brown shorts or skirt and white trainers. The cast is a boy (as drawn on the sheet), a girl, a girl in a headscarf and a second boy. Colours and hair styles are in `KID_VARIANTS` at the top of that file. The children:

- look up as the seed falls and cheer when it lands
- kneel to plant it, and water it with a watering can
- grow taller chapter by chapter
- walk forward together under the full-grown tree at the end and wave

### Replacing them with modelled characters

Rigged, animated **glTF/GLB** characters replace the built-in students when present. To add them:

1. Put the `.glb` files in `public/assets/models/kids/`.
2. Copy `kids.example.json` to `kids.json` and list the files.
   - `clips` maps our actions (`idle`, `wave`, `cheer`, `clap`, `kneel`) to the animation names in the files.
   - `bones` names the right-hand bone, where the watering can attaches.
   - `slots` picks which model stands in each of the 4 places: planter, waterer, clapper and waver.
3. Reload the page. If `kids.json` is missing, the site runs without children.

**Model requirements:** GLB, humanoid rig, including at least an Idle clip (Wave, Jump or Cheer, Clap and Kneel are used if present). Under about 8 MB each, licensed for web use.

**Ways to get them:**

- **From a character sheet** (front, side and back views): an image-to-3D service with auto-rigging, such as Meshy or Tripo, can turn a turnaround image into a rigged, animated GLB.
- **Buy** a stylised "cartoon kids" pack that includes GLB files and animations.

## Tech

Vite · Three.js (procedural tree, GPU growth shaders) · GSAP (ScrollTrigger, SplitText) · Lenis smooth scroll.
Fonts: Playfair Display (headings) and Inter (text).

Add `?debug` to the URL to get `__world`, `__director` and `__lenis` in the browser console.

## Content to confirm with the school

- **Principal's message:** only the opening line is used (see `TODO` in `about.html`).
- **Key personnel photos:** check that each photo matches the right name (see `NOTE` in `about.html`).
- **Admission steps:** the four steps are a suggested journey.
- **Subjects:** the Upper Primary (Grade 4–7) subject list is a typical CBSE list (see `TODO` in `subjects.html`).
- **Sports and Arts:** which sports, games and art forms are offered, and their teachers (see `TODO` in `sports.html` and `arts.html`). Each activity can get its own photo once there are some.
- **Calendar:** the built-in events are from the 2025–26 academic calendar. Enter the 2026–27 calendar in the panel's **Academic calendar** when it is out.
- **Enquiry forms:** they go to the admin panel's Enquiries inbox. If the panel can't be reached, the visitor is offered the same message on WhatsApp. The Admissions form now asks for the child's name (the inbox needs a student name); on the Contact form it stays optional and is saved as "General enquiry" when left empty.
