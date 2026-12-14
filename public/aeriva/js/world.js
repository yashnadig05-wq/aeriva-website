/* ==========================================================================
   AERIVA World — cinematic intro + ambient microscopic background
   ---------------------------------------------------------------------------
   One Three.js scene, one continuous camera move:
     1. Nature       — low sun, rippling water, reeds swaying in the wind
     2. The surface  — the camera dips through the water plane (bubble burst)
     3. Underwater   — Snell's window overhead, light shafts, suspended particles
     4. Microscopic  — Chlorella-like cells, pennate diatoms, Spirogyra-like filaments
     5. Reveal       — the camera settles on one cell as the AERIVA mark appears
   After the intro the above-water objects are disposed and the microscopic
   world stays on as a dimmed, scroll-parallaxed background (ambient mode).
   All shaders are hand-written; no textures are downloaded.
   ========================================================================== */
import * as THREE from 'three';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

/* ------------------------------------------------------------------ GLSL */
const NOISE = /* glsl */`
float hash13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++){ v += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= .5; } return v; }
`;

const SKY = /* glsl */`
uniform vec3 uSunDir;
vec3 skyCol(vec3 d){
  float el = d.y;
  vec3 horizon = vec3(.95, .86, .70);
  vec3 mid = vec3(.70, .80, .77);
  vec3 zen = vec3(.36, .55, .58);
  vec3 c = mix(horizon, mid, smoothstep(.0, .16, el));
  c = mix(c, zen, smoothstep(.16, .78, el));
  float sd = max(dot(d, uSunDir), 0.);
  c += vec3(1., .82, .55) * pow(sd, 8.) * .2 + vec3(1., .93, .80) * pow(sd, 90.) * .35;
  c = mix(c, vec3(1., .985, .93), smoothstep(.9993, .9997, sd));
  return c;
}
`;

const HAZE = 'vec3(.86, .85, .76)';

/* ------------------------------------------------------------------ camera path */
// [time (s), position, look target, fov]
const PATH = [
  [0.0, [0, 2.8, 36], [0, 1.6, 0], 50],
  [1.5, [0, 2.4, 28], [0, 1.2, -10], 50],
  [2.7, [0.2, 1.6, 20], [0, 0.2, -4], 50],
  [3.45, [0.3, 0.55, 14.5], [0, -1.2, 4], 50],
  [3.9, [0.25, -0.9, 11.5], [0, -5, 2], 52],
  [4.65, [0, -5.5, 7], [0, -12, -4], 52],
  [5.5, [-0.4, -12.5, 1], [0, -19, -10], 50],
  [6.4, [0, -19.5, -7], [0, -25, -20], 46],
  [7.3, [0.4, -25.5, -15], [0.2, -27.8, -26], 40],
  [8.5, [0.2, -27.9, -21.4], [0.3, -28.2, -27], 36]
];
const HERO_CELL = new THREE.Vector3(0.3, -28.2, -27);
const AMBIENT = { pos: new THREE.Vector3(0, -24, -4), look: new THREE.Vector3(0, -26.5, -30), fov: 52 };
export const INTRO_CAMERA_DURATION = PATH[PATH.length - 1][0];

