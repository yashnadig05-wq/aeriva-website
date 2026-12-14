/* ==========================================================================
   AERIVA 2.0 — main controller
   ========================================================================== */
import { LANGS, setLang, storedLang, t, onChange, lang as currentLang } from './i18n.js';

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const html = document.documentElement;

const CONFIG = {
  contactEmail: '' // set the AERIVA inbox here; left empty, the email client opens without a recipient
};

const env = {
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  mobile: matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches,
  fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
  webgl: (() => {
    try { const c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
    catch { return false; }
  })()
};
const hasGsap = () => typeof window.gsap !== 'undefined';
const introRequested = html.classList.contains('intro-on');

if (!env.reduced) html.classList.add('motion');
if (!env.webgl) html.classList.add('no-webgl');
$('#year').textContent = new Date().getFullYear();

/* ==========================================================================
   Word-split headings (word level, so Devanagari conjuncts stay intact)
   ========================================================================== */
function textFromNodes(el) {
  let s = '';
  el.childNodes.forEach(n => { s += n.nodeName === 'BR' ? '\n' : n.textContent; });
  return s.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).join('\n');
}
function splitEl(el) {
  const src = el.dataset.text ?? textFromNodes(el);
  el.dataset.text = src;
  el.textContent = '';
  let i = 0;
  src.split('\n').forEach((line, li) => {
    if (li) { const br = document.createElement('span'); br.className = 'br'; el.appendChild(br); }
    line.split(/(\s+)/).forEach(tok => {
      if (!tok) return;
      if (/^\s+$/.test(tok)) { el.appendChild(document.createTextNode(' ')); return; }
      const w = document.createElement('span'); w.className = 'w';
      const wi = document.createElement('span'); wi.className = 'wi'; wi.textContent = tok; wi.style.setProperty('--i', i++);
      w.appendChild(wi); el.appendChild(w);
    });
  });
  // screen readers get the sentence, not the fragments
  el.setAttribute('aria-label', src.replace(/\n/g, ' '));
  $$('.w', el).forEach(w => w.setAttribute('aria-hidden', 'true'));
}
const splitAll = () => $$('.split').forEach(splitEl);

/* ==========================================================================
   Reveals
   ========================================================================== */
