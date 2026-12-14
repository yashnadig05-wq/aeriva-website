# AERIVA 2.0 — static site

AERIVA 2.0 is a cinematic, five-language site built from static HTML, CSS and JavaScript.
It has no build step and no framework, and deploys to Netlify as-is.

```
public/aeriva/
├── index.html            all markup; every visible string has a data-i18n key
├── css/main.css          design tokens (forest / emerald / sage / off-white / brass), layout, responsive, reduced motion
├── js/
│   ├── main.js           boot, intro timeline, Lenis + ScrollTrigger, nav, language picker, products, drawer/form
│   ├── i18n.js           translation engine: loads locales/*.json, localStorage, ?lang=, <html lang>, meta tags
│   ├── world.js          Three.js world: nature → under the surface → microscopic algae → reveal, then ambient background
│   └── column.js         real-time AERIVA Column hero model (procedural, from v1), drag to rotate, finish study
├── locales/              en.json, hi.json, fr.json, de.json, es.json (same 197 keys each)
├── vendor/               three.module.min.js r160 (+ RoomEnvironment), gsap 3.12.5, ScrollTrigger, lenis 1.1.13
└── assets/               WebP renders, favicon, OG image
```

The original v1 site is kept unchanged in `archive/aeriva-v1/` at the repository root.

## Run it locally

ES modules and JSON translations need a web server. Opening the file directly with `file://` will not work.

```bash
cd public/aeriva
python3 -m http.server 8080        # or: npx serve .
# open http://localhost:8080
```

Useful URLs:
- `?lang=hi`, `?lang=fr`, `?lang=de` or `?lang=es` opens the site in that language.
- `?intro=1` replays the cinematic intro. The intro normally plays once per browser session.

## Deploy to Netlify

The repository root has `netlify.toml`, which sets `publish = "public/aeriva"` and an empty build command.

- **Git deploy:** in Netlify go to Site configuration → Build & deploy → Branch to deploy, and select the branch that holds this folder. Each push then redeploys.
- **Manual deploy:** drag the `public/aeriva` folder onto app.netlify.com/drop, or run `netlify deploy --prod --dir=public/aeriva`.

The site makes one external request, to Google Fonts (Manrope, DM Sans and Noto Sans Devanagari). Every other file is served from the site itself.

## Editing content

- **Copy:** change the string in all five `locales/*.json` files, using the same key in each. English is also written in `index.html` as the no-JavaScript fallback.
- **New text:** add `data-i18n="section.key"` to the element, and add that key to every locale. Use `data-i18n-attr="alt:key;aria-label:key"` for attributes. A `\n` in a heading string becomes a line break.
- **Contact email:** set `CONFIG.contactEmail` at the top of `js/main.js`. If it is empty, the form opens the visitor's email app without a recipient, which is the same as v1.
- **Product renders:** Desk, Tree and Arch still show labelled schematics because no renders were supplied. Replace the `<svg class="sch">` in the matching `.prod-panel` with an `<img>`.

## Accessibility and fallbacks

- **Reduced motion** (`prefers-reduced-motion`): no intro, no smooth scrolling, a still background, and all content visible immediately.
- **No WebGL:** a short typographic brand reveal, a CSS botanical background, and the Column render image in the hero.
- **Keyboard:** skip link; Esc skips the intro and closes menus and the drawer; the language listbox works with the arrow keys, Home, End and Enter; product tabs work with the arrow keys, Home and End; focus is trapped inside the contact drawer.
- **Slow network:** if the 3D world is not ready within 3.5 s, the typographic reveal plays instead, so visitors are not kept waiting.
