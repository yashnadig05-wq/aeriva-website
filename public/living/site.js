// AERIVA — Living Air. Motion engine, hero scene and section behaviour.
// three.js and Lenis are the only external code (via the import map); everything else is here.

history.scrollRestoration = "manual";
window.scrollTo(0, 0);

const ASSET = "./assets/";
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COARSE = matchMedia("(hover: none) and (pointer: coarse)").matches;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------------- failures are visible ---------------- */
function fail(what) {
  let bar = $(".load-error");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "load-error";
    bar.setAttribute("role", "alert");
    bar.textContent = "Failed to load:";
    document.body.append(bar);
  }
  bar.textContent += " " + what;
}
function watchImage(img) {
  const check = () => { if (img.complete && img.naturalWidth === 0) fail(img.currentSrc || img.src); };
  img.addEventListener("error", check);
  if (img.complete) check();
}

/* ---------------- one rAF loop ---------------- */
const subs = new Set();
let rafId = 0;
function subscribe(cb, getRate = () => 0) {
  const s = { cb, getRate, last: 0 };
  subs.add(s);
  if (!rafId) rafId = requestAnimationFrame(loop);
  return () => subs.delete(s);
}
function loop(time) {
  rafId = 0;
  for (const s of [...subs]) {
    if (!subs.has(s)) continue;
    if (time - s.last > s.getRate()) {
      const dt = s.last ? time - s.last : 16;
      s.last = time;
      s.cb(time, dt);
    }
  }
  if (subs.size) rafId = requestAnimationFrame(loop);
}

/* Lenis rides the loop, registered first so every reader sees this frame's scroll. */
let lenis = null;
const lenisSlot = { cb: () => {}, getRate: () => 0, last: 0 };
subs.add(lenisSlot);
if (!REDUCED) {
  import("lenis")
    .then(({ default: Lenis }) => {
      lenis = new Lenis({ smoothWheel: true });
      lenisSlot.cb = (t) => lenis.raf(t);
    })
    .catch(() => fail("lenis (smooth scroll)"));
}

/* ---------------- the spring (react-spring's damped spring, mass 1) ---------------- */
const moving = new Set();
class Spring {
  constructor(value = 0, cfg = [170, 26], precision = 0.001) {
    this.x = value; this.v = 0; this.to = value;
    this.k = cfg[0]; this.c = cfg[1]; this.prec = precision; this.cb = null;
  }
  config(cfg) { this.k = cfg[0]; this.c = cfg[1]; return this; }
  set(to) { this.to = to; moving.add(this); if (!rafId) rafId = requestAnimationFrame(loop); return this; }
  jump(v) { this.x = this.to = v; this.v = 0; moving.delete(this); this.cb?.(v); }
  step(dt) {
    const n = Math.min(64, Math.max(1, Math.round(dt)));
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.x - this.to) - this.c * this.v;
      this.v += a / 1000;
      this.x += this.v / 1000;
    }
    if (Math.abs(this.v) < 0.01 && Math.abs(this.to - this.x) < this.prec) {
      this.x = this.to; this.v = 0; moving.delete(this);
    }
    this.cb?.(this.x);
  }
}
subscribe((t, dt) => { for (const s of [...moving]) s.step(dt); });

const cfgOf = (el, fallback = [90, 26]) =>
  el.dataset.cfg ? el.dataset.cfg.split(",").map(Number) : fallback;

/* ---------------- the text engine ---------------- */
function splitText(el) {
  const mode = el.dataset.split;
  const text = el.textContent.trim().replace(/\s+/g, " ");
  el.textContent = "";
  const sr = document.createElement("span");
  sr.className = "sr-only";
  sr.textContent = text;
  const wrap = document.createElement("span");
  wrap.className = "split";
  wrap.setAttribute("aria-hidden", "true");
  if (el.dataset.gap) wrap.style.columnGap = el.dataset.gap;
  const units = [];
  for (const word of text.split(" ")) {
    if (mode === "words") {
      const u = document.createElement("span");
      u.className = "u"; u.textContent = word;
      wrap.append(u); units.push(u);
    } else {
      const w = document.createElement("span");
      w.className = "w";
      for (const ch of word) {
        const u = document.createElement("span");
        u.className = "u"; u.textContent = ch;
        w.append(u); units.push(u);
      }
      wrap.append(w);
    }
  }
  el.append(sr, wrap);
  return units;
}

/* ---------------- gates and animated units ---------------- */
const DY = { word: "0.35em", letter: "0.3em", name: "0.3em", rise: "0.75rem", "rise-lg": "1.25rem", "rise-sm": "0.5rem", item: "0.75rem" };
function renderUnit(u, p) {
  const s = u.el.style;
  switch (u.kind) {
    case "fade": s.opacity = p; break;
    case "rule": s.opacity = p; s.transform = `scaleX(${p})`; break;
    case "scalex": s.transform = `scaleX(${p})`; break;
    case "settle": s.opacity = 1 - 0.6 * p; break;
    default: s.opacity = p; s.transform = p >= 1 ? "" : `translateY(calc(${1 - p} * ${DY[u.kind] || "0.75rem"}))`;
  }
}
const gates = new Map();
function gateFor(el) {
  const g = el.closest("[data-gate]");
  let G = gates.get(g);
  if (!G) { G = { el: g, units: [], open: false }; gates.set(g, G); }
  return G;
}
function addUnit(el, kind, delay, cfg) {
  const G = gateFor(el);
  const u = { el, kind, delay, spring: new Spring(0, cfg), timer: 0 };
  u.spring.cb = (p) => renderUnit(u, p);
  renderUnit(u, 0);
  G.units.push(u);
  if (G.open) openUnit(u);
  return u;
}
function openUnit(u) {
  clearTimeout(u.timer);
  if (REDUCED) { u.spring.jump(1); return; }
  u.timer = setTimeout(() => u.spring.set(1), u.delay);
}
function openGate(G) {
  if (!G || G.open) return;
  G.open = true;
  for (const u of G.units) openUnit(u);
}
function closeGate(G) {
  if (!G.open) return;
  G.open = false;
  for (const u of G.units) { clearTimeout(u.timer); u.spring.set(0); }
}
function registerAnimations(root = document) {
  for (const el of $$("[data-split]", root)) {
    if (el.dataset.done) continue;
    el.dataset.done = "1";
    const kind = el.dataset.split === "words" ? "word" : "letter";
    const delay = +(el.dataset.delay || 0);
    const stagger = +(el.dataset.stagger || (kind === "word" ? 110 : 26));
    const cfg = cfgOf(el, kind === "word" ? [90, 26] : [200, 24]);
    splitText(el).forEach((u, i) => addUnit(u, el.dataset.kind || kind, delay + i * stagger, cfg));
  }
  for (const el of $$("[data-anim]", root)) {
    if (el.dataset.done) continue;
    el.dataset.done = "1";
    addUnit(el, el.dataset.anim, +(el.dataset.delay || 0), cfgOf(el));
  }
}
function watchGates() {
  for (const G of gates.values()) {
    if (!G.el || G.watched || G.el.dataset.gate !== "view") continue;
    G.watched = true;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) openGate(G);
      else if (e.boundingClientRect.top > 0) closeGate(G); // forward: below the fold reverses, above holds
    }, { rootMargin: G.el.dataset.margin || "0px 0px -10% 0px" });
    io.observe(G.el);
  }
}

/* ---------------- scroll triggers ---------------- */
function progressOf(el, start, end) {
  const bb = el.getBoundingClientRect();
  const vh = innerHeight;
  const P = {
    "top top": bb.top, "center top": bb.top + bb.height / 2, "bottom top": bb.bottom,
    "top bottom": bb.top - vh, "center bottom": bb.top + bb.height / 2 - vh, "bottom bottom": bb.bottom - vh,
    "top center": bb.top - vh / 2, "center center": bb.top + bb.height / 2 - vh / 2, "bottom center": bb.bottom - vh / 2,
  };
  const s = P[start], e = P[end];
  const len = Math.abs(s - e) || 1;
  return clamp01(1 - (s + len) / len);
}
const scrubs = [];
function addParallax(el) {
  const root = el.parentElement.closest("[data-par-root]") || el.closest("section");
  const from = el.dataset.parFrom, to = el.dataset.parTo;
  const pct = from.endsWith("%");
  scrubs.push({
    el, root, pct,
    from: parseFloat(from), to: parseFloat(to),
    start: el.dataset.parStart || "top bottom", end: el.dataset.parEnd || "bottom top", last: null,
  });
}
subscribe(() => {
  const vh = innerHeight;
  for (const s of scrubs) {
    const r = s.root.getBoundingClientRect();
    if (r.bottom < -vh * 0.5 || r.top > vh * 1.5) continue;
    const p = progressOf(s.root, s.start, s.end);
    const v = s.from + (s.to - s.from) * p;
    if (s.last !== null && Math.abs(v - s.last) < 0.01) continue;
    s.last = v;
    s.el.style.top = s.pct ? `${v}%` : `calc(${v.toFixed(3)} * var(--u))`;
  }
}, () => 10);