let revealIO = null;
function initReveals() {
  if (env.reduced || !('IntersectionObserver' in window)) { $$('.rv, .split, .diagram-wrap').forEach(el => el.classList.add('in')); return; }
  revealIO = new IntersectionObserver(entries => {
    let k = 0;
    entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top).forEach(e => {
      const el = e.target;
      if (el.classList.contains('rv')) el.style.setProperty('--d', `${Math.min(k++, 6) * 0.08}s`);
      el.classList.add('in');
      revealIO.unobserve(el);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  $$('.rv, .split, .diagram-wrap').forEach(el => revealIO.observe(el));
}

/* ==========================================================================
   Smooth scroll (Lenis) + ScrollTrigger
   ========================================================================== */
let lenis = null;
function initScroll() {
  if (hasGsap() && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
  if (!env.reduced && typeof window.Lenis === 'function' && hasGsap()) {
    lenis = new Lenis({ lerp: 0.1, smoothWheel: true, wheelMultiplier: 1, touchMultiplier: 1.4 });
    lenis.on('scroll', () => window.ScrollTrigger?.update());
    gsap.ticker.add(time => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    if (introRequested) lenis.stop();
  }
}
function scrollToTarget(target, { focus = true } = {}) {
  const el = typeof target === 'string' ? document.getElementById(target) : target;
  if (!el) return;
  const done = () => {
    if (!focus) return;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  };
  if (lenis) lenis.scrollTo(el, { offset: 0, duration: 1.4, onComplete: done });
  else { el.scrollIntoView({ behavior: env.reduced ? 'auto' : 'smooth', block: 'start' }); setTimeout(done, env.reduced ? 0 : 600); }
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  if (!a) return;
  const id = a.getAttribute('href').slice(1);
  if (!id || !document.getElementById(id)) return;
  e.preventDefault();
  closeMenu();
  scrollToTarget(id, { focus: id !== 'hero' });
  if (history.replaceState) history.replaceState(null, '', id === 'hero' ? location.pathname + location.search : `#${id}`);
});

/* ==========================================================================
   Header: scrolled state, hide on scroll down, active section
   ========================================================================== */
const header = $('#header');
let lastY = scrollY;
function onScrollHeader() {
  const y = scrollY;
  header.classList.toggle('is-scrolled', y > 40);
  const menuOpen = !$('#mobileMenu').hidden;
  if (!menuOpen && !$('#lang').classList.contains('open')) header.classList.toggle('is-hidden', y > lastY && y > 480);
  if (y < lastY) header.classList.remove('is-hidden');
  lastY = y;
}
addEventListener('scroll', onScrollHeader, { passive: true });
onScrollHeader();
header.addEventListener('focusin', () => header.classList.remove('is-hidden'));

const navMap = { architecture: 'architecture', field: 'architecture', biology: 'biology', science: 'science', products: 'products', future: 'future' };
const navLinks = $$('.nav a[data-nav]');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const key = navMap[e.target.id];
      navLinks.forEach(a => {
        const on = a.dataset.nav === key;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main > section').forEach(s => io.observe(s));
}

/* ==========================================================================
   Mobile menu
   ========================================================================== */
const menuBtn = $('#menuBtn'), mobileMenu = $('#mobileMenu');
function openMenu() {
  mobileMenu.hidden = false; menuBtn.setAttribute('aria-expanded', 'true');
  menuBtn.querySelector('.sr-only').textContent = t('nav.close');
  lenis?.stop(); document.body.style.overflow = 'hidden';
  $('a', mobileMenu)?.focus();
}
function closeMenu() {
  if (mobileMenu.hidden) return;
  mobileMenu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false');
  menuBtn.querySelector('.sr-only').textContent = t('nav.menu');
  if (!drawerOpen) { lenis?.start(); document.body.style.overflow = ''; }
}
menuBtn.addEventListener('click', () => (mobileMenu.hidden ? openMenu() : closeMenu()));

/* ==========================================================================
   Language selector (button + listbox, full keyboard support)
   ========================================================================== */
const langWrap = $('#lang'), langBtn = $('#langBtn'), langList = $('#langList');
const langOpts = $$('li[role="option"]', langList);
langOpts.forEach(o => { o.id = `lang-opt-${o.dataset.lang}`; });
let langFocus = 0;
function focusOpt(i) {
  langFocus = (i + langOpts.length) % langOpts.length;
  langOpts.forEach((o, k) => o.classList.toggle('is-focus', k === langFocus));
  langList.setAttribute('aria-activedescendant', langOpts[langFocus].id);
}
function openLang() {
  langWrap.classList.add('open'); langBtn.setAttribute('aria-expanded', 'true');
  focusOpt(Math.max(0, langOpts.findIndex(o => o.dataset.lang === currentLang())));
  langList.focus();
  if (document.activeElement !== langList) requestAnimationFrame(() => langList.focus());
}
function closeLang(returnFocus = true) {
  if (!langWrap.classList.contains('open')) return;
  langWrap.classList.remove('open'); langBtn.setAttribute('aria-expanded', 'false');
  if (returnFocus) langBtn.focus();
}
async function chooseLang(l) {
  closeLang();
  if (l !== currentLang()) await setLang(l);
}
langBtn.addEventListener('click', () => (langWrap.classList.contains('open') ? closeLang() : openLang()));
langBtn.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openLang(); } });
langList.addEventListener('keydown', e => {
  switch (e.key) {
    case 'ArrowDown': e.preventDefault(); focusOpt(langFocus + 1); break;
    case 'ArrowUp': e.preventDefault(); focusOpt(langFocus - 1); break;
    case 'Home': e.preventDefault(); focusOpt(0); break;
    case 'End': e.preventDefault(); focusOpt(langOpts.length - 1); break;
    case 'Enter': case ' ': e.preventDefault(); chooseLang(langOpts[langFocus].dataset.lang); break;
    case 'Escape': e.preventDefault(); closeLang(); break;
    case 'Tab': closeLang(false); break;
  }
});
langOpts.forEach((o, i) => {
  o.addEventListener('click', () => chooseLang(o.dataset.lang));
  o.addEventListener('mousemove', () => focusOpt(i));
});
document.addEventListener('click', e => { if (!langWrap.contains(e.target)) closeLang(false); });

function syncLangUI(l) {
  $('#langCode').textContent = LANGS[l].code;
  langBtn.setAttribute('aria-label', t('lang.current', { lang: LANGS[l].name }));
  langOpts.forEach(o => o.setAttribute('aria-selected', String(o.dataset.lang === l)));
  menuBtn.querySelector('.sr-only').textContent = t(mobileMenu.hidden ? 'nav.menu' : 'nav.close');
}

/* ==========================================================================
   Contact drawer + form (mailto, as in v1)
   ========================================================================== */
const drawer = $('#drawer'), drawerBg = $('.drawer-bg');
let drawerOpen = false, lastFocus = null;
function openDrawer() {
  closeMenu(); closeLang(false);
  lastFocus = document.activeElement;
  drawer.hidden = false; drawerBg.hidden = false;
  drawer.classList.remove('is-closing'); drawerBg.classList.remove('is-closing');
  drawerOpen = true;
  lenis?.stop(); document.body.style.overflow = 'hidden';
  setTimeout(() => $('#fName').focus({ preventScroll: true }), 350);
}
function closeDrawer() {
  if (!drawerOpen) return;
  drawerOpen = false;
  drawer.classList.add('is-closing'); drawerBg.classList.add('is-closing');
  setTimeout(() => { drawer.hidden = true; drawerBg.hidden = true; }, env.reduced ? 0 : 450);
  lenis?.start(); document.body.style.overflow = '';
  lastFocus?.focus?.({ preventScroll: true });
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-contact]')) { e.preventDefault(); openDrawer(); }
  else if (e.target.closest('[data-close-drawer]')) closeDrawer();
});
drawer.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  const f = $$('button, input, textarea, a[href]', drawer).filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});

