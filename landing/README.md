# FrameFlow landing page

A standalone static site: plain HTML, CSS and JavaScript, no build step and no dependencies.
It does not import anything from the app, so this folder can move to its own repository as it is.

## Run it

```bash
python3 -m http.server 4173 --directory landing
```

Then open http://localhost:4173. Opening `index.html` straight from disk does not work: the icons
and the motion layer are separate files, and browsers refuse to load those from `file://`.

## What is where

| Path | What it is |
| :--- | :--- |
| `index.html` | All the copy, the SEO tags and the structured data (SoftwareApplication, FAQPage). |
| `css/site.css` | The page: type, layout, the pinned use cases, the page timeline at the bottom. |
| `css/app.css` | The app pieces, in the app's own pixels and colours. |
| `js/scenes.js` | The shared parts of the app pieces, and the whole editor shown in the hero. |
| `js/usecases.js` | One scene per use case. Each takes one part of the app, enlarges it, and is `build(root)` returning `render(p)`, with `p` from 0 to 1. |
| `js/strip.js` | The "Whatever you film" clips: switches each one's edit on and off from the clip's own clock. |
| `js/download.js` | Download buttons: picks the visitor's system, and moves the links to the newest GitHub release. The HTML links to `/download/mac`, `/download/windows`, `/download/linux` and `/download/deb`. Those are redirects in `firebase.json`, and they work without JavaScript. Keep these addresses: `llms.txt` and the structured data use them too. The plain local server does not run redirects. |
| `js/analytics.js` | Google Analytics, with consent. It runs only on `frameflow.download`, and nothing loads until a visitor accepts. It also adds "Cookie settings" to the footer and sends `app_download` (`installer`, `placement`) for each download click. Add it to new public pages, but never to `auth.html`. If what it collects changes, update `privacy.html` too. |
| `js/scroll.js` | Turns scrolling into `p`, runs the hero, and builds the page timeline. |
| `motion/week-board.html` | The real motion layer from the demo project, unchanged. `motion/runtime.js` is a small stand-in for the app's motion runtime (`src/shared/motion.ts`). |
| `img/icons.svg` | The Tabler icons the app uses, as one sprite. |
| `media/` | Short muted clips, posters, filmstrips and the cut-out person for the thumbnails. Built by `tools/make-media.sh` (the cutouts use `tools/cutout.swift`, macOS only). |
| `robots.txt`, `sitemap.xml`, `llms.txt` | For search engines and answer engines. |

## Hosting and content notes

1. **Domain.** The site is on Firebase Hosting (project `frameflow-prod`) at
   `https://frameflow.download`; `www.` redirects there. DNS is at Cloudflare, with every record
   set to **DNS only**: Firebase issues the certificate, and Cloudflare's proxy gets in its way.
   Deploy from this folder with `firebase deploy --only hosting --project frameflow-prod`.
   `https://frameflow-prod.web.app` serves the same site and must stay up: `/auth` there is where
   released versions of the app send people to sign in (`SIGN_IN_PAGE` in `src/shared/firebaseConfig.ts`).
2. **Footage.** The clips in `media/` are cut from free stock videos that are not in the repository:
   Pexels 8048249 (creator), 4611886 (cutaway), 8047354 (thumbnail), 8111840, 33996198, 8902154 and
   6274273 (the strip), and Mixkit 44029, 44046 and 44042 (the podcast). To change the cast, point the variables
   at the top of `tools/make-media.sh` at other source videos and run it.
3. **Fonts.** Outfit and Nunito load from Google Fonts. Self-host them if the site must not call Google.
4. **Social card.** `img/social.png` is the README's card.
5. **Analytics.** The Google Analytics property is **FrameFlow Website** (`G-XM2J6JD2FQ`), under
   "Default Account for Firebase". It uses Google's website tag, not the Firebase Analytics SDK, so the
   Firebase key does not need more permissions. `app_download` is the key event, with no money value.
   `installer` and `placement` are custom dimensions. `privacy.html` depends on these settings: event
   and user data kept for 2 months, "Reset on new user activity" off, and Google signals and
   user-provided data off. If you change any of them, update the policy. Only visitors who accept are
   counted, so the numbers are lower than the real totals. Direct visits to the `/download/*`
   addresses are not counted.

## How a scene works

A use case is a tall `<section class="chapter">` with a `.pin` that sticks while the section scrolls
past. `scroll.js` turns the distance travelled into a number from 0 to 1 and calls the scene's
`render(p)`. The `<li data-at="…">` beats beside it light up when `p` passes their `data-at`.
With `prefers-reduced-motion`, nothing is pinned and each scene shows its end state.
