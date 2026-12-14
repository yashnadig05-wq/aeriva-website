/* ==========================================================================
   AERIVA Column — real-time hero model
   The procedural Column (lathe shell, glass cultivation chamber, animated
   algae strands, rising bubbles, vented collar, solar disc) is carried over
   from AERIVA v1, re-lit for the 2.0 palette. Rendering pauses whenever the
   hero is offscreen or the tab is hidden; everything is disposed on pagehide.
   ========================================================================== */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

export async function initColumn(canvas, { reduced = false, mobile = false } = {}) {
  const THREE = await import('three');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // lighting: soft daylight key, emerald rim from the chamber side, warm brass fill
  scene.add(new THREE.HemisphereLight(0xe8efe6, 0x0a140e, 0.45));
  const key = new THREE.DirectionalLight(0xfff6ea, 2.4); key.position.set(5, 8, 6); scene.add(key);
  const rim = new THREE.DirectionalLight(0x7cc79a, 2.0); rim.position.set(-6, 4, -5); scene.add(rim);
  const warm = new THREE.PointLight(0xc2a36b, 5, 9, 2); warm.position.set(-3.2, 0.8, 2.6); scene.add(warm);
  const fill = new THREE.DirectionalLight(0xa8bba0, 0.6); fill.position.set(-4, 2, 6); scene.add(fill);

  const root = new THREE.Group(); scene.add(root);
  const spinner = new THREE.Group(); root.add(spinner);
  const column = buildColumn(THREE);
  spinner.add(column.group);

  const shadowTex = radialTexture(THREE, [[0, 'rgba(0,0,0,0.8)'], [0.55, 'rgba(0,0,0,0.42)'], [1, 'rgba(0,0,0,0)']]);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; root.add(shadow);
  const glowTex = radialTexture(THREE, [[0, 'rgba(124,199,154,0.5)'], [0.4, 'rgba(47,143,91,0.16)'], [1, 'rgba(0,0,0,0)']]);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 5.5), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.004, 0.9); root.add(glow);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.406, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.003; root.add(ring);

  /* interaction: drag to rotate (with inertia), pointer parallax */
  const drag = { active: false, lastX: 0, spin: 0.35, vel: 0, id: null };
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const onDown = e => { drag.active = true; drag.lastX = e.clientX; drag.id = e.pointerId; canvas.setPointerCapture?.(e.pointerId); };
  const onMove = e => {
    const r = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (!drag.active) return;
    const dx = e.clientX - drag.lastX; drag.lastX = e.clientX;
    drag.vel = dx * 0.006; drag.spin += drag.vel;
  };
  const onUp = () => { drag.active = false; };
  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove, { passive: true });
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);

  let w = 0, h = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the full Column (≈4 units tall) in frame at any aspect ratio
    const fitH = 5.2, fitW = 3.2;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const distH = (fitH / 2) / Math.tan(vFov / 2);
    const distW = (fitW / 2) / (Math.tan(vFov / 2) * camera.aspect);
    camera.userData.dist = Math.max(distH, distW);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  let visible = true, running = false, raf = 0, last = performance.now(), time = 0, scrollT = 0;
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; tick.kick(); }, { rootMargin: '80px' });
  io.observe(canvas);
  const onVis = () => tick.kick();
  document.addEventListener('visibilitychange', onVis);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    time += dt * (reduced ? 0.3 : 1);
    pointer.sx = lerp(pointer.sx, pointer.x, 1 - Math.exp(-dt * 3));
    pointer.sy = lerp(pointer.sy, pointer.y, 1 - Math.exp(-dt * 3));
    if (!drag.active) { drag.vel *= Math.pow(0.03, dt); drag.spin += drag.vel + (reduced ? 0 : dt * 0.12); }
    spinner.rotation.y = drag.spin;
    const px = reduced || mobile ? 0 : pointer.sx, py = reduced || mobile ? 0 : pointer.sy;
    const dist = camera.userData.dist * (1 + scrollT * 0.18);
    const az = 0.15 + px * 0.12;
    camera.position.set(Math.sin(az) * dist, 2.3 - py * 0.3 + scrollT * 0.8, Math.cos(az) * dist);
    camera.lookAt(0, 1.98 + scrollT * 0.3, 0);
    root.position.y = -scrollT * 0.6;
    rim.intensity = 1.8 + Math.sin(time * 0.6) * 0.25;
    column.update(time, dt, reduced);
    renderer.render(scene, camera);
  }
  const tick = {
    loop(now) { if (!running) return; frame(now); raf = requestAnimationFrame(tick.loop); },
    kick() {
      const should = visible && !document.hidden;
      if (should && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(tick.loop); }
      else if (!should && running) { running = false; cancelAnimationFrame(raf); }
    }
  };
  frame(performance.now());
  tick.kick();

  function dispose() {
    running = false; cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
    disposeObject(scene); envTex.dispose(); renderer.dispose();
  }
  addEventListener('pagehide', dispose, { once: true });

  return {
    setFinish: name => column.setFinish(name),
    setScroll: t => { scrollT = clamp(t); },
    dispose
  };
}

