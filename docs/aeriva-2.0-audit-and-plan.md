# AERIVA 2.0: audit and implementation plan

The audit covers the live site at jovial-dragon-552b07.netlify.app. Its source is `public/aeriva/index.html` on branch
`claude/aeriva-cinematic-website-qd3rf5`, which Netlify publishes through `netlify.toml`. A copy of the original is kept
unchanged in `archive/aeriva-v1/`.

## 1. What the current site does

| Area | Current implementation |
| --- | --- |
| Structure | One 2,200-line `index.html` that holds all CSS and JS. It has seven pinned stages: Hero, Architecture, Field study, Biology, Science, Products, Future and Closing. |
| 3D | Three.js r160 loaded from unpkg. A procedural AERIVA Column (lathe shell, glass chamber, animated algae helices, bubbles, solar disc), a full-page background shader, drag to rotate, and a Graphite Silver or Pearl & Brass finish. |
| Type | Italiana (display), Outfit (UI) and Playfair Display Italic (editorial). |
| Colour | Black ground with neon green `#6BE04A` and coral `#FF4F79` accents. |
| Functions | Chapter navigation, mobile menu, product tabs with previous/next, arrow keys and a Column gallery, a finish toggle, and a contact drawer. The drawer form prepares a `mailto:` email with interest, name, organisation, email and message. |
| Content honesty | Products without renders are shown as labelled schematics. Monitoring readouts say "No data". There is a research-status note. No performance claims are made. |

## 2. Problems found

1. **Palette.** The neon green and coral accents on pure black read like a gaming or tech template rather than a biotech brand. The coral has no link to the product or to nature.
2. **Typography.** There are three display families. Italiana is thin and low in contrast at small sizes. The 10–11 px letter-spaced labels are hard to read.
3. **One file for everything.** The single file is hard to maintain and has no separation between content, style and behaviour. All copy is hard-coded, so translation is impossible.
4. **Scroll-jacked stages.** Every section is a 110–260vh sticky stage, so the page is about 11,000 px tall for a small amount of content. The Products stage hijacks scroll to change tabs.
5. **Mobile.** Sticky stages are switched off with `!important` overrides, text cards sit on top of the 3D canvas, and the custom cursor and side rail add clutter.
6. **Performance.** The full-screen WebGL canvas renders on every frame behind every section, even when nothing 3D is visible. Images are unoptimised JPEG/PNG (the mark alone is 153 KB). Libraries come from a third-party CDN with no fallback copy.
7. **Accessibility and SEO.** There is no Open Graph data. Characters are split one per span, so screen readers depend on `aria-label`. Contrast is weak in places (`rgba(255,255,255,.4)` text). There is no language support.
8. **No introduction.** A plain loader bar is shown instead of a brand moment.

## 3. What is kept

- All copy, section IDs (`#hero`, `#architecture`, `#field`, `#biology`, `#science`, `#products`, `#future`, `#closing`) and nav links.
- The procedural Column model, the finish study and drag-to-rotate.
- The product tabs, previous/next buttons, arrow keys and Column gallery.
- The contact drawer and its `mailto:` behaviour.
- Every honesty label: schematics are marked "render pending", monitoring says "No data", and the research-status note stays. No new statistics, partners, certifications or capabilities are added.

## 4. Plan

| Step | Work |
| --- | --- |
| Architecture | Static HTML, CSS and JS with no framework, so it stays Netlify-native. Files: `index.html`, `css/main.css`, and in `js/`: `main.js`, `i18n.js`, `intro.js`, `column.js`, `ambient.js`. Locales go in `locales/*.json`. Three.js, GSAP with ScrollTrigger, and Lenis are vendored in `vendor/` so the site has no CDN dependency. |
| Design system | Deep Forest `#0c1f16`, Emerald `#2f8f5b`, Sage `#a8bba0`, Off-white `#f4f1ea` and a muted Brass `#c2a36b` taken from the product's pearl-and-brass finish. Manrope for headings and DM Sans for body, with Noto Sans Devanagari for Hindi. Dark and light sections alternate. |
| Cinematic intro | One continuous Three.js camera move. Nature (sky, sun, rippling water, swaying reeds), then through the surface, then underwater (caustics, light shafts, particles), then the microscopic world (Chlorella-like cells and filament algae with translucent membranes), then the AERIVA reveal. About 8.5 s, with a Skip button, a reduced-motion version, a no-WebGL version, and once per session. |
| Ambient 3D | After the intro, the micro scene stays as a dimmed, scroll-parallaxed background of floating cells and particles behind the dark sections. It pauses when hidden. |
| Sections | Hero (live Column), About, Field study, Biology, Science, Products, Roadmap, and Closing/Contact, with normal flowing layouts instead of tall sticky stages. |
| Motion | GSAP ScrollTrigger reveals, word-level heading reveals that work with Devanagari, image clip reveals, a roadmap rail fill, magnetic buttons and Lenis smooth scroll. Motion is switched off under `prefers-reduced-motion`. |
| i18n | English, Hindi, French, German and Spanish through a small dictionary engine. It uses `data-i18n`, `data-i18n-html` and `data-i18n-attr`, saves the choice to `localStorage` (`aeriva-lang`), accepts `?lang=` in the URL, updates `<html lang>`, the title and the meta description, and has a menu-button language selector you can use with a keyboard. |
| Performance | WebP images, lazy loading, device-pixel-ratio caps, render loops paused when offscreen or the tab is hidden, Three.js resources disposed after the intro, and lighter effects on mobile. |
| SEO/a11y | Semantic landmarks, one `h1`, Open Graph and Twitter cards, alt text, labelled form fields, focus styles, a skip link and AA contrast. |
| QA | Playwright checks at 1440 px, 1024 px and 390 px in all five languages, plus console errors, broken assets, overflow, nav, tabs, the form and the intro skip and reduced-motion paths. |