const form = $('#contactForm'), formMsg = $('#formMsg');
let formState = null; // remembers the last message so it can be re-translated
function renderFormMsg() {
  if (!formState) { formMsg.textContent = ''; return; }
  formMsg.textContent = t(formState);
  formMsg.classList.toggle('err', formState === 'form.errInvalid');
}
form.addEventListener('submit', e => {
  e.preventDefault();
  const name = form.name.value.trim(), email = form.email.value.trim();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  form.name.setAttribute('aria-invalid', String(!name));
  form.email.setAttribute('aria-invalid', String(!emailOk));
  if (!name || !emailOk) { formState = 'form.errInvalid'; renderFormMsg(); (!name ? form.name : form.email).focus(); return; }
  const interest = (form.querySelector('input[name="interest"]:checked') || {}).value || 'General';
  const subject = `AERIVA — ${interest} enquiry`;
  const body = `Name: ${name}\nOrganisation: ${form.org.value.trim() || '—'}\nEmail: ${email}\nInterest: ${interest}\nLanguage: ${LANGS[currentLang()].name}\n\n${form.message.value.trim()}`;
  location.href = `mailto:${CONFIG.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  formState = CONFIG.contactEmail ? 'form.okTo' : 'form.okNoTo';
  renderFormMsg();
});

/* ==========================================================================
   Products: tabs, previous/next, arrow keys, Column gallery
   ========================================================================== */
const tabs = $$('.prod-tabs [role="tab"]'), panels = $$('.prod-panel'), ink = $('.tab-ink');
let product = 0;
function placeInk() {
  const b = tabs[product]; if (!b || !ink) return;
  ink.style.width = `${b.offsetWidth}px`;
  ink.style.transform = `translateX(${b.offsetLeft}px)`;
}
function setProduct(i, { focusTab = false } = {}) {
  i = (i + tabs.length) % tabs.length;
  if (i === product && panels[i].classList.contains('is-active')) return;
  product = i;
  tabs.forEach((b, k) => { const on = k === i; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  panels.forEach((p, k) => {
    const on = k === i;
    p.hidden = !on; p.classList.toggle('is-active', on);
    p.classList.remove('is-entering', 'drawn');
    if (on && !env.reduced) { void p.offsetWidth; p.classList.add('is-entering'); requestAnimationFrame(() => p.classList.add('drawn')); }
    else if (on) p.classList.add('drawn');
  });
  $('#prodCount').textContent = String(i + 1).padStart(2, '0');
  placeInk();
  if (focusTab) tabs[i].focus();
  tabs[i].scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}
tabs.forEach((b, i) => b.addEventListener('click', () => setProduct(i)));
$('.prod-tabs').addEventListener('keydown', e => {
  const map = { ArrowRight: product + 1, ArrowLeft: product - 1, Home: 0, End: tabs.length - 1 };
  if (e.key in map) { e.preventDefault(); setProduct(map[e.key], { focusTab: true }); }
});
$$('[data-prod-step]').forEach(b => b.addEventListener('click', () => setProduct(product + Number(b.dataset.prodStep))));
let productsInView = false;
if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { productsInView = e.isIntersecting; }, { threshold: 0.35 }).observe($('#products'));
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (drawerOpen) closeDrawer(); closeMenu(); closeLang(false); }
  if (!productsInView || drawerOpen || !(e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return;
  const ae = document.activeElement;
  if (ae && (/INPUT|TEXTAREA|SELECT/.test(ae.tagName) || ae.closest('.prod-tabs') || ae.closest('[role="listbox"]'))) return;
  setProduct(product + (e.key === 'ArrowRight' ? 1 : -1));
});
panels[0].classList.add('drawn');
addEventListener('resize', placeInk);
document.fonts?.ready?.then(placeInk);
placeInk();

const colMain = $('#colMain');
$$('#colThumbs button').forEach(b => b.addEventListener('click', () => {
  $$('#colThumbs button').forEach(x => { x.classList.toggle('is-active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  colMain.style.opacity = 0;
  setTimeout(() => { colMain.src = b.dataset.src; colMain.style.opacity = 1; }, env.reduced ? 0 : 200);
}));

/* ==========================================================================
   Magnetic buttons
   ========================================================================== */
if (env.fine && !env.reduced) {
  $$('.magnetic').forEach(el => {
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
      el.style.transform = `translate(${dx * 10}px, ${dy * 8}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  });
}