function buildColumn(THREE) {
  const g = new THREE.Group();
  const Y0 = 0.22, Y1 = 3.0;
  const bodyR = y => { const t = clamp((y - Y0) / (Y1 - Y0)); return 0.9 - 0.25 * Math.pow(t, 1.6) - 0.05 * Math.pow(1 - t, 10); };

  // window geometry (egg-shaped oval, front-facing)
  const WIN = { yc: 1.72, b: 0.98, a: 0.6, n: 2.3 };
  const winPoint = th => {
    const c = Math.cos(th), s = Math.sin(th);
    const dy = WIN.b * Math.sign(s) * Math.pow(Math.abs(s), 2 / WIN.n);
    const scale = 1 + 0.09 * (dy / WIN.b);
    const dphi = WIN.a * scale * Math.sign(c) * Math.pow(Math.abs(c), 2 / WIN.n);
    return { dphi, y: WIN.yc + dy };
  };

  // finishes
  const FIN = {
    silver: { body: 0xb4b9be, bodyMetal: .9, bodyRough: .22, metal: 0x9aa0a6, metalRough: .2, logo: '#2b2e30' },
    pearl:  { body: 0xd9cfbb, bodyMetal: 0,   bodyRough: .34, metal: 0xc9a14a, metalRough: .22, logo: '#3a3326' }
  };

  // alpha map: opaque everywhere except the window
  const aCan = document.createElement('canvas'); aCan.width = 1024; aCan.height = 1024;
  const actx = aCan.getContext('2d');
  actx.fillStyle = '#fff'; actx.fillRect(0, 0, 1024, 1024);
  actx.fillStyle = '#000'; actx.beginPath();
  for (let k = 0; k <= 240; k++) {
    const p = winPoint((k / 240) * Math.PI * 2);
    const u = 0.5 + p.dphi / (Math.PI * 2);
    const v = (p.y - Y0) / (Y1 - Y0);
    const x = u * 1024, y = (1 - v) * 1024;
    k ? actx.lineTo(x, y) : actx.moveTo(x, y);
  }
  actx.closePath(); actx.fill();
  const alphaTex = new THREE.CanvasTexture(aCan);
  alphaTex.anisotropy = 4;

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: FIN.silver.body, metalness: FIN.silver.bodyMetal, roughness: FIN.silver.bodyRough,
    clearcoat: .6, clearcoatRoughness: .2, alphaMap: alphaTex, alphaTest: .5, side: THREE.DoubleSide, envMapIntensity: 1.1
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: FIN.silver.metal, metalness: 1, roughness: FIN.silver.metalRough, envMapIntensity: 1.3, side: THREE.DoubleSide });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x050605, metalness: .3, roughness: .6 });

  // body
  const pts = [];
  for (let j = 0; j <= 90; j++) { const y = Y0 + (Y1 - Y0) * j / 90; pts.push(new THREE.Vector2(bodyR(y), y)); }
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 160, Math.PI, Math.PI * 2), bodyMat);
  g.add(body);

  // inner sleeve (dark, so the window reads as a deep recess)
  const inPts = pts.map(p => new THREE.Vector2(p.x - 0.06, p.y));
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x0a120a, metalness: .2, roughness: .7, side: THREE.BackSide, alphaMap: alphaTex, alphaTest: .5 });
  const sleeveCan = document.createElement('canvas'); sleeveCan.width = 1024; sleeveCan.height = 1024;
  const sctx = sleeveCan.getContext('2d'); sctx.fillStyle = '#fff'; sctx.fillRect(0, 0, 1024, 1024);
  // sleeve has no hole except a slightly larger one where the window is
  sctx.fillStyle = '#000'; sctx.beginPath();
  for (let k = 0; k <= 240; k++) {
    const p = winPoint((k / 240) * Math.PI * 2);
    const u = 0.5 + (p.dphi * 1.02) / (Math.PI * 2);
    const v = (p.y - Y0) / (Y1 - Y0);
    k ? sctx.lineTo(u * 1024, (1 - v) * 1024) : sctx.moveTo(u * 1024, (1 - v) * 1024);
  }
  sctx.closePath(); sctx.fill();
  sleeveMat.alphaMap = new THREE.CanvasTexture(sleeveCan);
  const sleeve = new THREE.Mesh(new THREE.LatheGeometry(inPts, 96, Math.PI, Math.PI * 2), sleeveMat);
  g.add(sleeve);

  // metal window rim following the curved body
  const rimPts = [];
  for (let k = 0; k < 200; k++) {
    const p = winPoint((k / 200) * Math.PI * 2);
    const r = bodyR(p.y) + 0.006;
    rimPts.push(new THREE.Vector3(Math.sin(p.dphi) * r, p.y, Math.cos(p.dphi) * r));
  }
  const rimCurve = new THREE.CatmullRomCurve3(rimPts, true);
  const winRim = new THREE.Mesh(new THREE.TubeGeometry(rimCurve, 260, 0.022, 10, true), metalMat);
  g.add(winRim);

  // ---- cultivation chamber ----
  const CH = { r: 0.5, y0: 0.8, y1: 2.66, z: 0.1 };
  const chamber = new THREE.Group();
  chamber.position.z = CH.z;
  g.add(chamber);

  // liquid: back wall of a cylinder rendered from inside, animated living shader
  const liquidUniforms = { uTime: { value: 0 } };
  const liquidMat = new THREE.ShaderMaterial({
    uniforms: liquidUniforms, side: THREE.BackSide,
    vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = vec2(vUv.x*8., vUv.y*5.);
        float t = uTime*.25;
        float a = n(p + vec2(0., -t)) * .6 + n(p*2.3 + vec2(t*.3, -t*1.4)) * .4;
        float caust = pow(1. - abs(sin((vUv.y*14. + a*3. - t*2.))), 6.);
        vec3 deep = vec3(.03,.16,.015);
        vec3 bright = vec3(.32,.9,.12);
        float vert = smoothstep(0., 1., vUv.y);
        vec3 col = mix(deep, bright, a*.75 + vert*.25);
        col += vec3(.45,1.,.3) * caust * .12;
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const liquidH = 1.66;
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(CH.r - 0.03, CH.r - 0.03, liquidH, 48, 1, true), liquidMat);
  liquid.position.y = CH.y0 + 0.04 + liquidH / 2;
  chamber.add(liquid);
  const menMat = new THREE.MeshStandardMaterial({ color: 0x52c42a, emissive: 0x2f9a12, emissiveIntensity: .9, roughness: .3 });
  const meniscus = new THREE.Mesh(new THREE.CircleGeometry(CH.r - 0.03, 48), menMat);
  meniscus.rotation.x = -Math.PI / 2; meniscus.position.y = CH.y0 + 0.04 + liquidH;
  chamber.add(meniscus);
  const liqBottom = new THREE.Mesh(new THREE.CircleGeometry(CH.r - 0.03, 48), menMat);
  liqBottom.rotation.x = Math.PI / 2; liqBottom.position.y = CH.y0 + 0.04;
  chamber.add(liqBottom);

  // algae helices
  const strands = new THREE.Group();
  strands.position.y = CH.y0 + 0.1;
  chamber.add(strands);
  const algaeMat = new THREE.MeshStandardMaterial({ color: 0x3fd31c, emissive: 0x1f8a08, emissiveIntensity: .7, roughness: .6 });
  const algaeMat2 = new THREE.MeshStandardMaterial({ color: 0x2fae14, emissive: 0x166b05, emissiveIntensity: .65, roughness: .65 });
  const helixPts = (phase, rad, turns) => {
    const a = [];
    for (let k = 0; k <= 80; k++) {
      const t = k / 80;
      const ang = t * Math.PI * 2 * turns + phase;
      const r = rad + 0.05 * Math.sin(t * 13 + phase * 2) + 0.03 * Math.sin(t * 29 + phase);
      a.push(new THREE.Vector3(Math.cos(ang) * r, t * 1.48, Math.sin(ang) * r));
    }
    return a;
  };
  const sGeo = [];
  [[0, .2, 1.5, algaeMat, .05], [Math.PI, .2, 1.5, algaeMat, .048], [Math.PI * .5, .13, 1.1, algaeMat2, .028]].forEach(([ph, r, tu, m, th]) => {
    const curve = new THREE.CatmullRomCurve3(helixPts(ph, r, tu));
    const geo = new THREE.TubeGeometry(curve, 180, th, 8, false);
    sGeo.push(geo);
    strands.add(new THREE.Mesh(geo, m));
    // fronds / flakes clinging to the strand
    const flakeGeo = new THREE.IcosahedronGeometry(0.022, 0);
    const N = 140;
    const inst = new THREE.InstancedMesh(flakeGeo, m, N);
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      curve.getPoint(Math.random(), p);
      p.x += (Math.random() - .5) * .14; p.y += (Math.random() - .5) * .08; p.z += (Math.random() - .5) * .14;
      e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.setFromEuler(e);
      const s = 0.5 + Math.random() * 1.4; sc.set(s, s * (0.6 + Math.random()), s);
      mtx.compose(p, q, sc); inst.setMatrixAt(i, mtx);
    }
    strands.add(inst);
  });

  // bubbles rising through the medium
  const BUB = 70;
  const bubGeo = new THREE.SphereGeometry(0.011, 8, 6);
  const bubMat = new THREE.MeshBasicMaterial({ color: 0xa8e890 });
  const bubbles = new THREE.InstancedMesh(bubGeo, bubMat, BUB);
  const bubData = [];
  for (let i = 0; i < BUB; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (CH.r - 0.08);
    bubData.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: CH.y0 + 0.05 + Math.random() * liquidH, sp: .12 + Math.random() * .25, s: .5 + Math.random() * 1.3, ph: Math.random() * 6 });
  }
  chamber.add(bubbles);
  const bm = new THREE.Matrix4(), bq = new THREE.Quaternion(), bs = new THREE.Vector3(), bp = new THREE.Vector3();
  const updateBubbles = (t, dt) => {
    for (let i = 0; i < BUB; i++) {
      const b = bubData[i];
      b.y += b.sp * dt;
      if (b.y > CH.y0 + liquidH) b.y = CH.y0 + 0.05;
      bp.set(b.x + Math.sin(t * 2 + b.ph) * 0.01, b.y, b.z);
      bs.setScalar(b.s);
      bm.compose(bp, bq, bs); bubbles.setMatrixAt(i, bm);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  };
  updateBubbles(0, 0);

  // glass tube (transmission)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: .05, transmission: 1, thickness: .08, ior: 1.45,
    specularIntensity: 1, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.4, transparent: false
  });
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(CH.r, CH.r, CH.y1 - CH.y0, 64, 1, true), glassMat);
  glass.position.y = (CH.y0 + CH.y1) / 2;
  chamber.add(glass);
  const capGeo = new THREE.TorusGeometry(CH.r, 0.02, 10, 64);
  [CH.y0, CH.y1].forEach(y => { const c = new THREE.Mesh(capGeo, metalMat); c.rotation.x = Math.PI / 2; c.position.y = y; chamber.add(c); });

  // internal glow
  const inner = new THREE.PointLight(0x6fd38a, 4, 3.2, 2);
  inner.position.set(0, 1.7, 0.2);
  chamber.add(inner);

  // ---- neck vent band ----
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.655, 0.665, 0.27, 96, 1, true), metalMat);
  band.position.y = 3.135;
  g.add(band);
  const VN = 44;
  const vents = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.17, 0.04), darkMat, VN);
  const vm = new THREE.Matrix4(), vq = new THREE.Quaternion(), vs = new THREE.Vector3(1, 1, 1), vp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < VN; i++) {
    const a = (i / VN) * Math.PI * 2;
    vp.set(Math.sin(a) * 0.662, 3.135, Math.cos(a) * 0.662);
    vq.setFromAxisAngle(up, a);
    vm.compose(vp, vq, vs); vents.setMatrixAt(i, vm);
  }
  g.add(vents);

  // ---- flared collar ----
  const flare = [];
  for (let j = 0; j <= 40; j++) { const s = j / 40; flare.push(new THREE.Vector2(0.64 + 0.38 * Math.pow(s, 2.6), 3.27 + 0.56 * s)); }
  g.add(new THREE.Mesh(new THREE.LatheGeometry(flare, 128), metalMat));
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.02, 0.08, 128), metalMat);
  lip.position.y = 3.86; g.add(lip);

  // ---- solar top disc ----
  const sCan = document.createElement('canvas'); sCan.width = sCan.height = 512;
  const sc2 = sCan.getContext('2d');
  const grd = sc2.createRadialGradient(200, 180, 20, 256, 256, 300);
  grd.addColorStop(0, '#1a1f29'); grd.addColorStop(1, '#040507');
  sc2.fillStyle = grd; sc2.fillRect(0, 0, 512, 512);
  sc2.strokeStyle = 'rgba(150,165,190,.35)'; sc2.lineWidth = 2;
  for (let i = 1; i < 7; i++) { const x = (i / 7) * 512; sc2.beginPath(); sc2.moveTo(x, 0); sc2.lineTo(x, 512); sc2.stroke(); sc2.beginPath(); sc2.moveTo(0, x); sc2.lineTo(512, x); sc2.stroke(); }
  sc2.strokeStyle = 'rgba(150,165,190,.12)'; sc2.lineWidth = 1;
  for (let i = 1; i < 28; i++) { const x = (i / 28) * 512; sc2.beginPath(); sc2.moveTo(x, 0); sc2.lineTo(x, 512); sc2.stroke(); }
  const solarTex = new THREE.CanvasTexture(sCan); solarTex.colorSpace = THREE.SRGBColorSpace;
  const solarMat = new THREE.MeshStandardMaterial({ map: solarTex, metalness: .5, roughness: .25, envMapIntensity: 1.2 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.04, 96), [metalMat, solarMat, darkMat]);
  disc.position.y = 3.91; g.add(disc);

  // ---- base ----
  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.87, 0.885, 0.13, 128), metalMat);
  baseRing.position.y = 0.155; g.add(baseRing);
  const light = new THREE.Mesh(new THREE.TorusGeometry(0.878, 0.006, 6, 128), new THREE.MeshBasicMaterial({ color: 0x9bff7a }));
  light.rotation.x = Math.PI / 2; light.position.y = 0.095; g.add(light);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.78, 0.09, 96), darkMat);
  foot.position.y = 0.045; g.add(foot);

  // ---- logo decal on the shell ----
  const lCan = document.createElement('canvas'); lCan.width = 512; lCan.height = 256;
  const lctx = lCan.getContext('2d');
  const logoTex = new THREE.CanvasTexture(lCan); logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = 4;
  let logoColor = FIN.silver.logo;
  const drawLogo = () => {
    lctx.clearRect(0, 0, 512, 256);
    lctx.fillStyle = logoColor; lctx.strokeStyle = logoColor;
    // geometric "A" mark
    lctx.lineWidth = 7; lctx.lineJoin = 'round';
    lctx.beginPath(); lctx.moveTo(226, 112); lctx.lineTo(256, 52); lctx.lineTo(286, 112); lctx.stroke();
    lctx.beginPath(); lctx.moveTo(245, 96); lctx.lineTo(267, 96); lctx.stroke();
    lctx.font = '500 48px Manrope, sans-serif';
    lctx.textAlign = 'center'; lctx.textBaseline = 'middle';
    if ('letterSpacing' in lctx) { lctx.letterSpacing = '14px'; lctx.fillText('AERIVA', 263, 172); }
    else { const s = 'A E R I V A'; lctx.fillText(s, 256, 172); }
    logoTex.needsUpdate = true;
  };
  drawLogo();
  document.fonts?.ready?.then(drawLogo);
  const ly = 0.47, lr = bodyR(ly) + 0.004;
  const decal = new THREE.Mesh(
    new THREE.CylinderGeometry(lr, lr, 0.36, 32, 1, true, -0.36, 0.72),
    new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, roughness: .5, metalness: .2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  decal.position.y = ly; g.add(decal);

  function setFinish(name) {
    const f = FIN[name] || FIN.silver;
    bodyMat.color.setHex(f.body); bodyMat.metalness = f.bodyMetal; bodyMat.roughness = f.bodyRough;
    bodyMat.clearcoat = name === 'pearl' ? 1 : .6;
    metalMat.color.setHex(f.metal); metalMat.roughness = f.metalRough;
    logoColor = f.logo; drawLogo();
  }

  function update(t, dt, reduced) {
    const m = reduced ? 0.2 : 1;
    liquidUniforms.uTime.value = t;
    strands.rotation.y += dt * 0.12 * m;
    strands.position.y = CH.y0 + 0.1 + Math.sin(t * 0.5) * 0.015 * m;
    updateBubbles(t, dt * m);
    inner.intensity = 3.4 + Math.sin(t * 0.9) * 0.6 * m;
  }

  return { group: g, update, setFinish };
}

function radialTexture(THREE, stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col));
  x.fillStyle = gr; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function disposeObject(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach(m => {
      for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); }
      m.uniforms && Object.values(m.uniforms).forEach(u => u.value?.isTexture && u.value.dispose());
      m.dispose();
    });
  });
}