/* ---------------- the sticky stack ---------------- */
function initStack() {
  const layers = $$("[data-layer]");
  const all = $$(".stack > .layer");
  const pinned = layers.map((layer) => ({
    inner: $(".layer-inner", layer), shade: $(".shade", layer), next: all[all.indexOf(layer) + 1],
  }));
  const phone = matchMedia("(max-width: 639px)");
  let queued = false;
  const apply = () => {
    queued = false;
    const view = innerHeight || 1;
    const shrink = phone.matches ? 0 : 0.1;
    for (const { inner, shade, next } of pinned) {
      const p = Math.min(1, Math.max(0, 1 - next.getBoundingClientRect().top / view));
      inner.style.transform = p > 0 && shrink > 0 ? `scale(${1 - shrink * p})` : "";
      inner.style.willChange = p > 0 && shrink > 0 ? "transform" : "";
      shade.style.opacity = `${0.55 * p}`;
      inner.style.visibility = p >= 1 ? "hidden" : "visible";
    }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(apply); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  apply();
}

/* ---------------- palette helpers ---------------- */
function readToken(token) {
  const probe = document.createElement("span");
  probe.style.cssText = `position:absolute;visibility:hidden;color:var(${token})`;
  document.body.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}
function rgbOf(token) {
  const m = readToken(token).match(/[\d.]+/g).map(Number);
  return [m[0], m[1], m[2], m[3] ?? 1];
}
const mixRgb = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
const rgba = ([r, g, b], a = 1) => `rgb(${r} ${g} ${b} / ${a})`;

/* ---------------- in-view helper (plus ten frames after it leaves) ---------------- */
function inViewFlag(el, margin = "0px") {
  const state = { on: false, tail: 0 };
  new IntersectionObserver(([e]) => { state.on = e.isIntersecting; if (!state.on) state.tail = 10; }, { rootMargin: margin }).observe(el);
  state.active = () => state.on || state.tail-- > 0;
  return state;
}

/* ---------------- chequered seams ---------------- */
function initChequers() {
  const CELL = 24, SOLID_UNTIL = 0.16, LIFT = 2, ACCENT_SHARE = 0.06;
  const noise = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  for (const canvas of $$("canvas[data-chequer]")) {
    const ctx = canvas.getContext("2d");
    const spring = new Spring(0, [140, 30]);
    let w = 0, h = 0;
    const surface = readToken(canvas.dataset.chequer === "light" ? "--background" : "--surface-black");
    const accent = readToken(canvas.dataset.chequer === "light" ? "--accent-deep" : "--accent");
    const render = (progress) => {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (cw !== w || ch !== h) { w = cw; h = ch; canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL), lift = progress * LIFT;
      for (let y = 0; y < rows; y++) {
        const depth = y / Math.max(1, rows - 1) + lift;
        if (depth > 1) break;
        const solid = depth <= SOLID_UNTIL;
        const fade = clamp01(1 - (depth - SOLID_UNTIL) / (1 - SOLID_UNTIL));
        if (!solid && fade <= 0) break;
        for (let x = 0; x < cols; x++) {
          if (!solid) {
            if ((x + y) % 2 !== 0) continue;
            if (noise(x, y) > fade) continue;
          }
          ctx.fillStyle = !solid && noise(x + 101, y + 57) < ACCENT_SHARE ? accent : surface;
          ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }
    };
    spring.cb = render;
    const view = inViewFlag(canvas);
    subscribe(() => {
      if (!view.active()) return;
      const p = progressOf(canvas, "top bottom", "top top");
      if (p !== spring.to) spring.set(p);
    }, () => 10);
    addEventListener("resize", () => render(spring.x));
    render(0);
  }
}

/* ======================================================================
   1 · HERO — loading veil + WebGL scene
   ====================================================================== */
const heroSection = $("[data-hero]");
const heroGate = gateFor(heroSection);
let heroScene = null;

function initVeil() {
  const veil = $(".veil");
  const fill = $(".veil-fill", veil), meter = $(".veil-meter-fill", veil), content = $(".veil-content", veil), name = $(".veil-name", veil);
  const meterTrack = $(".veil-meter", veil);
  const progress = new Spring(0, [10, 30]);
  progress.cb = (p) => { fill.style.transform = `scaleY(${p})`; meter.style.transform = `scaleX(${p})`; };
  progress.set(0.7);
  const nameS = new Spring(0, [110, 26]);
  nameS.cb = (v) => { name.style.opacity = v; name.style.transform = `translateY(${(1 - v) * 0.6}rem)`; };
  setTimeout(() => nameS.set(1), 260);
  let done = false;
  return function ready() {
    if (done) return;
    done = true;
    progress.config([170, 26]).set(1);
    veil.style.pointerEvents = "none";
    veil.setAttribute("aria-label", "Loaded");
    const clear = new Spring(1, [140, 26]);
    clear.cb = (v) => { content.style.opacity = v; content.style.transform = `translateY(${(1 - v) * -0.75}rem)`; meterTrack.style.opacity = v; };
    clear.set(0);
    setTimeout(() => {
      const lift = new Spring(1, [70, 24]);
      lift.cb = (v) => { veil.style.opacity = v; };
      lift.set(0);
      openGate(heroGate);
      heroScene?.beginRise();
      const t0 = performance.now();
      const poll = () => {
        if (parseFloat(getComputedStyle(veil).opacity) <= 0.004 || performance.now() - t0 > 3000) { veil.remove(); return; }
        requestAnimationFrame(poll);
      };
      poll();
    }, 430 + 240);
  };
}

function getSceneTier() {
  const coarse = matchMedia("(hover: none) and (pointer: coarse)").matches;
  const width = innerWidth;
  const name = width < 768 || (coarse && width < 1024) ? "mobile" : coarse || width < 1280 ? "tablet" : "desktop";
  const mobile = name === "mobile";
  const nav = navigator;
  const saver = Boolean(nav.connection?.saveData) || (nav.deviceMemory ?? 8) <= 2;
  return {
    name, mobile, coarsePointer: coarse, reducedMotion: REDUCED,
    maxDpr: mobile ? 1 : name === "tablet" ? 1.25 : 1.5,
    frameInterval: name === "desktop" ? 0 : 1000 / 60 - 2,
    pointerEnabled: !coarse && !REDUCED,
    antialias: name === "desktop",
    trailSamples: mobile ? 28 : name === "tablet" ? 44 : 64,
    reveal: !mobile,
    freeze: REDUCED || (mobile && saver),
  };
}

const CAMERA_FOV = 35, CAMERA_Y = 0.1;
const visibleWorldHeight = (z) => 2 * z * Math.tan((CAMERA_FOV * Math.PI) / 360);
function fitSubjectToBox(params, box, canvasHeight) {
  if (canvasHeight <= 0 || box.height <= 0) return { subjectScale: params.subjectScale, subjectY: params.subjectY };
  const ratio = box.height / canvasHeight;
  const world = visibleWorldHeight(params.cameraZ);
  const centreShift = canvasHeight / 2 - (box.top + box.height / 2);
  return {
    subjectScale: params.subjectScale * ratio,
    subjectY: CAMERA_Y + (params.subjectY - CAMERA_Y) * ratio + (centreShift * world) / canvasHeight,
  };
}

const DEFAULT_PARAMS = {
  cameraZ: 6.5, subjectScale: 0.92, subjectX: 0, subjectY: 0.16, subjectParallax: 0.03,
  riseDistance: 200, riseDuration: 2, relight: 0.42,
  ampX: 2.5, ampY: 4.2,
  trailRadius: 0.46, trailIdleScale: 0.28, trailTaper: 1.9, trailTaperIdle: 1.6, trailTaperFast: 1.25, trailLength: 0.64,
  revealThreshold: 0.08, revealEdge: 0.005, revealWarp: 1.29, revealWarpScale: 2.9, revealSpeed: 1.25,
  pointerLerp: 0.17, pacePeak: 0.029, paceAttack: 0.09, paceRelease: 0.205, paceThreshold: 0.06, paceRamp: 0.15,
  wavePeriod: 3.1, waveStagger: 1.2, waveOpacity: 0.55, waveWidth: 0.15,
  bgLineScale: 3.8, bgLineCount: 2.5, bgLineThickness: 1.4, bgLineOpacity: 0.85, bgWaveAmount: 0.37, bgWaveSpeed: 1.66,
  bgRevealOpacity: 1,
  introDuration: 4, burnStart: 0.14, burnSoftness: 0.02, burnGlow: 1.6,
  autoSweepAmount: 0, autoSweepPeriod: 5, autoSweepStroke: 0.45, sweepRadius: 0.46,
};
const PRODUCT_H = 3.35;
const PRODUCT_ASPECT = 487 / 1076;
const STATIC_POSE = { x: 0.3, y: 0.1 };
const AUTO_SWEEP_PATH = [{ x: -0.85, y: -0.62 }, { x: 0.78, y: -0.2 }, { x: -0.7, y: 0.2 }, { x: 0.82, y: 0.6 }];

const revealGLSL = (N) => /* glsl */ `
  uniform vec2 uTrail[${N}];
  uniform vec2 uTrailMin; uniform vec2 uTrailMax;
  uniform float uPace, uAspect, uRadius, uIdleScale, uTaper, uTaperIdle, uTaperFast, uLength;
  uniform float uGateStart, uGateWidth, uWarpScale, uTime, uEdge, uThreshold, uWarp;
  uniform sampler2D uNoise;
  float revealSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    return length(pa - ba * h);
  }
  float revealTrail(vec2 ndc) {
    float gate = smoothstep(uGateStart, uGateStart + uGateWidth, uPace);
    if (gate <= 0.0) return 0.0;
    vec2 bounded = vec2(ndc.x * uAspect, ndc.y);
    if (any(lessThan(bounded, uTrailMin)) || any(greaterThan(bounded, uTrailMax))) return 0.0;
    vec2 point = bounded;
    if (uWarp > 0.001) {
      vec2 nuv = ndc * 0.5 + 0.5;
      float nx = texture2D(uNoise, nuv * uWarpScale + vec2(uTime * 0.07, uTime * 0.05)).r;
      float ny = texture2D(uNoise, nuv * uWarpScale * 1.4 - vec2(uTime * 0.06, uTime * 0.09)).r;
      point += (vec2(nx, ny) - 0.5) * uWarp * 0.22;
    }
    float radius = uRadius * mix(uIdleScale, 1.0, uPace);
    float taper = uTaper * mix(uTaperIdle, uTaperFast, uPace);
    float span = max(uLength * float(${N} - 1), 1.0);
    float ceiling = uThreshold + uEdge;
    float trail = 0.0;
    for (int i = 0; i < ${N} - 1; i++) {
      if (float(i) >= span) break;
      float weight = pow(1.0 - float(i) / span, taper);
      if (weight <= trail) break;
      vec2 a = vec2(uTrail[i].x * uAspect, uTrail[i].y);
      vec2 b = vec2(uTrail[i + 1].x * uAspect, uTrail[i + 1].y);
      float r = radius * weight;
      trail = max(trail, weight * smoothstep(r, r * 0.35, revealSegment(point, a, b)));
      if (trail >= ceiling) break;
    }
    return smoothstep(uThreshold - uEdge, uThreshold + uEdge, trail) * gate;
  }
`;

const productVertex = /* glsl */ `
  varying vec2 vUv; varying vec4 vClip;
  void main() {
    vUv = uv;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vClip = clip; gl_Position = clip;
  }
`;
const productFragment = (N) => /* glsl */ `
  varying vec2 vUv; varying vec4 vClip;
  uniform sampler2D uMap; uniform vec2 uTexel; uniform vec2 uParallax; uniform float uRelight;
  uniform vec3 uAccent; uniform vec3 uInk;
  uniform float uIntro, uBurnStart, uBurnSoft, uBurnGlow, uClock, uScanMix;
  uniform float uPeriod, uStagger, uWaveOpacity, uWidth;
  ${revealGLSL(N)}
  float lumAt(vec2 u) { return dot(texture2D(uMap, u).rgb, vec3(0.299, 0.587, 0.114)); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.004) discard;
    float l = dot(tex.rgb, vec3(0.299, 0.587, 0.114));

    // Relight toward the cursor off normals derived from the photograph's own shading.
    vec3 n = normalize(vec3(
      (lumAt(vUv - vec2(uTexel.x, 0.0)) - lumAt(vUv + vec2(uTexel.x, 0.0))) * 3.0,
      (lumAt(vUv - vec2(0.0, uTexel.y)) - lumAt(vUv + vec2(0.0, uTexel.y))) * 3.0, 1.0));
    float lambert = max(dot(n, normalize(vec3(uParallax * 1.6, 1.0))), 0.0) - 0.72;
    vec3 photo = clamp(tex.rgb * (1.0 + lambert * uRelight), 0.0, 1.0);

    // The living scan: the shell goes dark, its edges draw in algae light,
    // and the culture inside breathes and bubbles.
    float green = smoothstep(0.03, 0.16, tex.g - max(tex.r, tex.b));
    float edge = smoothstep(0.012, 0.08, fwidth(l));
    vec3 scan = uInk + uAccent * edge * 0.85;
    float breathe = 0.55 + 0.45 * sin(uClock * 1.4 - vUv.y * 14.0);
    scan += uAccent * green * breathe * 0.9;
    vec2 g = vec2(vUv.x * 34.0, vUv.y * 64.0 - uClock * 2.4);
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    vec2 off = vec2(hash(id + 3.1) - 0.5, hash(id + 7.7) - 0.5) * 0.5;
    float bubble = smoothstep(0.17, 0.07, length(f - off)) * step(0.7, hash(id));
    scan += vec3(0.85, 1.0, 0.8) * bubble * green;
    scan *= 0.9 + 0.1 * sin(gl_FragCoord.y * 2.2);

    vec2 ndc = vClip.xy / vClip.w;
    float burnFront = smoothstep(uBurnStart, 1.0, uIntro);
    float burnNoise = texture2D(uNoise, ndc * 0.5 + 0.5).r;
    float burnAt = mix(1.0 - (ndc.y * 0.5 + 0.5), burnNoise, 0.45);
    float intact = smoothstep(burnFront - uBurnSoft, burnFront + uBurnSoft, burnAt);

    float mask = max(revealTrail(ndc) * uScanMix, intact);
    vec3 col = mix(photo, scan, mask);
    col += uAccent * 4.0 * intact * (1.0 - intact) * uBurnGlow;

    // The scan wave: a band crown-to-base every period, drawn in the edges only.
    float wave = 0.0;
    float start = 1.0 + uWidth * 3.0, travel = 1.0 + uWidth * 6.0;
    for (int i = 0; i < 6; i++) {
      float age = mod(uClock, uStagger) + float(i) * uStagger;
      if (age > uPeriod) break;
      float c = start - (age / uPeriod) * travel;
      float d = (vUv.y - c) / uWidth;
      wave = max(wave, exp(-d * d));
    }
    col += uAccent * edge * wave * uWaveOpacity * (1.0 - mask) * burnFront;

    gl_FragColor = vec4(col, tex.a);
    #include <colorspace_fragment>
  }
`;
const backdropVertex = /* glsl */ `
  varying vec4 vClip;
  void main() { vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vClip = clip; gl_Position = clip; }
`;
const backdropFragment = (N) => /* glsl */ `
  varying vec4 vClip;
  uniform vec3 uBackground, uLineColor, uRevealColor, uRevealColorAlt;
  uniform float uLineScale, uLineCount, uLineThickness, uLineOpacity, uWaveAmount, uWaveSpeed, uRevealOpacity, uClock, uScanMix;
  ${revealGLSL(N)}
  float field(vec2 p, float t) {
    float f = sin(p.x * 1.00 + t * 0.60) * 0.50;
    f += sin(p.y * 0.85 - t * 0.45) * 0.45;
    f += sin((p.x + p.y) * 0.65 + t * 0.35) * 0.35;
    f += sin((p.x - p.y) * 0.95 - t * 0.55) * 0.25;
    return f * 0.5 + 0.5;
  }
  void main() {
    vec2 ndc = vClip.xy / vClip.w;
    vec2 p = vec2(ndc.x * uAspect, ndc.y) * uLineScale;
    float t = uClock * uWaveSpeed;
    vec2 q = p;
    q.x += sin(p.y * 0.8 + t * 0.7) * uWaveAmount;
    q.y += cos(p.x * 0.7 - t * 0.6) * uWaveAmount;
    float scaled = field(q, t) * uLineCount;
    float w = max(fwidth(scaled) * uLineThickness, 1e-5);
    float line = 1.0 - smoothstep(0.0, w, abs(fract(scaled) - 0.5));
    vec3 color = mix(uBackground, uLineColor, line * uLineOpacity);
    float parity = mod(floor(scaled + 0.5), 2.0);
    vec3 shade = mix(uRevealColor, uRevealColorAlt, parity);
    if (uRevealOpacity > 0.001) color = mix(color, shade, revealTrail(ndc) * uRevealOpacity * uScanMix);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

function makeNoiseTexture(THREE) {
  const S = 256, G = 32;
  const grid = new Float32Array(G * G).map(() => Math.random());
  const data = new Uint8Array(S * S * 4);
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0, amp = 0.6, norm = 0;
    for (const oct of [1, 2]) {
      const fx = (x / S) * G * oct / 2, fy = (y / S) * G * oct / 2;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
      const at = (i, j) => grid[(((j % G) + G) % G) * G + (((i % G) + G) % G)];
      const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
      v += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
      norm += amp; amp *= 0.5;
    }
    const n = Math.round((v / norm) * 255), i = (y * S + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = n; data[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, S, S);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

class HeroScene {
  constructor(THREE, canvas) {
    this.T = THREE;
    this.tier = getSceneTier();
    this.N = this.tier.trailSamples;
    this.params = { ...DEFAULT_PARAMS };
    this.pointer = { x: 0, y: 0 }; this.smoothed = { x: 0, y: 0 }; this.last = { x: 0, y: 0 };
    this.pointerSeen = false; this.tilt = 0; this.yaw = 0; this.pace = 0;
    this.ready = false; this.readyAt = null; this.intro = 0;
    this.riseStarted = false; this.riseAt = null; this.settled = false; this.start = null;
    this.sweepCycle = 0; this.vw = 1; this.vh = 1; this.aspect = 1;
    this.trail = Array.from({ length: this.N }, () => new THREE.Vector2(STATIC_POSE.x, -STATIC_POSE.y));
    this.onReady = null;

    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: false, antialias: this.tier.antialias, stencil: false,
      powerPreference: this.tier.mobile ? "default" : "high-performance" });
    this.renderer.setClearColor(new THREE.Color(readToken("--background")));
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.tier.maxDpr));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 50);
    this.camera.position.set(0, CAMERA_Y, this.params.cameraZ);
    this.subject = new THREE.Group();
    this.scene.add(this.subject);
    if (!this.tier.pointerEnabled) this.parkPointer();
  }

  parkPointer() {
    this.pointer = { ...STATIC_POSE }; this.smoothed = { ...STATIC_POSE }; this.last = { ...STATIC_POSE };
    this.tilt = this.params.ampX * STATIC_POSE.y * Math.PI / 180;
    this.yaw = this.params.ampY * STATIC_POSE.x * Math.PI / 180;
    this.pointerSeen = false;
  }
  retune() {
    const fresh = getSceneTier();
    const prev = this.tier;
    this.tier = { ...fresh, antialias: prev.antialias, trailSamples: prev.trailSamples };
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.tier.maxDpr));
    if (!this.tier.pointerEnabled) this.parkPointer();
    else if (!prev.pointerEnabled) this.pointerSeen = false;
    if (!this.tier.freeze) this.settled = false;
    return this.tier;
  }
  beginRise() { this.riseStarted = true; }
  setPointer(x, y) {
    this.pointer.x = x; this.pointer.y = y;
    if (!this.pointerSeen) {
      this.pointerSeen = true;
      this.smoothed = { x, y }; this.last = { x, y };
      for (const s of this.trail) s.set(x, -y);
    }
  }
  setParams(p) { Object.assign(this.params, p); this.settled = false; }
  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.vw = Math.max(1, w); this.vh = Math.max(1, h); this.aspect = this.vw / this.vh;
    this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix();
  }

  async load() {
    const T = this.T;
    const url = ASSET + "product-cut.webp";
    const map = await new T.TextureLoader().loadAsync(url).catch(() => { throw new Error(url); });
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    const noise = makeNoiseTexture(T);
    const N = this.N;
    this.reveal = {
      uTrail: { value: this.trail }, uTrailMin: { value: new T.Vector2(-1e3, -1e3) }, uTrailMax: { value: new T.Vector2(1e3, 1e3) },
      uPace: { value: 0 }, uAspect: { value: 1 }, uRadius: { value: 0.46 }, uIdleScale: { value: 0.28 }, uTaper: { value: 1.9 },
      uTaperIdle: { value: 1.6 }, uTaperFast: { value: 1.25 }, uLength: { value: 0.64 }, uGateStart: { value: 0.06 }, uGateWidth: { value: 0.15 },
      uWarpScale: { value: 2.9 }, uTime: { value: 0 }, uEdge: { value: 0.005 }, uThreshold: { value: 0.08 }, uWarp: { value: 1.29 },
      uNoise: { value: noise }, uClock: { value: 0 }, uScanMix: { value: 1 },
    };
    const accent = new T.Color(readToken("--accent"));
    this.productMat = new T.ShaderMaterial({
      vertexShader: productVertex, fragmentShader: productFragment(N), transparent: true, depthWrite: false,
      uniforms: {
        ...this.reveal, uMap: { value: map }, uTexel: { value: new T.Vector2(1.5 / 487, 1.5 / 1076) },
        uParallax: { value: new T.Vector2() }, uRelight: { value: this.params.relight },
        uAccent: { value: accent }, uInk: { value: new T.Color("#0b120d") },
        uIntro: { value: 0 }, uBurnStart: { value: 0.14 }, uBurnSoft: { value: 0.02 }, uBurnGlow: { value: 1.6 },
        uPeriod: { value: 3.1 }, uStagger: { value: 1.2 }, uWaveOpacity: { value: 0.55 }, uWidth: { value: 0.15 },
      },
    });
    this.product = new T.Mesh(new T.PlaneGeometry(PRODUCT_H * PRODUCT_ASPECT, PRODUCT_H), this.productMat);
    this.product.renderOrder = 1;
    this.subject.add(this.product);

    this.backdropMat = new T.ShaderMaterial({
      vertexShader: backdropVertex, fragmentShader: backdropFragment(N), depthWrite: false,
      uniforms: {
        ...this.reveal,
        uBackground: { value: new T.Color(readToken("--background")) },
        uLineColor: { value: new T.Color(readToken("--surface-soft")) },
        uRevealColor: { value: new T.Color("#7f9a63") }, uRevealColorAlt: { value: new T.Color("#5f7d48") },
        uLineScale: { value: 3.8 }, uLineCount: { value: 2.5 }, uLineThickness: { value: 1.4 }, uLineOpacity: { value: 0.85 },
        uWaveAmount: { value: 0.37 }, uWaveSpeed: { value: 1.66 }, uRevealOpacity: { value: 1 },
      },
    });
    this.backdrop = new T.Mesh(new T.PlaneGeometry(1, 1), this.backdropMat);
    this.backdrop.position.z = -3;
    this.backdrop.renderOrder = -1;
    this.scene.add(this.backdrop);

    this.renderer.initTexture(map);
    this.renderer.initTexture(noise);
    await this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.ready = true;
    this.onReady?.();
  }

  burnProgress() {
    const span = Math.max(1 - this.params.burnStart, 1e-4);
    const x = clamp01((this.intro - this.params.burnStart) / span);
    return x * x * (3 - 2 * x);
  }
  riseOffset(t) {
    const p = this.params;
    if (this.tier.freeze || p.riseDistance === 0) return 0;
    let remaining = 1;
    if (this.riseStarted) {
      if (this.riseAt === null) this.riseAt = t;
      const u = Math.min(1, (t - this.riseAt) / p.riseDuration);
      remaining = (1 - u) * (1 - u);
    }
    if (remaining <= 0) return 0;
    return remaining * p.riseDistance * (visibleWorldHeight(p.cameraZ) / this.vh);
  }
  narrowFit() {
    if (this.vw >= 1440 || this.aspect < 1.2) return 1;
    return Math.max(0.9, Math.min(1, this.aspect / 1.778));
  }

  update(time) {
    if (!this.ready || this.settled) return;
    if (this.start === null) this.start = time;
    const t = (time - this.start) / 1000;
    const p = this.params;
    if (this.tier.freeze && this.intro >= 1) this.settled = true;

    if (this.readyAt === null) this.readyAt = t;
    this.intro = this.tier.freeze ? 1 : Math.min(1, (t - this.readyAt) / p.introDuration);

    // The idle sweep — a cursor for screens without one.
    const sweeping = p.autoSweepAmount > 0 && !this.tier.pointerEnabled && !this.tier.freeze && this.intro >= 1;
    if (sweeping) {
      const cycle = t % p.autoSweepPeriod;
      if (cycle < this.sweepCycle) {
        const s0 = AUTO_SWEEP_PATH[0];
        this.pointer = { x: s0.x * p.autoSweepAmount, y: s0.y * p.autoSweepAmount };
        this.smoothed = { ...this.pointer }; this.last = { ...this.pointer };
        for (const s of this.trail) s.set(this.pointer.x, -this.pointer.y);
      }
      this.sweepCycle = cycle;
      const leg = Math.floor(cycle / p.autoSweepStroke);
      if (leg < AUTO_SWEEP_PATH.length - 1) {
        const local = Math.min(1, (cycle - leg * p.autoSweepStroke) / p.autoSweepStroke);
        const e = 1 - (1 - local) * (1 - local);
        const a = AUTO_SWEEP_PATH[leg], b = AUTO_SWEEP_PATH[leg + 1];
        this.pointer.x = (a.x + (b.x - a.x) * e) * p.autoSweepAmount;
        this.pointer.y = (a.y + (b.y - a.y) * e) * p.autoSweepAmount;
      }
    }

    this.smoothed.x += (this.pointer.x - this.smoothed.x) * p.pointerLerp;
    this.smoothed.y += (this.pointer.y - this.smoothed.y) * p.pointerLerp;

    this.camera.position.z = p.cameraZ;
    this.subject.scale.setScalar(p.subjectScale * this.narrowFit());
    this.subject.position.x = p.subjectX + this.smoothed.x * p.subjectParallax;
    this.subject.position.y = p.subjectY - this.smoothed.y * p.subjectParallax - this.riseOffset(t);

    const D = Math.PI / 180;
    this.tilt += (p.ampX * D * this.smoothed.y - this.tilt) * p.pointerLerp;
    this.yaw += (p.ampY * D * this.smoothed.x - this.yaw) * p.pointerLerp;
    this.product.rotation.x = this.tilt;
    this.product.rotation.y = this.yaw;

    const step = Math.hypot(this.smoothed.x - this.last.x, this.smoothed.y - this.last.y);
    if (this.tier.pointerEnabled || sweeping) {
      const target = Math.min(1, step / p.pacePeak);
      this.pace += (target - this.pace) * (target > this.pace ? p.paceAttack : p.paceRelease);
    } else this.pace = 0;
    this.last.x = this.smoothed.x; this.last.y = this.smoothed.y;

    const oldest = this.trail.pop();
    oldest.set(this.smoothed.x, -this.smoothed.y);
    this.trail.unshift(oldest);

    const r = this.reveal;
    r.uAspect.value = this.aspect;
    r.uPace.value = this.pace;
    r.uTime.value = t * p.revealSpeed;
    r.uClock.value = t;
    r.uRadius.value = sweeping ? p.sweepRadius : p.trailRadius;
    r.uScanMix.value = this.tier.reveal ? 1 : 0;
    const active = Math.min(this.N, Math.ceil(p.trailLength * (this.N - 1)) + 1);
    const margin = r.uRadius.value + p.revealWarp * 0.22 + 0.05;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < active; i++) {
      const s = this.trail[i], x = s.x * this.aspect;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (s.y < y0) y0 = s.y; if (s.y > y1) y1 = s.y;
    }
    r.uTrailMin.value.set(x0 - margin, y0 - margin);
    r.uTrailMax.value.set(x1 + margin, y1 + margin);

    const u = this.productMat.uniforms;
    u.uParallax.value.set(this.smoothed.x, -this.smoothed.y);
    u.uIntro.value = this.intro;
    u.uRelight.value = p.relight;
    u.uWaveOpacity.value = p.waveOpacity * this.burnProgress();

    const dist = this.camera.position.z - this.backdrop.position.z;
    const h = 2 * dist * Math.tan((CAMERA_FOV * Math.PI) / 360) * 1.06;
    this.backdrop.scale.set(h * this.aspect, h, 1);
    this.backdropMat.uniforms.uRevealOpacity.value = p.bgRevealOpacity;

    this.renderer.render(this.scene, this.camera);
  }
}

async function initHero(veilReady) {
  const section = heroSection;
  const canvas = $(".hero-canvas", section);
  const box = $("[data-fit]", section);
  const fallback = (why) => {
    if (why) fail(why);
    section.classList.add("no-gl");
    veilReady();
  };
  let THREE;
  try { THREE = await import("three"); } catch { return fallback("three.js"); }
  let scene;
  try { scene = new HeroScene(THREE, canvas); } catch { return fallback(); }
  heroScene = scene;

  const applyFit = () => {
    const params = { ...DEFAULT_PARAMS };
    if (box.offsetParent !== null) {
      const s = section.getBoundingClientRect(), b = box.getBoundingClientRect();
      Object.assign(params, fitSubjectToBox(params, { top: b.top - s.top, height: b.height }, canvas.clientHeight));
    }
    if (matchMedia("(max-width: 1023px)").matches) params.bgRevealOpacity = 0;
    if (matchMedia("(hover: none)").matches) params.autoSweepAmount = 0.76;
    if (matchMedia("(max-width: 639px)").matches) Object.assign(params, { sweepRadius: 0.95, autoSweepAmount: 0.55 });
    if (!scene.tier.reveal) params.autoSweepAmount = 0;
    scene.setParams(params);
  };
  let lastW = 0, lastH = 0, queued = false;
  const onPointer = (e) => scene.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  let bound = false;
  const bindPointer = () => {
    if (scene.tier.pointerEnabled && !bound) { addEventListener("pointermove", onPointer, { passive: true }); bound = true; }
    if (!scene.tier.pointerEnabled && bound) { removeEventListener("pointermove", onPointer); bound = false; }
  };
  const resize = () => {
    queued = false;
    const w = section.clientWidth, h = section.clientHeight;
    const coarse = matchMedia("(hover: none) and (pointer: coarse)").matches;
    if (w === lastW && (coarse ? lastH !== 0 : h === lastH)) return;
    const widthChanged = w !== lastW;
    lastW = w; lastH = h;
    scene.resize(w, h);
    if (widthChanged) { scene.retune(); bindPointer(); }
    applyFit();
  };
  new ResizeObserver(() => { if (!queued) { queued = true; requestAnimationFrame(resize); } }).observe(section);
  resize();
  bindPointer();
  matchMedia("(hover: none) and (pointer: coarse)").addEventListener("change", () => { scene.retune(); bindPointer(); applyFit(); });

  subscribe((time) => {
    if (document.hidden || scrollY > innerHeight * 1.15) return;
    scene.update(time);
  }, () => scene.tier.frameInterval);

  scene.onReady = veilReady;
  try { await scene.load(); }
  catch (e) {
    heroScene = null;
    fallback(e?.message?.startsWith(".") ? e.message : ASSET + "product-cut.webp");
  }
}

/* ---------------- menu sheet ---------------- */
function initMenu() {
  const burger = $(".burger");
  const links = $$(".mast-nav a").map((a) => [a.textContent, a.getAttribute("href")]).concat([["Reserve", "#reserve"]]);
  let sheet = null, opacity = null, lastFocus = null;
  const close = () => {
    if (!sheet) return;
    const s = sheet; sheet = null;
    opacity.set(0);
    setTimeout(() => s.remove(), 400);
    document.documentElement.classList.remove("locked");
    lenis?.start();
    burger.setAttribute("aria-expanded", "false");
    lastFocus?.focus();
  };
  const open = () => {
    if (sheet) return;
    lastFocus = document.activeElement;
    sheet = document.createElement("div");
    sheet.className = "sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", "Menu");
    sheet.innerHTML = `<div class="sheet-top"><a class="logo" href="#"><svg class="logo-mark" aria-hidden="true"><use href="#logo-mark"/></svg><span class="logo-word">AERIVA</span></a>
      <button class="sheet-close" type="button" aria-label="Close menu"><span></span><span></span></button></div>
      <nav aria-label="Menu"><ul>${links.map(([t, h]) => `<li><a href="${h}">${t}</a></li>`).join("")}</ul></nav>`;
    document.body.append(sheet);
    opacity = new Spring(0, [190, 26]);
    const s = sheet;
    opacity.cb = (v) => { s.style.opacity = v; };
    opacity.set(1);
    $$("li", sheet).forEach((li, i) => {
      const sp = new Spring(0, [170, 24]);
      sp.cb = (v) => { li.style.opacity = v; li.style.transform = `translateY(${(1 - v) * 0.75}rem)`; };
      sp.cb(0);
      setTimeout(() => sp.set(1), 120 + i * 55);
    });
    sheet.addEventListener("click", (e) => { if (e.target.closest("a, .sheet-close")) close(); });
    document.documentElement.classList.add("locked");
    lenis?.stop();
    burger.setAttribute("aria-expanded", "true");
    $(".sheet-close", sheet).focus();
  };
  burger.addEventListener("click", open);
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  matchMedia("(min-width: 1280px)").addEventListener("change", (m) => { if (m.matches) close(); });
}

/* ======================================================================
   2 · THE AIR SO FAR — the system map
   ====================================================================== */
function initSeason() {
  const sec = $("[data-season]");
  const frame = $(".stage-frame", sec), stage = $(".stage", sec), svg = $(".map", sec);
  const dotsCv = $(".dots", sec), traceCv = $(".trace", sec);
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, parent = svg) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    parent.append(n);
    return n;
  };

  // The breath cycle: one closed loop, resampled to a fixed 3-unit step, clockwise from the intake.
  const STEP = 3;
  const PATH = (() => {
    const cx = 880, cy = 392, dense = [];
    for (let i = 0; i <= 6000; i++) {
      const a = 2.35 + (i / 6000) * Math.PI * 2;
      dense.push([
        cx + 300 * Math.cos(a) + 64 * Math.cos(2 * a + 0.6) + 26 * Math.sin(3 * a + 1.1) + 12 * Math.cos(5 * a),
        cy + 188 * Math.sin(a) + 44 * Math.sin(2 * a + 0.3) - 24 * Math.cos(3 * a + 0.4) + 9 * Math.sin(5 * a + 1),
      ]);
    }
    const out = [dense[0]];
    let carry = 0;
    for (let i = 1; i < dense.length; i++) {
      const [ax, ay] = dense[i - 1], [bx, by] = dense[i];
      const seg = Math.hypot(bx - ax, by - ay);
      let d = STEP - carry;
      while (d <= seg) { const r = d / seg; out.push([ax + (bx - ax) * r, ay + (by - ay) * r]); d += STEP; }
      carry = seg - (d - STEP);
    }
    out.push(dense[0]);
    return out;
  })();
  const CUM = [0];
  for (let i = 1; i < PATH.length; i++) CUM.push(CUM[i - 1] + Math.hypot(PATH[i][0] - PATH[i - 1][0], PATH[i][1] - PATH[i - 1][1]));
  const TOTAL = CUM[CUM.length - 1];
  const TIME_AT = (() => {
    const n = PATH.length, turn = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) {
      const [ax, ay] = PATH[i - 1], [bx, by] = PATH[i], [cx, cy] = PATH[i + 1];
      const ux = bx - ax, uy = by - ay, vx = cx - bx, vy = cy - by;
      const len = (Math.hypot(ux, uy) || 1) * (Math.hypot(vx, vy) || 1);
      turn[i] = Math.acos(Math.min(1, Math.max(-1, (ux * vx + uy * vy) / len)));
    }
    const sm = turn.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) { s += turn[j]; k++; } return s / k; });
    const acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + (CUM[i] - CUM[i - 1]) * (1 + 9 * sm[i] * 6));
    return acc.map((v) => v / acc[n - 1]);
  })();
  const distanceAtTime = (time) => {
    if (time <= 0) return 0;
    if (time >= 1) return TOTAL;
    let lo = 0, hi = TIME_AT.length - 1;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (TIME_AT[mid] <= time) lo = mid; else hi = mid; }
    const r = (time - TIME_AT[lo]) / (TIME_AT[hi] - TIME_AT[lo] || 1);
    return CUM[lo] + (CUM[hi] - CUM[lo]) * r;
  };
  const pointAt = (d) => {
    let i = 1;
    while (i < CUM.length - 1 && CUM[i] < d) i++;
    const a = PATH[i - 1], b = PATH[i], r = (d - CUM[i - 1]) / (CUM[i] - CUM[i - 1] || 1);
    return { x: a[0] + (b[0] - a[0]) * r, y: a[1] + (b[1] - a[1]) * r, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
  };
  const trailUpTo = (distance) => {
    const out = [];
    for (let i = 0; i < PATH.length; i++) {
      if (CUM[i] <= distance) { out.push(PATH[i]); continue; }
      const a = PATH[i - 1], b = PATH[i], r = (distance - CUM[i - 1]) / (CUM[i] - CUM[i - 1]);
      out.push([a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]);
      break;
    }
    return out;
  };
  const xs = PATH.map((p) => p[0]), ys = PATH.map((p) => p[1]);
  const TRACK_BOX = { x: Math.min(...xs) - 46, y: Math.min(...ys) - 46 };
  TRACK_BOX.w = Math.max(...xs) + 46 - TRACK_BOX.x;
  TRACK_BOX.h = Math.max(...ys) + 46 - TRACK_BOX.y;
  const MARKERS = [
    { f: 0.13, label: "01 intake" }, { f: 0.37, label: "02 capture" },
    { f: 0.61, label: "03 photosynthesis" }, { f: 0.85, label: "04 release" },
  ].map((m) => ({ ...m, d: TOTAL * m.f, ...pointAt(TOTAL * m.f) }));

  // ---- the map SVG
  const HUB = { x: 880, y: 392 };
  const grid = el("g", { id: "grid" });
  const axes = [430, 880, 1330].map((x) => el("line", { class: "axis", x1: x, y1: -4000, x2: x, y2: 4800 }, grid));
  axes.push(el("line", { class: "axis", x1: -4000, y1: HUB.y, x2: 5440, y2: HUB.y }, grid));
  el("circle", { class: "ring", cx: HUB.x, cy: HUB.y, r: 40, "stroke-width": 1.7 }, grid);
  el("circle", { class: "ring ghost", cx: HUB.x, cy: HUB.y, r: 200 }, grid);
  el("circle", { class: "ring ghost", cx: HUB.x, cy: HUB.y, r: 249 }, grid);
  const ping = el("circle", { class: "ping", cx: HUB.x, cy: HUB.y, r: 6, opacity: 0 }, grid);
  for (const [x, y] of [[36.7, 45], [1389, 45], [36.7, 525], [1389, 525], [36.7, 757], [649, 757], [778, 757]])
    el("rect", { class: "tick", x: x - 4.7, y: y - 4.7, width: 9.4, height: 9.4 }, grid);
  el("circle", { class: "tick", cx: HUB.x, cy: HUB.y, r: 6 }, grid);
  const d = "M" + PATH.filter((_, i) => i % 2 === 0).map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L") + "Z";
  el("path", { class: "track", d });
  const lap = el("path", { class: "lap", d, "stroke-dasharray": `${TOTAL} ${TOTAL + 60}`, "stroke-dashoffset": TOTAL });
  const marks = el("g", { id: "markers" });
  for (const m of MARKERS) {
    el("polygon", { class: "turn", points: "7.7,0 -3.85,6.66 -3.85,-6.66", transform: `translate(${m.x.toFixed(1)} ${m.y.toFixed(1)}) rotate(${m.angle.toFixed(1)})` }, marks);
    const out = m.y < HUB.y ? -18 : 26;
    el("text", { class: "label", x: m.x.toFixed(1), y: (m.y + out).toFixed(1), "text-anchor": "middle" }, marks).textContent = m.label;
  }
  const start = pointAt(0);
  const flag = el("g", { transform: `translate(${start.x.toFixed(1)} ${start.y.toFixed(1)}) rotate(${(start.angle + 90).toFixed(1)})` }, marks);
  for (const [x, y] of [[-8, -4], [0, -4], [8, -4], [-4, 4], [4, 4]])
    el("path", { class: "flag", d: `M${x} ${y - 3.4}L${x + 3.4} ${y}L${x} ${y + 3.4}L${x - 3.4} ${y}Z` }, flag);

  // ---- palette
  const accent = rgbOf("--accent"), white = [255, 255, 255];
  const bright = mixRgb(accent, white, 0.55);
  const dotColor = readToken("--map-dot");

  // ---- the trace canvas
  const tctx = traceCv.getContext("2d");
  let heat = 1, lapT = 0;
  const LINE = 3.6, GLOW = 10, HEAD = 120;
  const strokePts = (pts, from = 0) => {
    tctx.beginPath();
    tctx.moveTo(pts[from][0], pts[from][1]);
    for (let i = from + 1; i < pts.length; i++) tctx.lineTo(pts[i][0], pts[i][1]);
    tctx.stroke();
  };
  const renderTrace = () => {
    const sc = traceCv.width / 1440;
    tctx.setTransform(sc, 0, 0, sc, 0, 0);
    tctx.clearRect(0, 0, 1440, 800);
    const dist = distanceAtTime(lapT);
    lap.setAttribute("stroke-dashoffset", (TOTAL - dist).toFixed(1));
    const pts = trailUpTo(dist);
    if (pts.length > 1) {
      tctx.lineCap = "round"; tctx.lineJoin = "round";
      tctx.save(); tctx.globalCompositeOperation = "lighter";
      tctx.strokeStyle = rgba(accent, 0.05); tctx.lineWidth = GLOW; strokePts(pts);
      tctx.strokeStyle = rgba(accent, 0.1); tctx.lineWidth = GLOW * 0.45; strokePts(pts);
      tctx.restore();
      const head = Math.max(2, Math.round(HEAD / STEP)), from = Math.max(0, pts.length - head), tip = pts[pts.length - 1];
      const hot = tctx.createLinearGradient(pts[from][0], pts[from][1], tip[0], tip[1]);
      hot.addColorStop(0, rgba(accent, 0)); hot.addColorStop(0.45, rgba(accent, 0.9)); hot.addColorStop(1, rgba(mixRgb(accent, bright, heat), 1));
      tctx.strokeStyle = hot; tctx.lineWidth = LINE; strokePts(pts, from);
      const coreFrom = Math.max(0, pts.length - Math.round(head * 0.42));
      if (pts.length - coreFrom > 1) {
        const core = tctx.createLinearGradient(pts[coreFrom][0], pts[coreFrom][1], tip[0], tip[1]);
        core.addColorStop(0, rgba(bright, 0)); core.addColorStop(1, rgba(white, 0.95 * heat));
        tctx.strokeStyle = core; tctx.lineWidth = LINE * 0.38; strokePts(pts, coreFrom);
      }
      tctx.save(); tctx.globalCompositeOperation = "lighter";
      const sp = tctx.createRadialGradient(tip[0], tip[1], 0, tip[0], tip[1], LINE * 2.6);
      sp.addColorStop(0, rgba(white, 0.85 * heat)); sp.addColorStop(0.35, rgba(bright, 0.4 * heat)); sp.addColorStop(1, rgba(accent, 0));
      tctx.fillStyle = sp; tctx.beginPath(); tctx.arc(tip[0], tip[1], LINE * 2.6, 0, Math.PI * 2); tctx.fill();
      tctx.restore();
    }
    for (const m of MARKERS) {
      if (dist < m.d) continue;
      const age = Math.min(1, (dist - m.d) / 50), radius = 7 + (1 - age) * 8;
      const g = tctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, radius);
      g.addColorStop(0, rgba(bright, 0.5 + 0.45 * (1 - age))); g.addColorStop(0.45, rgba(accent, 0.32)); g.addColorStop(1, rgba(accent, 0));
      tctx.save(); tctx.globalCompositeOperation = "lighter"; tctx.fillStyle = g;
      tctx.beginPath(); tctx.arc(m.x, m.y, radius, 0, Math.PI * 2); tctx.fill(); tctx.restore();
      if (age < 1) {
        tctx.strokeStyle = rgba(bright, (1 - age) * 0.6); tctx.lineWidth = 1;
        tctx.beginPath(); tctx.arc(m.x, m.y, 5 + age * 11, 0, Math.PI * 2); tctx.stroke();
      }
    }
  };

  // ---- the halftone: a colony field on a lattice
  const LAT = { px: 7.2, py: 7.1, ox: 4, oy: 6 };
  const COLS = Math.floor((1440 - LAT.ox) / LAT.px) + 1, ROWS = Math.floor((800 - LAT.oy) / LAT.py) + 1;
  const DOT_R = 1.05;
  const cell = new Int32Array(COLS * ROWS).fill(-1);
  const dx = [], dy = [], dc = [], dr = [];
  const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
    const x = LAT.ox + i * LAT.px, y = LAT.oy + j * LAT.py;
    let f = Math.sin(x * 0.0062 + 1.3) * 0.5 + Math.sin(y * 0.0105 - 0.4) * 0.45 + Math.sin((x + y) * 0.0047 + 2) * 0.35 + Math.sin((x - y) * 0.0081 - 1) * 0.25;
    f += Math.sin(x * 0.021 + y * 0.013) * 0.12;
    if (f < 0.32 || hash(i, j) > 0.93) continue;
    cell[j * COLS + i] = dx.length;
    dx.push(x); dy.push(y); dc.push(i); dr.push(j);
  }
  const COUNT = dx.length;
  const level = new Float32Array(COUNT), active = new Int32Array(COUNT), inList = new Uint8Array(COUNT);
  let activeCount = 0;
  const dctx = dotsCv.getContext("2d");
  const baked = document.createElement("canvas");
  const MAX_RATIO = COARSE ? 1 : 2;
  const bake = () => {
    baked.width = dotsCv.width; baked.height = dotsCv.height;
    const b = baked.getContext("2d"), sc = baked.width / 1440;
    b.setTransform(sc, 0, 0, sc, 0, 0);
    b.fillStyle = dotColor; b.beginPath();
    for (let i = 0; i < COUNT; i++) { b.moveTo(dx[i] + DOT_R, dy[i]); b.arc(dx[i], dy[i], DOT_R, 0, Math.PI * 2); }
    b.fill();
    drawDots();
  };
  const THRESH = 0.34, RETICLE_OPEN = 236, RETICLE_SETTLE = 506, RETICLE_CORE = 30, RETICLE_ARM = 0.82, FADE = 0.9;
  const pointer = { x: 0, y: 0, heat: 0 }, target = { x: 0, y: 0, on: false };
  let spread = 0, lastT = 0, dirty = true;
  const approach = (a, b, dt, tau) => b + (a - b) * Math.exp(-dt / tau);
  const add = (i, v) => {
    if (v <= 0.02) return;
    if (v > level[i]) level[i] = v;
    if (!inList[i]) { inList[i] = 1; active[activeCount++] = i; }
  };
  const lightPoint = (sx, sy, heatV, reach) => {
    const i0 = Math.max(0, Math.floor((sx - reach - LAT.ox) / LAT.px)), i1 = Math.min(COLS - 1, Math.ceil((sx + reach - LAT.ox) / LAT.px));
    const j0 = Math.max(0, Math.floor((sy - reach - LAT.oy) / LAT.py)), j1 = Math.min(ROWS - 1, Math.ceil((sy + reach - LAT.oy) / LAT.py));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = cell[j * COLS + i];
      if (k < 0) continue;
      const t = Math.hypot(dx[k] - sx, dy[k] - sy) / reach;
      if (t < 1) add(k, (1 - t) * (1 - t) * heatV);
    }
  };
  const lightReticle = () => {
    if (pointer.heat <= 0.01) return;
    const ci = Math.round((pointer.x - LAT.ox) / LAT.px), cj = Math.round((pointer.y - LAT.oy) / LAT.py);
    const arm = RETICLE_ARM * pointer.heat, reach = RETICLE_OPEN * spread;
    if (reach > 1 && cj >= 0 && cj < ROWS) {
      const span = Math.ceil(reach / LAT.px);
      for (let i = Math.max(0, ci - span); i <= Math.min(COLS - 1, ci + span); i++) {
        const k = cell[cj * COLS + i];
        if (k >= 0) add(k, (1 - Math.abs(dx[k] - pointer.x) / reach) * arm);
      }
    }
    if (reach > 1 && ci >= 0 && ci < COLS) {
      const span = Math.ceil(reach / LAT.py);
      for (let j = Math.max(0, cj - span); j <= Math.min(ROWS - 1, cj + span); j++) {
        const k = cell[j * COLS + ci];
        if (k >= 0) add(k, (1 - Math.abs(dy[k] - pointer.y) / reach) * arm);
      }
    }
    lightPoint(pointer.x, pointer.y, pointer.heat, RETICLE_CORE);
  };
  function drawDots() {
    if (!dotsCv.width) return;
    const sc = dotsCv.width / 1440;
    dctx.setTransform(1, 0, 0, 1, 0, 0);
    dctx.clearRect(0, 0, dotsCv.width, dotsCv.height);
    dctx.drawImage(baked, 0, 0);
    dctx.setTransform(sc, 0, 0, sc, 0, 0);
    let drew = 0;
    const box = DOT_R * 2 + 1;
    for (let k = 0; k < activeCount; k++) {
      const i = active[k];
      if (level[i] < THRESH) continue;
      dctx.clearRect(dx[i] - DOT_R - 0.5, dy[i] - DOT_R - 0.5, box, box);
      drew++;
    }
    if (!drew) return;
    for (let k = 0; k < activeCount; k++) {
      const i = active[k], v = level[i];
      if (v < THRESH || (dc[i] + dr[i]) & 1) continue;
      const t = Math.min(1, (v - THRESH) / (1 - THRESH));
      const side = LAT.px * (0.7 + 0.3 * t);
      dctx.fillStyle = rgba(v > 0.8 ? white : v > 0.5 ? bright : mixRgb(accent, bright, v));
      dctx.fillRect(dx[i] - side / 2, dy[i] - side / 2, side, side);
    }
  }
  const dotsFrame = (now) => {
    const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
    lastT = now;
    const wanted = target.on ? 0.95 : 0;
    if (pointer.heat <= 0.001 && wanted > 0) { pointer.x = target.x; pointer.y = target.y; }
    else if (dt > 0) {
      const px = pointer.x, py = pointer.y;
      pointer.x = approach(px, target.x, dt, 0.07);
      pointer.y = approach(py, target.y, dt, 0.07);
      const speed = Math.hypot(pointer.x - px, pointer.y - py) / dt;
      const ws = Math.max(0, 1 - speed / RETICLE_SETTLE);
      spread = approach(spread, ws, dt, ws > spread ? 0.38 : 0.09);
    }
    pointer.heat = approach(pointer.heat, wanted, dt, wanted > pointer.heat ? 0.14 : 0.3);
    if (pointer.heat < 0.005) { pointer.heat = 0; spread = 0; }
    const decay = Math.exp(-dt / Math.max(0.05, FADE / 3));
    let w = 0;
    for (let k = 0; k < activeCount; k++) {
      const i = active[k], v = level[i] * decay;
      if (v > 0.02) { level[i] = v; active[w++] = i; } else { level[i] = 0; inList[i] = 0; }
    }
    const before = activeCount;
    activeCount = w;
    lightReticle();
    if (activeCount === 0 && before === 0 && !dirty) return;
    dirty = false;
    drawDots();
  };

  // ---- fit
  const fit = () => {
    const w = frame.clientWidth, h = frame.clientHeight;
    let s, tx, ty;
    if (innerWidth >= 1024) { s = Math.max(w / 1440, h / 800); tx = (w - 1440 * s) / 2; ty = (h - 800 * s) / 2; }
    else { s = w / TRACK_BOX.w; tx = -TRACK_BOX.x * s; ty = h * 0.55 - (TRACK_BOX.y + TRACK_BOX.h / 2) * s; }
    stage.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    const ratio = Math.min(devicePixelRatio || 1, MAX_RATIO);
    for (const c of [dotsCv, traceCv]) { c.width = Math.round(1440 * s * ratio); c.height = Math.round(800 * s * ratio); }
    dirty = true;
    bake();
    renderTrace();
  };
  fit();
  addEventListener("resize", fit);

  // ---- the lap: one six-second pass, then the head cools, then the reticle arms
  let armed = false;
  const ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const startLap = () => {
    if (REDUCED) { lapT = 1; heat = 0; renderTrace(); armed = true; return; }
    const t0 = performance.now();
    const stop = subscribe((now) => {
      const u = Math.min(1, (now - t0) / 6000);
      lapT = ease(u);
      renderTrace();
      if (u >= 1) {
        stop();
        const c0 = performance.now();
        const stopCool = subscribe((n2) => {
          const v = Math.min(1, (n2 - c0) / 800);
          heat = 1 - (1 - Math.pow(1 - v, 3));
          renderTrace();
          if (v >= 1) { stopCool(); armed = true; }
        });
      }
    });
  };
  const lapIO = new IntersectionObserver(([e]) => { if (e.isIntersecting) { lapIO.disconnect(); startLap(); } }, { threshold: 0.35 });
  lapIO.observe(frame);

  // ---- pointer (mouse only)
  if (!matchMedia("(hover: none)").matches && !REDUCED) {
    addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const r = sec.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const c = dotsCv.getBoundingClientRect();
      target.x = ((e.clientX - c.left) / c.width) * 1440;
      target.y = ((e.clientY - c.top) / c.height) * 800;
      target.on = inside && armed;
    }, { passive: true });
    document.addEventListener("pointerleave", () => { target.on = false; });
    addEventListener("blur", () => { target.on = false; });
  }

  // ---- loops while in view: halftone, grid crawl, ping, globe
  const view = inViewFlag(sec);
  const meridian = $(".meridian", sec);
  subscribe((now) => {
    if (!view.active()) { lastT = 0; return; }
    if (!REDUCED) {
      const off = ((now % 7000) / 7000) * 11.5;
      for (const a of axes) a.setAttribute("stroke-dashoffset", off.toFixed(2));
      const v = (now % 4200) / 4200, e = 1 - (1 - v) * (1 - v);
      ping.setAttribute("r", (6 + e * 48).toFixed(2));
      ping.setAttribute("opacity", (0.4 * (1 - e) ** 2).toFixed(3));
      const turn = ((now % 10000) / 10000) * Math.PI * 2;
      meridian.setAttribute("rx", Math.max(0.5, Math.abs(Math.cos(turn)) * 18).toFixed(2));
    }
    dotsFrame(now);
  });
}

/* ======================================================================
   3 · FROM LAB TO LIVING ROOM — the timeline
   ====================================================================== */
const TIMELINE = [
  { year: "2019", frame: "centre", img: "chamber.webp", pos: "50% 40%", lead: "One flask, one question.", rest: "Could a living culture clean a room's air better than a fan and a filter? It began with a single flask of chlorella.", w: 240, alt: "Microalgae glowing inside a glass chamber" },
  { year: "2020", frame: "side", align: "right", img: "crown.webp", pos: "50% 26%", alt: "The solar crown seen from above" },
  { year: "2021", frame: "centre", img: "side.webp", pos: "50% 46%", lead: "The first sealed colony.", rest: "A closed photobioreactor kept the culture alive indoors for ninety days — no sunlight, no top-ups.", w: 272, alt: "The chamber in profile" },
  { year: "2022", frame: "side", align: "left", img: "front.webp", pos: "50% 14%", alt: "The brass intake ring and vents" },
  { year: "2024", frame: "centre", img: "crown.webp", pos: "50% 30%", lead: "The solar crown.", rest: "A photovoltaic cap made the system self-powered: daylight on the crown becomes light inside the chamber.", w: 278, alt: "Photovoltaic cap with its brass rim" },
  { year: "2025", frame: "side", align: "right", img: "front-3.webp", pos: "50% 62%", alt: "The AERIVA wordmark on the cream shell" },
  { year: "2026", frame: "centre", img: "front.webp", pos: "50% 48%", lead: "Living air, at home.", rest: "AERIVA Model_01 ships — a purifier that takes in carbon dioxide and gives back oxygen, quietly, all day.", w: 284, alt: "AERIVA Model_01, front view" },
];
const PLATE_OUTLINE = "M13.6168 0.497469H697.378C700.858 0.497469 704.195 1.38786 706.655 2.97277C709.115 4.55769 710.498 6.70729 710.498 8.94869V411.208C710.498 413.449 709.115 415.599 706.655 417.183C704.195 418.768 700.858 419.659 697.378 419.659H460.249C454.073 419.659 447.976 420.555 442.411 422.281C436.847 424.008 431.958 426.519 428.107 429.63L399.246 452.95C395.559 455.928 390.878 458.333 385.55 459.986C380.223 461.639 374.385 462.497 368.472 462.497H13.6168C10.1373 462.497 6.80038 461.607 4.34003 460.022C1.87968 458.437 0.497469 456.288 0.497469 454.046V8.94869C0.497469 6.70729 1.87968 4.55769 4.34003 2.97277C6.80038 1.38786 10.1373 0.497469 13.6168 0.497469Z";

function buildTimeline() {
  const rows = $("[data-tl-rows]");
  rows.innerHTML = TIMELINE.map((e) => {
    const travel = e.frame === "side" ? 60 : 20;
    const copy = e.lead
      ? `<div class="tl-layer" data-par data-par-from="110" data-par-to="-110"><div class="tl-copy-pos" style="--cw: calc(${e.w} * var(--u))"><p class="tl-copy" data-anim="rise" data-delay="220" data-cfg="110,26"><b>${e.lead}</b>${e.rest}</p></div></div>`
      : "";
    return `<div class="tl-row" data-frame="${e.frame}" ${e.align ? `data-align="${e.align}"` : ""} data-par-root data-gate="view" data-margin="0% 0% -25% 0%">
      <div class="tl-layer" data-par data-par-from="${travel}" data-par-to="${-travel}">
        <div class="tl-plate" data-par-root>
          <div class="tl-fill"><div class="tl-slot" data-par data-par-start="top bottom" data-par-end="top center" data-par-from="-10%" data-par-to="0%">
            <img src="${ASSET}${e.img}" alt="${e.alt}" loading="lazy" decoding="async" style="object-position:${e.pos}" crossorigin="anonymous"></div></div>
          <svg class="tl-outline" viewBox="0 0 710.995 462.995" preserveAspectRatio="none" aria-hidden="true"><path d="${PLATE_OUTLINE}"/></svg>
        </div>
        <div class="tl-year" ${e.frame === "centre" ? 'data-anim="settle" data-delay="2304" data-cfg="32,26"' : ""}><span data-split="letters" data-stagger="26" data-cfg="190,24">${e.year}</span></div>
      </div>
      ${copy}
    </div>`;
  }).join("");
}

function initRail() {
  const sec = $(".tl"), rail = $(".tl-rail", sec), prog = $(".rail-progress", rail), mark = $(".rail-mark", rail);
  const rows = $$(".tl-row", sec);
  const spring = new Spring(0, [140, 30]);
  const restPx = () => {
    const last = rows[rows.length - 1];
    const u = sec.clientWidth / 1440;
    return last.getBoundingClientRect().top - rail.getBoundingClientRect().top + last.offsetHeight / 2 - 50 * u;
  };
  spring.cb = (p) => {
    const rest = restPx(), run = Math.max(0, p * rest);
    prog.style.height = `${run}px`;
    mark.style.transform = `translate(-50%, -50%) translateY(${run}px) rotate(${(p * 1800).toFixed(1)}deg)`;
  };
  const view = inViewFlag(sec);
  subscribe(() => {
    if (!view.active() || rail.offsetParent === null) return;
    const p = progressOf(rail, "top center", "bottom bottom");
    if (p !== spring.to) spring.set(p);
  }, () => 10);
}

/* ======================================================================
   4 · FIELD NOTES — contours, stats, calendar
   ====================================================================== */
function initContours() {
  const LINE_SCALE = 3.8, LINE_COUNT = 2.5, WAVE_AMOUNT = 0.37, WAVE_SPEED = 1.66, LINE_OPACITY = 0.85, CELLS = 96;
  const field = (x, y, t) => {
    let f = Math.sin(x + t * 0.6) * 0.5;
    f += Math.sin(y * 0.85 - t * 0.45) * 0.45;
    f += Math.sin((x + y) * 0.65 + t * 0.35) * 0.35;
    f += Math.sin((x - y) * 0.95 - t * 0.55) * 0.25;
    return f * 0.5 + 0.5;
  };
  for (const canvas of $$("canvas[data-contour]")) {
    const ctx = canvas.getContext("2d");
    const colour = readToken(canvas.dataset.contour);
    const t0 = performance.now();
    const view = inViewFlag(canvas);
    let values = null;
    const draw = (now) => {
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const t = ((REDUCED ? 0 : now - t0) / 1000) * WAVE_SPEED;
      const cols = width >= height ? CELLS : Math.max(8, Math.round((CELLS * width) / height));
      const rows = Math.max(8, Math.round((cols * height) / width));
      const stepX = width / cols, stepY = height / rows, aspect = width / height;
      const size = (cols + 1) * (rows + 1);
      if (!values || values.length !== size) values = new Float32Array(size);
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const nx = ((i / cols) * 2 - 1) * aspect * LINE_SCALE, ny = ((j / rows) * 2 - 1) * LINE_SCALE;
        const qx = nx + Math.sin(ny * 0.8 + t * 0.7) * WAVE_AMOUNT, qy = ny + Math.cos(nx * 0.7 - t * 0.6) * WAVE_AMOUNT;
        values[j * (cols + 1) + i] = field(qx, qy, t) * LINE_COUNT;
      }
      ctx.strokeStyle = colour; ctx.lineWidth = 1; ctx.globalAlpha = LINE_OPACITY; ctx.beginPath();
      const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
      for (let level = 0.5; level < LINE_COUNT; level += 1)
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          const a = values[j * (cols + 1) + i], b = values[j * (cols + 1) + i + 1];
          const c = values[(j + 1) * (cols + 1) + i + 1], d = values[(j + 1) * (cols + 1) + i];
          const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
          if (idx === 0 || idx === 15) continue;
          const x0 = i * stepX, y0 = j * stepY;
          const top = [x0 + stepX * ((level - a) / (b - a)), y0];
          const right = [x0 + stepX, y0 + stepY * ((level - b) / (c - b))];
          const bottom = [x0 + stepX * ((level - d) / (c - d)), y0 + stepY];
          const left = [x0, y0 + stepY * ((level - a) / (d - a))];
          switch (idx) {
            case 1: case 14: seg(left, bottom); break;
            case 2: case 13: seg(bottom, right); break;
            case 3: case 12: seg(left, right); break;
            case 4: case 11: seg(top, right); break;
            case 6: case 9: seg(top, bottom); break;
            case 7: case 8: seg(left, top); break;
            case 5: seg(left, top); seg(bottom, right); break;
            case 10: seg(left, bottom); seg(top, right); break;
          }
        }
      ctx.stroke(); ctx.globalAlpha = 1;
    };
    subscribe((now) => { if (view.active()) draw(now); }, () => (REDUCED ? 1e9 : 24));
    requestAnimationFrame((n) => draw(n));
  }
}

const ICONS = {
  leaf: '<path d="M4 27C4 13 13 4 27 4c0 14-9 23-23 23ZM4 27 17 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  wave: '<path d="M3 11c4-4 8 4 12 0s8 4 13 0M3 18c4-4 8 4 12 0s8 4 13 0M3 25c4-4 8 4 12 0s8 4 13 0" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  sun: '<circle cx="15.5" cy="15.5" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M15.5 2v4M15.5 25v4M2 15.5h4M25 15.5h4M5.9 5.9l2.8 2.8M22.3 22.3l2.8 2.8M5.9 25.1l2.8-2.8M22.3 8.7l2.8-2.8" stroke="currentColor" stroke-width="1.6"/>',
  cycle: '<path d="M26 15.5A10.5 10.5 0 1 1 22.4 7.6M22.5 2.5v5.2h-5.2" fill="none" stroke="currentColor" stroke-width="1.6"/>',
};
function buildLabStats() {
  const rows = [["leaf", "pm2.5 filtered", "97%"], ["wave", "fan noise", "24db"], ["sun", "grid power", "0w"], ["cycle", "culture life", "12mo"]];
  $("[data-lab-stats]").innerHTML = rows.map(([ic, label, fig], i) => `
    ${i ? `<div class="ls-rule" data-anim="scalex" data-delay="${460 + i * 90}" data-cfg="90,26"></div>` : ""}
    <div class="ls-row" data-anim="rise-sm" data-delay="${500 + i * 90}" data-cfg="90,26">
      <svg class="ls-ic" viewBox="0 0 31 31" aria-hidden="true">${ICONS[ic]}</svg>
      <div class="ls-txt"><span class="ls-label">${label}</span><span class="ls-fig" data-split="letters" data-delay="${580 + i * 90}" data-stagger="24" data-cfg="200,24">${fig}</span></div>
    </div>`).join("");
}

const CALENDAR = [
  { round: "batch 01", name: "founders", date: "sep 2026", x: 347, w: 100, mark: "sold" },
  { round: "batch 02", name: "studio", date: "dec 2026", x: 511, w: 100, mark: "sold" },
  { round: "batch 03", name: "model_01", date: "mar 2027", x: 675, w: 100, mark: "live" },
  { round: "batch 04", name: "model_01", date: "jun 2027", x: 839, w: 114, mark: "ring" },
  { round: "batch 05", name: "office", date: "sep 2027", x: 1017, w: 76, mark: "ring" },
];
const LINKS = [{ x: 416, w: 126 }, { x: 580, w: 128 }, { x: 743, w: 136 }, { x: 914, w: 124 }];
function buildCalendar() {
  const cal = $("[data-cal]");
  const spread = (x) => `calc(50% + ${x - 720} * var(--u) * var(--s))`;
  let html = LINKS.map((l, i) => `<div class="cal-link" data-dir="${i < 2 ? 1 : -1}" data-anim="scalex" data-delay="${560 + i * 90}" data-cfg="90,26"
    style="left:${spread(l.x)};width:calc(${l.w} * var(--u))"></div>`).join("");
  html += CALENDAR.map((c, i) => `
    <div class="cal-card ${c.mark === "live" ? "live" : ""} ${i < 2 ? "early" : ""}" style="left:calc(${spread(c.x + c.w / 2)} - ${c.w / 2} * var(--u));width:var(--cal-card-w, calc(${c.w} * var(--u)))"
      data-anim="rise-sm" data-delay="${560 + i * 90}" data-cfg="90,26">
      <span class="cal-round">${c.round}</span>
      <span class="cal-name" data-anim="name" data-delay="${670 + i * 90}" data-cfg="190,24">${c.name}</span>
      <span class="cal-date">${c.date}</span>
    </div>
    <div class="cal-mark" style="left:${spread(c.x + c.w / 2)}" data-anim="fade" data-delay="${620 + i * 90}">
      ${c.mark === "sold" ? "sold"
        : c.mark === "live" ? `<svg viewBox="0 0 11 11" aria-label="Reserving now" role="img"><circle class="pulse" cx="5.5" cy="5.5" r="5.5" opacity="0"/><circle class="live" cx="5.5" cy="5.5" r="5.5"/></svg>`
        : `<svg viewBox="0 0 11 11" aria-hidden="true"><circle class="ring" cx="5.5" cy="5.5" r="5"/></svg>`}
    </div>`).join("");
  html += `<div class="cal-brk" data-anim="fade" data-delay="${560 + 5 * 90}" style="left:${spread(669)};width:calc(112 * var(--u) * var(--s));top:calc(32 * var(--u) + var(--cal-card-drop, 0px));height:calc(81 * var(--u) + var(--cal-mark-drop, 0px))">
    <svg class="c c-tl"><use href="#corner"/></svg><svg class="c c-tr"><use href="#corner"/></svg><svg class="c c-bl"><use href="#corner"/></svg><svg class="c c-br"><use href="#corner"/></svg></div>`;
  cal.innerHTML = html;
  const liveCard = $(".cal-card.live", cal);
  liveCard.addEventListener("pointerenter", () => cal.classList.add("open"));
  liveCard.addEventListener("pointerleave", () => cal.classList.remove("open"));
}
function initCalendarLoops() {
  const lab = $(".lab");
  const links = $$(".cal-link", lab);
  const pulse = $(".cal-mark .pulse", lab);
  const view = inViewFlag(lab);
  if (REDUCED) return;
  subscribe((now) => {
    if (!view.active()) return;
    const period = (11.45 * lab.clientWidth) / 1440;
    const v = (now % 5200) / 5200;
    for (const l of links) l.style.backgroundPositionX = `${(+l.dataset.dir * v * period).toFixed(2)}px`;
    const p = (now % 3200) / 3200, e = 1 - (1 - p) * (1 - p);
    pulse.setAttribute("r", (5.5 + e * 5.5 * 3.4).toFixed(2));
    pulse.setAttribute("opacity", (0.5 * (1 - e) ** 2).toFixed(3));
  });
}

/* ======================================================================
   5 · FOOTER
   ====================================================================== */
function buildFootNav() {
  const items = [["product", "#product"], ["science", "#science"], ["journal", "#journal"], ["next batch", "#batches"], ["store", "#store"]];
  $("[data-foot-nav]").innerHTML = items.map(([t, h], i) => `<li><a href="${h}"><span data-split="letters" data-delay="${260 + i * 80}" data-stagger="22" data-cfg="170,24" data-gap="0.2em">${t}</span>
    <svg class="nav-arrow" aria-hidden="true"><use href="#arrow"/></svg></a></li>`).join("");
}

/* ======================================================================
   boot
   ====================================================================== */
buildTimeline();
buildLabStats();
buildCalendar();
buildFootNav();
registerAnimations();
watchGates();
$$("[data-par]").forEach(addParallax);
$$("img").forEach(watchImage);
initStack();
initChequers();
initMenu();
initSeason();
initRail();
initContours();
initCalendarLoops();
const veilReady = initVeil();
initHero(veilReady);