/* ==========================================================================
   Scroll-linked motion (GSAP ScrollTrigger)
   ========================================================================== */
let column = null, world = null;
function initScrollMotion() {
  const rail = $('#rail'), pathItems = $$('#path li');
  const lightPath = p => {
    if (rail) rail.style.transform = `scaleY(${p})`;
    pathItems.forEach((li, i) => li.classList.toggle('lit', i === 0 || p >= i / (pathItems.length - 1) - 0.02));
  };
  if (!hasGsap() || !window.ScrollTrigger || env.reduced) {
    lightPath(1);
    return;
  }
  // hero: model eases back and copy drifts as the page leaves the hero
  ScrollTrigger.create({
    trigger: '#hero', start: 'top top', end: 'bottom top', scrub: true,
    onUpdate: s => column?.setScroll(s.progress)
  });
  gsap.to('.hero-copy', { yPercent: -12, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom top', scrub: true } });
  // field study: the image opens out and settles as it crosses the viewport
  const media = $('#fieldMedia');
  ScrollTrigger.create({
    trigger: '#field', start: 'top bottom', end: 'bottom top', scrub: true,
    onUpdate: s => {
      const p = s.progress;
      media.style.setProperty('--clip', `${(clamp(1 - p * 2.6) * 7).toFixed(2)}%`);
      media.style.setProperty('--scale', (1.16 - p * 0.16).toFixed(4));
    }
  });
  // roadmap rail fills as you read down the stages
  ScrollTrigger.create({
    trigger: '#path', start: 'top 70%', end: 'bottom 60%', scrub: true,
    onUpdate: s => lightPath(s.progress)
  });
  // pillars and organism card get a light parallax
  gsap.utils.toArray('.pillar').forEach((el, i) => {
    gsap.fromTo(el, { y: 40 + i * 18 }, { y: 0, ease: 'none', scrollTrigger: { trigger: '.pillars', start: 'top bottom', end: 'center center', scrub: true } });
  });
  lightPath(0);
}

/* ==========================================================================
   World (intro + ambient) and the hero Column
   ========================================================================== */
async function loadWorld() {
  if (!env.webgl) return null;
  try {
    const mod = await import('./world.js');
    const w = mod.createWorld($('#world'), { mobile: env.mobile, reduced: env.reduced });
    w.INTRO = mod.INTRO_CAMERA_DURATION;
    return w;
  } catch (err) {
    console.warn('[AERIVA] 3D world unavailable:', err);
    html.classList.add('no-webgl');
    return null;
  }
}

function watchAmbient() {
  // render the living background only while a see-through section is on screen
  const seen = new Set();
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)));
    world?.setActive(seen.size > 0);
  });
  $$('.see-through').forEach(s => io.observe(s));
  let ticking = false;
  const update = () => {
    ticking = false;
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    world?.setScroll(scrollY / max);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();
}