export function createWorld(canvas, { mobile = false, reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x040a07, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // shaders write display values directly

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
  const sunDir = new THREE.Vector3(0.15, 0.13, -1).normalize();

  const shared = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir },
    uUnder: { value: 0 },        // 0 above water, 1 below (hard switch at the surface)
    uDepth: { value: 0 },        // 0 near surface → 1 deep
    uUwTop: { value: new THREE.Vector3(0.09, 0.26, 0.21) },
    uUwDeep: { value: new THREE.Vector3(0.015, 0.05, 0.035) },
    uPx: { value: 600 },         // pixels per world unit at distance 1 (for point sizes)
    uFade: { value: 1 }          // global intensity of the micro world (dimmed in ambient mode)
  };

  const disposables = new Set();
  const track = o => { disposables.add(o); return o; };
  const aboveWater = new THREE.Group(); scene.add(aboveWater);
  const microWorld = new THREE.Group(); scene.add(microWorld);

  /* ---------------------------------------------------------------- sky / backdrop */
  const skyMat = track(new THREE.ShaderMaterial({
    uniforms: shared, side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uUnder, uDepth; uniform vec3 uUwTop, uUwDeep;
      varying vec3 vDir;
      ${NOISE}${SKY}
      void main(){
        vec3 d = normalize(vDir);
        vec3 c = skyCol(d);
        if (d.y > 0.) {
          vec2 cp = d.xz / (d.y + .12);
          float cl = fbm3(vec3(cp * 1.2 + vec2(uTime * .012, 0.), 1.));
          c = mix(c, vec3(1., .975, .94), smoothstep(.56, .86, cl) * smoothstep(.02, .22, d.y) * .5);
        }
        float az = atan(d.x, -d.z);
        float r1 = .045 + .035 * fbm3(vec3(az * 2.2, 0., 1.));
        float r2 = .016 + .03 * fbm3(vec3(az * 4.5, 3., 2.));
        c = mix(c, mix(vec3(.56, .66, .62), c, .35), smoothstep(r1 + .002, r1 - .002, d.y));
        c = mix(c, vec3(.33, .44, .36), smoothstep(r2 + .002, r2 - .002, d.y) * .85);
        if (d.y < 0.) c = ${HAZE};
        vec3 top = mix(uUwTop, uUwDeep * 2.2, uDepth);
        vec3 uw = mix(uUwDeep, top, smoothstep(-.7, .95, d.y));
        gl_FragColor = vec4(mix(c, uw, uUnder), 1.);
      }`
  }));
  const sky = new THREE.Mesh(track(new THREE.SphereGeometry(500, 48, 24)), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);

  /* ---------------------------------------------------------------- water surface */
  const waterMat = track(new THREE.ShaderMaterial({
    uniforms: shared, side: THREE.DoubleSide,
    vertexShader: /* glsl */`varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uDepth; uniform vec3 uUwTop, uUwDeep;
      varying vec3 vW;
      ${NOISE}${SKY}
      float hgt(vec2 p, float t){
        float s = 0.;
        s += sin(dot(p, vec2(.8, .6)) * .9 + t * 1.1) * .18;
        s += sin(dot(p, vec2(-.5, .85)) * 1.7 + t * 1.6) * .09;
        s += sin(dot(p, vec2(.3, -.95)) * 3.1 + t * 2.3) * .045;
        s += sin(dot(p, vec2(-.9, -.4)) * 5.7 + t * 3.1) * .022;
        s += (vnoise(vec3(p * 1.8, t * .5)) - .5) * .05;
        return s;
      }
      vec3 nrm(vec2 p, float t){ float e = .05, c = hgt(p, t); return normalize(vec3(-(hgt(p + vec2(e, 0.), t) - c) / e, 1., -(hgt(p + vec2(0., e), t) - c) / e)); }
      void main(){
        float dist = length(cameraPosition - vW);
        vec3 n = nrm(vW.xz, uTime);
        n = normalize(mix(n, vec3(0., 1., 0.), smoothstep(18., 150., dist)));
        vec3 v = normalize(vW - cameraPosition);
        vec3 col;
        if (gl_FrontFacing) {
          vec3 r = reflect(v, n); r.y = abs(r.y);
          float fres = .02 + .98 * pow(1. - max(dot(-v, n), 0.), 5.);
          vec3 deep = vec3(.03, .12, .09) + vec3(.06, .14, .07) * smoothstep(.0, .5, dot(-v, n));
          col = mix(deep, skyCol(r), fres);
          col += vec3(1., .9, .72) * pow(max(dot(r, uSunDir), 0.), 240.) * 2.4;
          col = mix(col, ${HAZE}, smoothstep(60., 320., dist));
        } else {
          float ct = v.y;
          float win = smoothstep(.62, .74, ct);
          vec3 above = vec3(.72, .9, .82) * (.8 + .4 * vnoise(vec3(vW.xz * .7, uTime * .8)));
          vec3 col0 = mix(uUwTop * .85, above, win);
          float c1 = abs(sin(vW.x * 1.3 + hgt(vW.xz * .8, uTime) * 6.)) * abs(sin(vW.z * 1.1 - uTime * .7 + hgt(vW.zx, uTime) * 5.));
          col0 += vec3(.5, .8, .6) * pow(1. - c1, 8.) * .25 * win;
          vec3 top = mix(uUwTop, uUwDeep * 2.2, uDepth);
          vec3 fogc = mix(uUwDeep, top, smoothstep(-.7, .95, v.y));
          col = mix(col0, fogc, 1. - exp(-dist * .035));
        }
        gl_FragColor = vec4(col, 1.);
      }`
  }));
  const water = new THREE.Mesh(track(new THREE.PlaneGeometry(900, 900)), waterMat);
  water.rotation.x = -Math.PI / 2;
  aboveWater.add(water);

  /* ---------------------------------------------------------------- reeds */
  {
    const N = mobile ? 170 : 340;
    const base = new THREE.PlaneGeometry(1, 1, 1, 7); base.translate(0, 0.5, 0);
    const geo = track(new THREE.InstancedBufferGeometry());
    geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
    const off = new Float32Array(N * 3), dat = new Float32Array(N * 4);
    const clusters = [[-7, 22], [-5.5, 15], [-9, 10], [6.5, 24], [5, 17], [8.5, 11], [-14, 30], [13, 30], [-4.2, 8.5], [4.4, 6]];
    for (let i = 0; i < N; i++) {
      const c = clusters[i % clusters.length];
      const r = Math.sqrt(Math.random()) * 2.2, a = Math.random() * Math.PI * 2;
      off[i * 3] = c[0] + Math.cos(a) * r; off[i * 3 + 1] = -2.6; off[i * 3 + 2] = c[1] + Math.sin(a) * r;
      dat[i * 4] = 2.6 + 1.2 + Math.random() * 2.6;           // height (including submerged part)
      dat[i * 4 + 1] = Math.random() * 6.283;                 // phase
      dat[i * 4 + 2] = (Math.random() - 0.5) * 0.8;           // lean
      dat[i * 4 + 3] = 0.05 + Math.random() * 0.06;           // width
    }
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(dat, 4));
    geo.instanceCount = N;
    const mat = track(new THREE.ShaderMaterial({
      uniforms: shared, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        attribute vec3 aOffset; attribute vec4 aData; uniform float uTime;
        varying float vT; varying vec3 vW;
        void main(){
          vec3 p = position; float t = p.y; vT = t;
          p.x *= aData.w * (1. - t * .9);
          p.y *= aData.x;
          float sway = sin(uTime * 1.25 + aData.y + aOffset.x * .3) * .5 + sin(uTime * 2.1 + aData.y * 1.7) * .2;
          p.x += (aData.z + sway * .22) * t * t * aData.x * .3;
          float a = aData.y * 2.3; float ca = cos(a), sa = sin(a);
          p.xz = vec2(ca * p.x - sa * p.z, sa * p.x + ca * p.z);
          vec3 w = p + aOffset; vW = w;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uUwTop; uniform vec3 uSunDir;
        varying float vT; varying vec3 vW;
        void main(){
          float ty = clamp(vW.y / 4.5, 0., 1.);
          vec3 c = mix(vec3(.05, .12, .07), vec3(.40, .48, .27), smoothstep(-.05, 1., ty));
          vec3 v = normalize(vW - cameraPosition);
          c += vec3(.6, .52, .25) * pow(max(dot(v, uSunDir), 0.), 5.) * .4 * ty;
          float dist = length(vW - cameraPosition);
          if (cameraPosition.y > 0.) c = mix(c, ${HAZE}, smoothstep(25., 220., dist));
          else { c *= .55; c = mix(c, uUwTop, 1. - exp(-dist * .07)); }
          gl_FragColor = vec4(c, 1.);
        }`
    }));
    const reeds = new THREE.Mesh(geo, mat); reeds.frustumCulled = false;
    aboveWater.add(reeds);
  }

  /* ---------------------------------------------------------------- pollen above water */
  {
    const N = mobile ? 120 : 260;
    const geo = track(new THREE.BufferGeometry());
    const seed = new Float32Array(N * 3); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const mat = track(new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute vec3 aSeed; uniform float uTime, uPx, uUnder; varying float vA;
        void main(){
          vec3 box = vec3(30., 5., 40.), mn = vec3(-15., .25, 0.);
          vec3 p = mn + aSeed * box;
          p += vec3(uTime * .35, sin(uTime * .6 + aSeed.x * 30.) * .25, sin(uTime * .3 + aSeed.z * 20.) * .4);
          p = mn + mod(p - mn, box);
          vec4 mv = viewMatrix * vec4(p, 1.);
          float d = -mv.z;
          gl_PointSize = min(18., uPx * (.035 + .05 * aSeed.y) / max(d, .2));
          vA = (1. - uUnder) * smoothstep(.5, 3., d) * exp(-d * .05);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`varying float vA; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(1., .93, .78) * smoothstep(.5, 0., r) * vA * .7, 1.); }`
    }));
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
    aboveWater.add(pts);
  }

  /* ---------------------------------------------------------------- surface bubble burst */
  const burst = { uBurst: { value: -1 }, uOrigin: { value: new THREE.Vector3() } };
  {
    const N = mobile ? 70 : 140;
    const geo = track(new THREE.BufferGeometry());
    const seed = new Float32Array(N * 3); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const mat = track(new THREE.ShaderMaterial({
      uniforms: { ...shared, ...burst }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute vec3 aSeed; uniform float uBurst, uPx; uniform vec3 uOrigin; varying float vA;
        void main(){
          float t = uBurst;
          float a = aSeed.x * 6.283, r = .4 + aSeed.y * 2.2;
          vec3 p = uOrigin + vec3(cos(a) * r, -.4 - aSeed.z * 2.2, sin(a) * r - 1.5);
          p.y += t * (1.2 + aSeed.z * 2.5);
          p.x += sin(t * 6. + aSeed.y * 20.) * .08;
          vec4 mv = viewMatrix * vec4(p, 1.);
          float d = -mv.z;
          gl_PointSize = min(60., uPx * (.02 + .05 * aSeed.y) / max(d, .2));
          vA = (t > 0. && t < 1.8) ? (1. - t / 1.8) * smoothstep(0., .15, t) : 0.;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`varying float vA; void main(){ float r = length(gl_PointCoord - .5); float ring = smoothstep(.5, .38, r) * smoothstep(.2, .42, r); gl_FragColor = vec4(vec3(.85, 1., .95) * (ring + smoothstep(.5, 0., r) * .15) * vA, 1.); }`
    }));
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
    aboveWater.add(pts);
  }

  /* ---------------------------------------------------------------- light shafts */
  {
    const N = mobile ? 10 : 16;
    const base = new THREE.PlaneGeometry(1, 1); base.translate(0, -0.5, 0);
    const geo = track(new THREE.InstancedBufferGeometry());
    geo.index = base.index; geo.attributes.position = base.attributes.position; geo.attributes.uv = base.attributes.uv;
    const d = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      d[i * 4] = (Math.random() - 0.5) * 26; d[i * 4 + 1] = 12 - Math.random() * 46;
      d[i * 4 + 2] = 1.2 + Math.random() * 3.2; d[i * 4 + 3] = Math.random() * 6.28;
    }
    geo.setAttribute('aRay', new THREE.InstancedBufferAttribute(d, 4));
    geo.instanceCount = N;
    const mat = track(new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        attribute vec4 aRay; uniform float uTime; varying vec2 vUv; varying float vPh; varying float vDist;
        void main(){
          float len = 46.;
          vec3 top = vec3(aRay.x, -.05, aRay.y);
          vec3 axis = normalize(vec3(-.12, -1., .28));
          vec3 toCam = normalize(cameraPosition - top);
          vec3 right = normalize(cross(axis, toCam));
          float w = aRay.z * (1. + (-position.y) * .9);
          vec3 p = top + right * position.x * w + axis * (-position.y) * len;
          vUv = vec2(position.x + .5, -position.y); vPh = aRay.w;
          vDist = length(p - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime, uUnder, uFade; varying vec2 vUv; varying float vPh; varying float vDist;
        void main(){
          float edge = pow(1. - abs(vUv.x * 2. - 1.), 2.2);
          float along = smoothstep(0., .05, vUv.y) * pow(1. - vUv.y, 1.6);
          float flick = .6 + .4 * sin(uTime * .7 + vPh) * sin(uTime * .43 + vPh * 2.);
          float a = edge * along * flick * uUnder * mix(1., .7, 1. - uFade) * smoothstep(1.5, 8., vDist);
          gl_FragColor = vec4(vec3(.55, .86, .7) * a * .2, 1.);
        }`
    }));
    const rays = new THREE.Mesh(geo, mat); rays.frustumCulled = false;
    microWorld.add(rays); // light shafts stay on in the ambient background
  }

  /* ---------------------------------------------------------------- suspended particles */
  {
    const N = mobile ? 1300 : 3000;
    const geo = track(new THREE.BufferGeometry());
    const seed = new Float32Array(N * 3); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    const mat = track(new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute vec3 aSeed; uniform float uTime, uPx, uUnder, uFade; varying float vA; varying float vTint;
        void main(){
          vec3 mn = vec3(-26., -48., -56.), box = vec3(52., 47.5, 80.);
          vec3 p = mn + aSeed * box;
          p.y += uTime * (.08 + .16 * fract(aSeed.x * 17.));
          p.x += sin(uTime * .25 + aSeed.z * 20.) * .7;
          p.z += cos(uTime * .2 + aSeed.y * 14.) * .5;
          p = mn + mod(p - mn, box);
          vec4 mv = viewMatrix * vec4(p, 1.);
          float d = -mv.z;
          float s = mix(.03, .16, pow(fract(aSeed.y * 31.), 5.));
          gl_PointSize = min(36., uPx * s / max(d, .2));
          vA = uUnder * uFade * smoothstep(.6, 3., d) * exp(-d * .045);
          vTint = fract(aSeed.x * 7.);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vA; varying float vTint;
        void main(){ float r = length(gl_PointCoord - .5); vec3 c = mix(vec3(.62, .86, .66), vec3(.95, .9, .74), vTint);
          gl_FragColor = vec4(c * smoothstep(.5, 0., r) * vA * .55, 1.); }`
    }));
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false;
    microWorld.add(pts);
  }

  /* ---------------------------------------------------------------- algae cells */
  const cellUniforms = { ...shared, uHero: { value: 0 } };
  const pathPts = PATH.map(p => new THREE.Vector3(...p[1]));
  const nearPath = (v, r) => {
    for (let i = 0; i < pathPts.length - 1; i++) {
      const a = pathPts[i], b = pathPts[i + 1];
      const ab = b.clone().sub(a), t = clamp(v.clone().sub(a).dot(ab) / ab.lengthSq());
      if (a.clone().addScaledVector(ab, t).distanceTo(v) < r) return true;
    }
    // the ambient camera drifts ~11 units down as the page scrolls: keep that corridor clear too
    const lo = AMBIENT.pos.clone().add(new THREE.Vector3(0, -12, 0));
    const ab = lo.clone().sub(AMBIENT.pos), t = clamp(v.clone().sub(AMBIENT.pos).dot(ab) / ab.lengthSq());
    return AMBIENT.pos.clone().addScaledVector(ab, t).distanceTo(v) < r * 1.6 + 1;
  };
  {
    const N = mobile ? 80 : 160;
    const base = new THREE.SphereGeometry(1, mobile ? 32 : 44, mobile ? 20 : 28);
    const mesh = new THREE.InstancedMesh(track(base), null, N);
    const type = new Float32Array(N), seed = new Float32Array(N), dir = new Float32Array(N * 3), hero = new Float32Array(N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    let placed = 0, guard = 0;
    while (placed < N && guard++ < 6000) {
      const isHero = placed === 0;
      if (isHero) p.copy(HERO_CELL);
      else p.set((Math.random() - 0.5) * 30, -13 - Math.random() * 30, 4 - Math.random() * 52);
      const diatom = !isHero && Math.random() < 0.22;
      const r = isHero ? 1.5 : diatom ? 0.22 + Math.random() * 0.2 : 0.22 + Math.pow(Math.random(), 1.8) * 0.85;
      if (!isHero && (nearPath(p, r + 1.3) || p.distanceTo(HERO_CELL) < 3.2)) continue;
      if (diatom) { s.set(r * (3 + Math.random() * 1.5), r, r * 0.8); e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); }
      else { const k = 1 + (Math.random() - 0.5) * 0.12; s.set(r * k, r, r / k); e.set(Math.random() * 3, Math.random() * 3, 0); }
      q.setFromEuler(e);
      m.compose(p, q, s); mesh.setMatrixAt(placed, m);
      type[placed] = diatom ? 1 : 0; seed[placed] = Math.random(); hero[placed] = isHero ? 1 : 0;
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      if (isHero) d.set(-0.5, 0.35, 0.8).normalize();
      dir.set([d.x, d.y, d.z], placed * 3);
      placed++;
    }
    mesh.count = placed;
    base.setAttribute('aType', new THREE.InstancedBufferAttribute(type, 1));
    base.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    base.setAttribute('aDir', new THREE.InstancedBufferAttribute(dir, 3));
    base.setAttribute('aHero', new THREE.InstancedBufferAttribute(hero, 1));
    mesh.material = track(new THREE.ShaderMaterial({
      uniforms: cellUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float aType, aSeed, aHero; attribute vec3 aDir;
        uniform float uTime;
        varying vec3 vN, vW, vL, vDir; varying float vType, vSeed, vHero;
        void main(){
          vec3 bob = vec3(sin(uTime * .21 + aSeed * 40.), sin(uTime * .17 + aSeed * 23.), cos(uTime * .19 + aSeed * 31.)) * .18 * (1. - aHero);
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
          w.xyz += bob;
          vW = w.xyz; vL = position;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          float a = uTime * .12 * (aSeed - .5);
          vDir = vec3(cos(a) * aDir.x - sin(a) * aDir.z, aDir.y, sin(a) * aDir.x + cos(a) * aDir.z);
          vType = aType; vSeed = aSeed; vHero = aHero;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform float uTime, uUnder, uFade, uHero;
        varying vec3 vN, vW, vL, vDir; varying float vType, vSeed, vHero;
        ${NOISE}
        void main(){
          vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
          if (!gl_FrontFacing) N = -N;
          float ndv = clamp(dot(N, V), 0., 1.);
          float rim = pow(1. - ndv, 2.4);
          vec3 L = normalize(vL);
          float grain = vnoise(vL * 5. + vSeed * 50. + uTime * .05) * .6 + vnoise(vL * 13. + vSeed * 9.) * .4;
          vec3 col; float membrane;
          if (vType < .5) {
            // Chlorella-like: cup-shaped chloroplast, pale cytoplasm, pyrenoid, glassy membrane
            float cup = smoothstep(-.45, .2, dot(L, vDir));
            vec3 chlor = mix(vec3(.07, .34, .12), vec3(.30, .70, .30), grain);
            vec3 cyto = vec3(.38, .55, .42) * .35;
            col = mix(cyto, chlor, cup) * (.25 + .75 * ndv);
            float pyr = smoothstep(.42, .12, length(L - vDir * .55));
            col += vec3(.55, .85, .5) * pyr * .25 * ndv;
            membrane = rim;
            col += vec3(.72, 1., .80) * membrane * .95;
          } else {
            // pennate diatom: golden-brown plastids, silica striae, bright frustule edge
            float stri = smoothstep(.35, .5, abs(fract(vL.x * 7.5) - .5));
            float plast = smoothstep(.25, .75, grain) * (1. - smoothstep(.75, .95, abs(vL.x)));
            col = mix(vec3(.30, .22, .07), vec3(.62, .48, .18), plast) * (.3 + .7 * ndv);
            col += vec3(.75, .68, .45) * stri * .08 * ndv;
            membrane = rim;
            col += vec3(1., .92, .7) * membrane * .8;
          }
          float d = length(cameraPosition - vW);
          float fog = exp(-d * .055) * smoothstep(.8, 3.5, d);
          float boost = 1. + vHero * uHero * 1.6;
          gl_FragColor = vec4(col * fog * uUnder * uFade * boost * .62, 1.);
        }`
    }));
    mesh.frustumCulled = false;
    microWorld.add(mesh);
  }

  /* ---------------------------------------------------------------- filamentous algae */
  {
    const N = mobile ? 4 : 8;
    const mat = track(new THREE.ShaderMaterial({
      uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        uniform float uTime; varying vec2 vUv; varying vec3 vN, vW;
        void main(){
          vec3 p = position;
          vec4 w = modelMatrix * vec4(p, 1.);
          w.xyz += vec3(sin(uTime * .3 + w.y * .4), 0., cos(uTime * .25 + w.x * .3)) * .15;
          vW = w.xyz; vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        uniform float uUnder, uFade, uTime;
        varying vec2 vUv; varying vec3 vN, vW;
        void main(){
          vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
          float ndv = abs(dot(N, V));
          float rim = pow(1. - ndv, 2.2);
          float cells = vUv.x * 26.;
          float wall = smoothstep(.06, 0., abs(fract(cells) - .5) - .44);
          float helix = smoothstep(.16, .02, abs(fract(vUv.x * 52. + vUv.y * 1.) - .5) - .3);
          vec3 col = vec3(.07, .3, .12) * .4 * ndv;
          col += vec3(.22, .62, .26) * helix * ndv * .9;
          col += vec3(.7, 1., .78) * (rim * .8 + wall * .45 * ndv);
          float d = length(cameraPosition - vW);
          float fog = exp(-d * .055) * smoothstep(.8, 3.5, d);
          float ends = smoothstep(0., .03, vUv.x) * smoothstep(1., .97, vUv.x);
          gl_FragColor = vec4(col * fog * uUnder * uFade * ends * .55, 1.);
        }`
    }));
    for (let i = 0; i < N; i++) {
      // grow a wandering strand; reject it if any part crosses the camera's path or the hero cell
      let pts = [], tries = 0;
      do {
        pts = [];
        const cur = new THREE.Vector3((Math.random() - 0.5) * 26, -16 - Math.random() * 24, -4 - Math.random() * 42);
        const dirv = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.6, Math.random() - 0.5).normalize();
        for (let k = 0; k < 7; k++) {
          pts.push(cur.clone());
          dirv.add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7)).normalize();
          cur.addScaledVector(dirv, 1.6);
        }
      } while (pts.some(q => nearPath(q, 2.2) || q.distanceTo(HERO_CELL) < 6) && tries++ < 200);
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(track(new THREE.TubeGeometry(curve, mobile ? 90 : 150, 0.24 + Math.random() * 0.08, 14, false)), mat);
      tube.frustumCulled = false;
      microWorld.add(tube);
    }
  }

  /* ---------------------------------------------------------------- camera control */
  const posCurve = new THREE.CatmullRomCurve3(PATH.map(p => new THREE.Vector3(...p[1])), false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(PATH.map(p => new THREE.Vector3(...p[2])), false, 'centripetal');
  const times = PATH.map(p => p[0]);
  const fovs = PATH.map(p => p[3]);
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50 };
  function sampleIntro(tau) {
    tau = clamp(tau, 0, times[times.length - 1]);
    let i = 0; while (i < times.length - 2 && tau > times[i + 1]) i++;
    const u = clamp((tau - times[i]) / (times[i + 1] - times[i]));
    const param = (i + u) / (times.length - 1);
    posCurve.getPoint(param, cam.pos);
    lookCurve.getPoint(param, cam.look);
    cam.fov = lerp(fovs[i], fovs[i + 1], smooth(u));
  }

  const state = {
    mode: 'idle',        // 'intro' | 'ambient' | 'idle'
    introT: 0,
    blend: 0,            // 0 = intro pose, 1 = ambient pose (used for the pull-back after the reveal)
    scroll: 0, scrollS: 0,
    mx: 0, my: 0, mxs: 0, mys: 0,
    active: true, running: false, raf: 0, last: 0, time: 0,
    crossed: false
  };
  const ambientPose = { pos: new THREE.Vector3(), look: new THREE.Vector3() };

  function applyCamera(dt) {
    state.scrollS = lerp(state.scrollS, state.scroll, 1 - Math.exp(-dt * 4));
    state.mxs = lerp(state.mxs, state.mx, 1 - Math.exp(-dt * 2));
    state.mys = lerp(state.mys, state.my, 1 - Math.exp(-dt * 2));
    const t = state.time;
    ambientPose.pos.copy(AMBIENT.pos);
    ambientPose.pos.y -= state.scrollS * 11;
    ambientPose.pos.x += Math.sin(t * 0.07) * 0.6 + state.mxs * 0.9;
    ambientPose.pos.y += Math.sin(t * 0.09) * 0.3 - state.mys * 0.6;
    ambientPose.look.copy(AMBIENT.look);
    ambientPose.look.y -= state.scrollS * 13;
    ambientPose.look.x += Math.sin(t * 0.05) * 1.5;

    if (state.mode === 'intro' || state.blend < 1) {
      sampleIntro(state.introT);
      const b = smooth(state.blend);
      camera.position.lerpVectors(cam.pos, ambientPose.pos, b);
      const look = cam.look.clone().lerp(ambientPose.look, b);
      camera.fov = lerp(cam.fov, AMBIENT.fov, b);
      camera.lookAt(look);
    } else {
      camera.position.copy(ambientPose.pos);
      camera.fov = AMBIENT.fov;
      camera.lookAt(ambientPose.look);
    }
    camera.updateProjectionMatrix();

    const y = camera.position.y;
    shared.uUnder.value = y < 0 ? 1 : 0;
    shared.uDepth.value = clamp(-y / 30);
    if (!state.crossed && y < 0 && state.mode === 'intro') {
      state.crossed = true;
      burst.uOrigin.value.copy(camera.position);
      burst.uBurst.value = 0;
    }
    if (burst.uBurst.value >= 0) { burst.uBurst.value += dt; if (burst.uBurst.value > 2) burst.uBurst.value = -1; }
  }

  /* ---------------------------------------------------------------- sizing + loop */
  let dprCap = mobile ? 1.5 : 1.75;
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    shared.uPx.value = (h * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }
  resize();
  addEventListener('resize', resize);

  function frame(now) {
    const dt = Math.min(0.05, (now - state.last) / 1000 || 0.016); state.last = now;
    state.time += dt * (reduced ? 0.25 : 1);
    shared.uTime.value = state.time;
    applyCamera(dt);
    shared.uPx.value = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    renderer.render(scene, camera);
  }
  function loop(now) { if (!state.running) return; frame(now); state.raf = requestAnimationFrame(loop); }
  function updateRunning() {
    const should = state.active && !document.hidden && !(reduced && state.mode === 'ambient');
    if (should && !state.running) { state.running = true; state.last = performance.now(); state.raf = requestAnimationFrame(loop); }
    else if (!should && state.running) { state.running = false; cancelAnimationFrame(state.raf); }
  }
  document.addEventListener('visibilitychange', updateRunning);

  const onPointer = e => { state.mx = (e.clientX / innerWidth) * 2 - 1; state.my = (e.clientY / innerHeight) * 2 - 1; };
  if (!mobile && !reduced) addEventListener('pointermove', onPointer, { passive: true });

  /* ---------------------------------------------------------------- public API */
  function disposeSurface() {
    // the above-water world is never seen again after the intro: free its GPU memory
    aboveWater.traverse(o => {
      if (o.geometry) { o.geometry.dispose(); disposables.delete(o.geometry); }
      if (o.material) { o.material.dispose(); disposables.delete(o.material); }
    });
    scene.remove(aboveWater);
  }

  function toAmbient({ immediate = false } = {}) {
    state.mode = 'ambient';
    cellUniforms.uHero.value = 0;
    shared.uFade.value = 0.8;
    if (immediate) { state.blend = 1; state.introT = INTRO_CAMERA_DURATION; }
    disposeSurface();
    if (dprCap > 1.25) { dprCap = 1.25; resize(); }
    updateRunning();
    if (reduced) frame(performance.now());
  }

  return {
    three: THREE,
    state,
    get cellUniforms() { return cellUniforms; },
    shared,
    startIntro() { state.mode = 'intro'; state.introT = 0; state.blend = 0; state.crossed = false; updateRunning(); frame(performance.now()); },
    setIntroTime(t) { state.introT = t; },
    setBlend(b) { state.blend = clamp(b); },
    setHero(v) { cellUniforms.uHero.value = v; },
    setFade(v) { shared.uFade.value = v; },
    toAmbient,
    setScroll(p) { state.scroll = clamp(p); if (reduced && state.mode === 'ambient') { state.scrollS = state.scroll; frame(performance.now()); } },
    setActive(on) { state.active = !!on; updateRunning(); },
    renderOnce() { frame(performance.now()); },
    dispose() {
      state.running = false; cancelAnimationFrame(state.raf);
      removeEventListener('resize', resize); removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', updateRunning);
      disposables.forEach(d => d.dispose?.());
      renderer.dispose();
    }
  };
}