async function startColumn() {
  const stage = $('.hero-stage');
  if (!env.webgl) { stage.classList.add('no-gl'); $('#modelNote').dataset.i18n = 'hero.noGl'; $('#modelNote').textContent = t('hero.noGl'); hideFinish(); return; }
  try {
    const mod = await import('./column.js');
    column = await mod.initColumn($('#columnCanvas'), { reduced: env.reduced, mobile: env.mobile });
    const pressed = $('[data-finish][aria-pressed="true"]');
    if (pressed) column.setFinish(pressed.dataset.finish);
  } catch (err) {
    console.warn('[AERIVA] Column model unavailable:', err);
    stage.classList.add('no-gl');
    $('#modelNote').dataset.i18n = 'hero.noGl'; $('#modelNote').textContent = t('hero.noGl');
    hideFinish();
  }
}
function hideFinish() { $('.finish-opts').hidden = true; $('.finish-label').hidden = true; }
$$('[data-finish]').forEach(b => b.addEventListener('click', () => {
  $$('[data-finish]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  column?.setFinish(b.dataset.finish);
}));

/* ---------------------------------------------------------------- intro */
function markIntroSeen() {
  try { sessionStorage.setItem('aeriva-intro', 'seen'); } catch { /* ignore */ }
  if (/[?&]intro=1/.test(location.search)) {
    const u = new URL(location.href); u.searchParams.delete('intro'); history.replaceState(null, '', u);
  }
}

function playIntro() {
  return new Promise(resolve => {
    const shade = $('#introShade'), bar = $('#introBar'), caps = $$('.intro-captions li');
    const reveal = $('#introReveal'), mark = $('.intro-mark'), letters = $$('.intro-word span'), line = $('.intro-line');
    const skipBtn = $('#introSkip');
    let finished = false, tl = null;

    const exit = () => {
      if (finished) return; finished = true;
      markIntroSeen();
      world?.toAmbient();
      html.classList.add('ambient', 'intro-leaving');
      html.classList.remove('intro-on');
      lenis?.start();
      setTimeout(() => html.classList.remove('intro-leaving'), 1300);
      removeEventListener('keydown', onKey);
      resolve();
    };
    const skip = () => {
      if (finished) return;
      tl?.kill();
      const done = () => { world?.setBlend(1); world?.setHero(0); exit(); };
      if (hasGsap()) gsap.to(shade, { opacity: 1, duration: 0.35, ease: 'power2.in', onComplete: done }); else done();
    };
    const onKey = e => { if (e.key === 'Escape') skip(); };
    addEventListener('keydown', onKey);
    skipBtn.addEventListener('click', skip, { once: true });
    $('.skip-link').addEventListener('click', skip, { once: true });

    if (!hasGsap()) { exit(); return; }

    // Without WebGL, keep a short typographic reveal so the brand moment still happens.
    if (!world) {
      tl = gsap.timeline({ onComplete: exit });
      tl.to(shade, { opacity: 0.35, duration: 0.8 }, 0)
        .set(reveal, { opacity: 1 }, 0.2)
        .fromTo(mark, { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 1, ease: 'power3.out' }, 0.2)
        .fromTo(letters, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.06, ease: 'power3.out' }, 0.4)
        .fromTo(line, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.8 }, 0.9)
        .to(bar, { scaleX: 1, duration: 2.8, ease: 'none' }, 0)
        .to({}, { duration: 0.6 });
      return;
    }

    const D = world.INTRO;          // camera journey length (s)
    const proxy = { t: 0, hero: 0, blend: 0 };
    world.startIntro();
    tl = gsap.timeline({ onComplete: exit });
    tl.to(shade, { opacity: 0, duration: 1.6, ease: 'power2.out' }, 0);
    tl.to(proxy, { t: D, duration: D, ease: 'none', onUpdate: () => world.setIntroTime(proxy.t) }, 0);
    tl.to(bar, { scaleX: 1, duration: D + 1.2, ease: 'none' }, 0);
    [[0.7, 2.6], [4.1, 5.5], [5.8, 7.1]].forEach(([a, b], i) => {
      if (!caps[i]) return;
      tl.to(caps[i], { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, a);
      tl.to(caps[i], { opacity: 0, y: -10, duration: 0.6, ease: 'power2.in' }, b);
    });
    tl.to(proxy, { hero: 1, duration: 1.4, ease: 'power2.inOut', onUpdate: () => world.setHero(proxy.hero) }, D - 1.6);
    tl.to(shade, { opacity: 0.5, duration: 1.2, ease: 'power2.inOut' }, D - 1.1);
    tl.set(reveal, { opacity: 1 }, D - 1.0);
    tl.fromTo(mark, { opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1, duration: 1.2, ease: 'power3.out' }, D - 1.0);
    tl.fromTo(letters, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 1, stagger: 0.07, ease: 'power3.out' }, D - 0.8);
    tl.fromTo(line, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power2.out' }, D - 0.2);
    tl.to(proxy, { blend: 1, duration: 2.6, ease: 'power2.inOut', onUpdate: () => world.setBlend(proxy.blend) }, D + 0.1);
    tl.to(proxy, { hero: 0, duration: 1.4, onUpdate: () => world.setHero(proxy.hero) }, D + 0.5);
    tl.to({}, { duration: 0.01 }, D + 1.2);
  });
}

$('#replayIntro').addEventListener('click', () => {
  try { sessionStorage.removeItem('aeriva-intro'); } catch { /* ignore */ }
  const u = new URL(location.href); u.hash = ''; u.searchParams.set('intro', '1');
  location.href = u.toString();
});

/* ==========================================================================
   Boot
   ========================================================================== */
async function boot() {
  splitAll();
  onChange(l => {
    splitAll();
    syncLangUI(l);
    renderFormMsg();
    requestAnimationFrame(placeInk);
    window.ScrollTrigger?.refresh();
  });

  // language first (fast, local JSON), then the heavy 3D in parallel
  const langReady = setLang(storedLang(), { persist: false }).catch(() => {});
  initScroll();

  let worldPromise = loadWorld();
  if (introRequested) {
    // Never hold the visitor hostage to a slow network: if the 3D world takes
    // longer than 3.5 s to come up, the typographic reveal runs instead.
    const timeout = new Promise(r => setTimeout(() => r('timeout'), 3500));
    const res = await Promise.race([worldPromise, timeout]);
    world = res === 'timeout' ? null : res;
    if (res === 'timeout') worldPromise.then(w => { if (w) { world = w; w.toAmbient({ immediate: true }); html.classList.add('ambient'); watchAmbient(); } });
    await langReady;
    await playIntro();
  } else {
    world = await worldPromise;
    await langReady;
    world?.toAmbient({ immediate: true });
    html.classList.add('ambient');
  }
  if (world) watchAmbient();
  initReveals();
  initScrollMotion();
  startColumn();
  if (location.hash && document.getElementById(location.hash.slice(1))) {
    requestAnimationFrame(() => scrollToTarget(location.hash.slice(1), { focus: false }));
  }
}
boot();
