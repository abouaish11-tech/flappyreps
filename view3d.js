// 3D look for Flappy Reps: sky islands seen from behind the bird. Loaded by script.js only when the player
// picks 3D. It draws the game's own state (bird height, pipes, boxes, hoops) and decides nothing: rules,
// tracking and scoring stay in script.js. Everything is generated here, no downloaded models or pictures.
// Built for phones that are also running the pose tracker: noise is baked into one small texture, the world is
// five recycled chunks, feathers and leaves are instanced, and there are no mirrors or post effects.
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
let T;                                   // the three.js module

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, per) {
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, w = (n) => (per ? ((n % per) + per) % per : n), f = (t) => t * t * (3 - 2 * t);
  return lerp(lerp(hash(w(xi), w(yi)), hash(w(xi + 1), w(yi)), f(u)), lerp(hash(w(xi), w(yi + 1)), hash(w(xi + 1), w(yi + 1)), f(u)), f(v));
}
function fbm(x, y, oct = 4, per = 0) { let s = 0, a = 0.5, n = 0; for (let i = 0; i < oct; i++) { s += a * noise(x, y, per); n += a; x *= 2; y *= 2; per *= 2; a *= 0.5; } return s / n; }
const breathe = () => new Promise((r) => setTimeout(r, 0));   // lets the camera and the page run between heavy steps

const CHUNK = 42, CHUNKS = 5, LEN = CHUNK * CHUNKS;
const S = 7.2, Y0 = 0.9, MID = 4.25;     // the play area's height in world units, its floor, its middle
const PER_PX = 0.03;                     // world units flown per game pixel (at unit 1)
const pathX = (z) => Math.sin(z * Math.PI * 4 / LEN) * 1.5;
// Where the camera flies: `back` behind and `side` to the right of the bird. The player's own picture fills the lower left of
// the screen (drawCamWindow in script.js), so the whole view slides right by `shift` of the width.
const VIEW = { port: { fov: 58, shift: 0.29, back: 10.5, side: 2.8 }, land: { fov: 46, shift: 0.23, back: 6.6, side: 3.7 },
  mid: { shift: 0.25, up: 0.1, x: 0, y: -0.7 } };   // push-ups on a phone: the player in the middle (x, y of their island on screen), bird and pipes moved up above them
const SIDE = 3.7;                        // room the right-hand islands leave for the camera
const HAZE = '#b4dcf5';

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 4; return t;
}
function rawTex(w, h, data, srgb) {
  const t = new T.DataTexture(data, w, h); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function pixels(n, fn, srgb = true) {
  const d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) d.set(fn(x, y).map((q) => clamp(q, 0, 255)), ((n - 1 - y) * n + x) * 4); return rawTex(n, n, d, srgb);
}
// A drawn cut-out (leaf, feather). Clear pixels get the average colour, not black: black bleeds into the edges.
function cutTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); draw(g, w, h); const s = g.getImageData(0, 0, w, h).data, m = [0, 0, 0]; let n = 0;
  for (let i = 0; i < s.length; i += 4) if (s[i + 3] > 200) { m[0] += s[i]; m[1] += s[i + 1]; m[2] += s[i + 2]; n++; }
  const d = new Uint8Array(s.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, a = s[i + 3]; for (let k = 0; k < 3; k++) d[o + k] = a > 60 ? s[i + k] : m[k] / n; d[o + 3] = a; }
  return rawTex(w, h, d, true);
}
function merge(list) {                   // indexed or not; keeps position, normal, uv, color when all have them
  const names = ['position', 'normal', 'uv', 'color'].filter((n) => list.every((g) => g.attributes[n])), out = new T.BufferGeometry(), idx = []; let base = 0;
  const data = Object.fromEntries(names.map((n) => [n, []]));
  for (const g of list) { for (const n of names) { const a = g.attributes[n].array; for (let i = 0; i < a.length; i++) data[n].push(a[i]); } const c = g.attributes.position.count; if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.array[i] + base); else for (let i = 0; i < c; i++) idx.push(i + base); base += c; }
  for (const n of names) out.setAttribute(n, new T.Float32BufferAttribute(data[n], n === 'uv' ? 2 : 3)); out.setIndex(idx); return out;
}

// World-space surface detail from the baked noise (n1 broad, n2 fine), plus a bump from the fine one.
function detail(mat, noiseT, color, bump, key) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.nT = { value: noiseT };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz; vWn=mat3(modelMatrix)*normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp; varying vec3 vWn; uniform sampler2D nT; vec4 tN1, tN2, tN3; float near3;
vec4 tri(vec3 p, vec3 w){ return texture2D(nT,p.zy)*w.x+texture2D(nT,p.xz)*w.y+texture2D(nT,p.xy)*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ vec3 wn=normalize(vWn), w=abs(wn); w*=w; w/=w.x+w.y+w.z; tN1=tri(vWp*.085,w); tN2=tri(vWp*.33,w); near3=smoothstep(26.,7.,vViewPosition.z); tN3=near3>0.?tri(vWp*1.45,w):vec4(.5); vec4 n1=tN1,n2=tN2,n3=mix(vec4(.5),tN3,near3); ${color} }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float bh=(tN2.r+tN1.g*1.5+mix(.5,tN3.r,near3)*.3)*${bump}; vec3 sx=dFdx(vViewPosition), sy=dFdy(vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float det=dot(sx,r1); normal=normalize(abs(det)*normal+sign(det)*(dFdx(bh)*r1+dFdy(bh)*r2)); }`);
  };
  mat.customProgramCacheKey = () => key; return mat;
}
const LAND = `float cr=smoothstep(.40,.47,n1.b); vec3 rock=mix(vec3(.17,.115,.08),vec3(.60,.47,.35),n1.r*.75+n2.g*.5)*mix(.55,1.,cr); rock=mix(rock,vec3(.44,.38,.34),smoothstep(.45,.6,n1.a)*.6);
rock*=.62+.76*n3.r; vec3 gr=mix(vec3(.07,.16,.016),vec3(.26,.41,.06),n2.g*.8+.4*n1.a)*(.6+.8*n3.g); diffuseColor.rgb=mix(rock,gr,smoothstep(.34,.62,wn.y+(n2.a-.5)*.6+(n3.b-.5)*.3));`;
const PIPE = 'diffuseColor.rgb*=mix(.74,1.16,n1.r)*mix(1.,.72,smoothstep(.56,.7,n2.g)*.6);';

// Grassy dome on top, ragged rock below, centred on (X, Y, Z).
function island(X, Y, Z, R, depth, seed, A = 48) {
  const D = 6, B = 16, pos = [], idx = [];
  const rad = (a) => R * (0.74 + 0.52 * fbm(Math.cos(a) * 1.3 + seed * 7.1 + 40, Math.sin(a) * 1.3 + 40, 4));
  const dome = (k, a) => R * 0.13 * (1 - k * k) + (fbm(Math.cos(a) * k * R * 0.5 + seed + 30, Math.sin(a) * k * R * 0.5 + 30, 3) - 0.5) * R * 0.16 * (1 - k ** 6);
  for (let j = 0; j <= D + B; j++) for (let i = 0; i <= A; i++) {
    const a = i / A * Math.PI * 2, r0 = rad(a); let r, y;
    if (j <= D) { const k = j / D; r = r0 * k; y = dome(k, a); }
    else { const w = (j - D) / B, sp = 0.55 + 0.95 * fbm(Math.cos(a) * 2.6 + seed * 3 + 60, Math.sin(a) * 2.6 + 60, 3); r = r0 * (1 + 0.05 * Math.sin(w * 9)) * Math.pow(1 - w, 0.72) * (0.86 + 0.34 * fbm(Math.cos(a) * 3 + 50 + seed, w * 6 + Math.sin(a) * 3 + 50, 3)); y = -depth * Math.pow(w, 1.15) * lerp(sp, 1.1, w * w); }
    pos.push(X + Math.cos(a) * r, Y + y, Z + Math.sin(a) * r);
  }
  for (let j = 0; j < D + B; j++) for (let i = 0; i < A; i++) { const p = j * (A + 1) + i, q = p + A + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return { g, X, R, at: (k, a) => new T.Vector3(X + Math.cos(a) * rad(a) * k, Y + dome(k, a), Z + Math.sin(a) * rad(a) * k) };
}

// ---------- Bird ----------
// Body, belly, wing, wing tip and beak colours per skin, plus what it wears (`hat`).
const LOOKS = {
  classic: ['#ffc21a', '#ffe58a', '#ffb81c', '#f59a16', '#f2601c'], band: ['#ffc21a', '#ffe58a', '#ffb81c', '#f59a16', '#f2601c', 'band', '#e0243a'],
  shades: ['#ffc21a', '#ffe58a', '#ffb81c', '#f59a16', '#f2601c', 'cap', '#2563eb'], gold: ['#e2a51e', '#ffe9a0', '#d8921a', '#a86a0a', '#c4600e'],
  fire: ['#ff6a1a', '#ffc85a', '#f04a12', '#b02408', '#ffd200'], ninja: ['#343a4e', '#565d78', '#272b3a', '#15171f', '#c2410c', 'band', '#e11d48'],
  cyborg: ['#a8b0c2', '#dfe4ee', '#858da2', '#5a6276', '#6b7387', 'antenna', '#ff2a4a'], king: ['#8b5cf6', '#c9baff', '#7442e0', '#4c1d95', '#f2601c', 'crown', '#f7c62f'],
  diamond: ['#7fe0ff', '#e8fcff', '#4fbbe8', '#2c86bd', '#3aa0d8'],
};
function featherTex(long) {
  return cutTex(64, 128, (g, w, h) => {
    const r = rng(long ? 5 : 9), half = (v) => { const tip = long ? 0.13 : 0.3, b = v > 1 - tip ? Math.sqrt(Math.max(0, 1 - ((v - (1 - tip)) / tip) ** 2)) : 1; return (long ? 0.42 : 0.46) * (0.35 + 0.65 * Math.min(1, v / 0.12)) * b * w; };
    g.lineCap = 'round';
    for (let k = 0; k < 520; k++) { const v = r(), sd = r() < 0.5 ? -1 : 1, y0 = h * (1 - v), L = half(Math.min(1, v + 0.05)) * (0.86 + 0.16 * r()); g.strokeStyle = `hsl(40 10% ${66 + 32 * r() - (long ? 14 : 30) * (1 - v)}%)`; g.lineWidth = 1.8; g.beginPath(); g.moveTo(w / 2, y0); g.quadraticCurveTo(w / 2 + sd * L * 0.6, y0 - h * 0.03, w / 2 + sd * L, y0 - h * 0.08); g.stroke(); }
    g.strokeStyle = '#fffdf6'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, h * 0.1); g.stroke();
  });
}
function makeBird(look, texS, texL, ghost) {
  const [cBody, cBelly, cWing, cTip, cBeak, hat, cHat] = LOOKS[look] || LOOKS.classic, bird = new T.Group(), r = rng(42), V = T.Vector3, own = [];
  const mk = (M, o) => { const m = new M({ ...o, ...(ghost ? { transparent: true, opacity: 0.42 } : {}) }); own.push(m); return m; };
  const mS = mk(T.MeshLambertMaterial, { map: texS, alphaTest: ghost ? 0.18 : 0.38, alphaToCoverage: !ghost, side: T.DoubleSide }), mL = mk(T.MeshLambertMaterial, { map: texL, alphaTest: ghost ? 0.18 : 0.38, alphaToCoverage: !ghost, side: T.DoubleSide, vertexColors: true });
  if (cBody === '#ffc21a') for (const m of [mS, mL]) m.color.setRGB(1.05, 1.62, 1.5);   // the warm sun turns the yellow bird orange
  // Feathers are lit as one soft body, the same from both sides, or their undersides go black.
  for (const m of [mS, mL]) { m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'normal=normalize(normalize(vNormal)*.9+(viewMatrix*vec4(.35,.8,.3,0.)).xyz*.5);'); }; m.customProgramCacheKey = () => 'feather'; }
  const HEAD = new V(0, 0.55, 0.8).normalize(), RUMP = new V(0, 0.1, -1), EYE = [1, -1].map((s) => new V(0.62 * s, 0.42, 0.66).normalize()), BEAK = new V(0, 0.02, 1).normalize();
  const surf = (d) => new V(d.x * 0.6, d.y * 0.6, d.z * 0.66).multiplyScalar(1 + 0.1 * Math.exp(-((d.angleTo(HEAD) / 0.75) ** 2)) + 0.14 * Math.exp(-((d.angleTo(RUMP) / 0.5) ** 2)));
  const geos = [], add = (g, m, sh) => { geos.push(g); const q = new T.Mesh(g, m); q.castShadow = !ghost && !!sh; bird.add(q); return q; };
  const ug = new T.SphereGeometry(1, 24, 16), up = ug.attributes.position;
  for (let i = 0; i < up.count; i++) { const q = surf(new V().fromBufferAttribute(up, i).normalize()).multiplyScalar(0.985); up.setXYZ(i, q.x, q.y, q.z); } ug.computeVertexNormals();
  add(ug, mk(T.MeshLambertMaterial, { color: new T.Color(cBody).multiplyScalar(0.85) }), true);
  // Body feathers.
  const list = [], N = ghost ? 700 : 3000;
  for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, th = i * 2.399963, s = Math.sqrt(1 - y * y), d = new V(Math.cos(th) * s, y, Math.sin(th) * s); if (EYE.some((e) => d.angleTo(e) < 0.28) || d.angleTo(BEAK) < 0.2) continue; list.push(d); }
  const fg = new T.PlaneGeometry(1, 1, 1, 2); fg.translate(0, 0.5, 0); { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.16 * p.getY(i) ** 2); fg.computeVertexNormals(); } geos.push(fg);
  const im = new T.InstancedMesh(fg, mS, list.length), M = new T.Matrix4(), c = new T.Color(), A = new T.Color(cBody), B = new T.Color(cBelly), big = ghost ? 1.9 : 1.32;
  list.forEach((d, i) => {
    const p = surf(d), t1 = new V(-d.y, d.x + 1e-4, 0).normalize(), t2 = d.clone().cross(t1), n = surf(d.clone().addScaledVector(t1, 0.02).normalize()).sub(p).cross(surf(d.clone().addScaledVector(t2, 0.02).normalize()).sub(p)).normalize(); if (n.dot(d) < 0) n.negate();
    const bk = new V(0, -0.25, -1).lerp(new V(0, -1, -0.25), smooth(-0.45, -0.9, d.z)); let f = bk.clone().addScaledVector(n, -bk.dot(n)); if (f.length() < 0.15) f = new V(0, -1, 0).addScaledVector(n, n.y); f.normalize().applyAxisAngle(n, (r() - 0.5) * 0.8);
    const lift = lerp(0.1 + 0.25 * r() * r(), 0.03 + 0.05 * r(), smooth(0.1, -0.7, d.z)), Y = f.multiplyScalar(Math.cos(lift)).addScaledVector(n, Math.sin(lift)).normalize(), X = Y.clone().cross(n).normalize(), Z = X.clone().cross(Y).normalize();
    const fr = smooth(-0.2, 0.9, d.z), len = lerp(0.33, 0.12, fr) * (0.75 + 0.5 * r()) * big, wid = len * lerp(0.44, 0.55, fr);
    M.makeBasis(X.multiplyScalar(wid), Y.multiplyScalar(len), Z.multiplyScalar(len)); M.setPosition(p.addScaledVector(n, -0.012)); im.setMatrixAt(i, M);
    c.copy(A).lerp(B, smooth(0.05, -0.75, d.y)).multiplyScalar(0.74 + 0.34 * r()); im.setColorAt(i, c);
  }); bird.add(im);
  // Flight feathers are merged per moving part: tail, arm, hand.
  const quill = (out, x, y, z, ang, len, wid, tilt, col) => { const g = new T.PlaneGeometry(1, 1, 1, 3); g.translate(0, 0.5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.12 * p.getY(i) ** 2); g.computeVertexNormals(); const q = new T.Object3D(); q.scale.set(wid, len, len); q.rotation.order = 'YXZ'; q.position.set(x, y, z); q.rotation.set(-Math.PI / 2 + tilt, ang, 0); q.updateMatrix(); g.applyMatrix4(q.matrix); const k = 0.9 + 0.2 * r(), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { a[i * 3] = col.r * k; a[i * 3 + 1] = col.g * k; a[i * 3 + 2] = col.b * k; } g.setAttribute('color', new T.BufferAttribute(a, 3)); out.push(g); };
  const W1 = new T.Color(cWing), W2 = new T.Color(cTip), tl = [], ar = [], ha = [], fan = (o, n, x1, z, len, w, y, a0, a1, col) => { for (let i = 0; i < n; i++) { const k = i / (n - 1); for (const s of [1, -1]) quill(o, -0.03 + x1 * k, y * s, z - 0.02 * k, lerp(a0, a1, k) + (r() - 0.5) * 0.1, len * (0.9 + 0.2 * r()), w, 0.05 * s, col); } };
  for (let i = -4; i <= 4; i++) quill(tl, i * 0.022, -Math.abs(i) * 0.012, 0, -i * 0.13, 0.86 - Math.abs(i) * 0.03, 0.24, 0.02, W2.clone().lerp(W1, 0.5));
  for (let j = 0; j < 3; j++) for (let i = -3; i <= 3; i++) quill(tl, i * 0.055, 0.07 + 0.045 * j - Math.abs(i) * 0.014, 0.13 + 0.09 * j, -i * 0.15, 0.42 - 0.06 * j, 0.2, 0.16 + 0.12 * j, A);
  for (let i = 0; i < 9; i++) { const k = i / 8; quill(ar, -0.04 + 0.48 * k, 0.003 * i, 0.04, lerp(0.02, 0.22, k), lerp(0.6, 0.72, k), 0.2, 0.02, W1); }
  for (let i = 0; i < 11; i++) { const k = i / 10; quill(ha, 0.02 + 0.34 * k, 0.004 * (10 - i), 0.04 - 0.02 * k, lerp(0.24, 1.3, k ** 0.9), 0.74 + 0.2 * Math.sin(k * 2.4), 0.17, 0.02, W1.clone().lerp(W2, k)); }
  fan(ar, 8, 0.5, 0.09, 0.4, 0.17, 0.025, 0.02, 0.22, W1); fan(ar, 10, 0.5, 0.14, 0.2, 0.13, 0.042, 0.05, 0.25, A); fan(ha, 9, 0.36, 0.08, 0.4, 0.14, 0.024, 0.24, 1.25, W1); fan(ha, 9, 0.36, 0.11, 0.19, 0.11, 0.036, 0.3, 1.1, A);
  const gT = merge(tl), gA = merge(ar), gH = merge(ha); geos.push(gT, gA, gH);
  const tail = new T.Mesh(gT, mL); tail.position.set(0, 0.02, -0.62); tail.castShadow = !ghost; bird.add(tail);
  const wings = [1, -1].map((sd) => { const arm = new T.Group(); arm.position.set(0.44 * sd, 0.16, 0.12); const inner = new T.Mesh(gA, mL); inner.scale.set(sd * 1.6, 1.6, 1.6); const hand = new T.Mesh(gH, mL); hand.position.set(0.44, 0, 0.05); inner.add(hand); arm.add(inner); inner.castShadow = hand.castShadow = !ghost; bird.add(arm); return { arm, hand, sd }; });
  // Face.
  const white = mk(T.MeshStandardMaterial, { color: '#fbfaf4', roughness: 0.15 }), black = mk(T.MeshStandardMaterial, { color: '#0b0806', roughness: 0.08 }), beak = mk(T.MeshStandardMaterial, { color: cBeak, roughness: 0.35 });
  EYE.forEach((d, k) => { const p = surf(d).multiplyScalar(0.9), look2 = new V(k ? -0.55 : 0.55, 0.08, 0.77).normalize(), b = add(new T.SphereGeometry(0.185, 20, 14), white), i = add(new T.SphereGeometry(0.1885, 18, 8, 0, 6.2832, 0, 0.54), black); b.position.copy(p); i.position.copy(p); i.quaternion.setFromUnitVectors(new V(0, 1, 0), look2); });
  for (const [sx, sy, sz, y, z] of [[0.185, 0.085, 0.27, 0.045, 0.66], [0.155, 0.06, 0.21, -0.05, 0.64]]) { const b = add(new T.SphereGeometry(1, 18, 12), beak); b.scale.set(sx, sy, sz); b.position.set(0, y, z); }
  if (hat && !ghost) {
    const hm = mk(T.MeshStandardMaterial, { color: cHat, roughness: hat === 'crown' ? 0.25 : 0.7, metalness: hat === 'crown' ? 0.8 : 0, side: T.DoubleSide });
    if (hat === 'band') { const b = add(new T.TorusGeometry(0.62, 0.06, 8, 36), hm, true); b.rotation.x = Math.PI / 2 + 0.25; b.position.set(0, 0.36, 0.1); b.scale.set(1, 1.06, 1.7); for (const s of [1, -1]) { const t = add(new T.BoxGeometry(0.09, 0.02, 0.5), hm, true); t.position.set(0.07 * s, 0.42, -0.68); t.rotation.set(-0.35, 0.28 * s, 0); } }
    if (hat === 'cap') { const b = add(new T.SphereGeometry(0.66, 24, 12, 0, 6.2832, 0, 1.12), hm, true); b.position.set(0, 0.2, 0.12); const v2 = add(new T.CylinderGeometry(0.34, 0.34, 0.035, 24), hm, true); v2.position.set(0, 0.5, -0.6); v2.rotation.x = -0.25; v2.scale.z = 1.1; }
    if (hat === 'crown') { const g = new T.CylinderGeometry(0.36, 0.3, 0.3, 30, 1, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, 0.1 + 0.2 * Math.abs(((i % 31) % 5) - 2.5) / 2.5); g.computeVertexNormals(); add(g, hm, true).position.set(0, 0.76, 0.16); }
    if (hat === 'antenna') { const s = add(new T.CylinderGeometry(0.018, 0.018, 0.34, 6), white); s.position.set(0, 0.82, 0.1); const b = add(new T.SphereGeometry(0.06, 10, 8), mk(T.MeshBasicMaterial, { color: cHat })); b.position.set(0, 1.0, 0.1); }
  }
  bird.flap = (ph, amp) => { const a = Math.sin(ph) * 0.75 * amp + 0.12, b = Math.sin(ph - 0.9) * 0.6 * amp; for (const w of wings) { w.arm.rotation.z = a * w.sd; w.arm.rotation.x = Math.cos(ph) * 0.16 * amp; w.hand.rotation.z = b; } tail.rotation.x = -0.6 + Math.sin(ph - 1.2) * 0.07 * amp; };
  bird.heat = (k) => { for (const m of own) if (m.emissive) m.emissive.setRGB(0.4 * k, 0, 0); for (const m of [mS, mL]) m.color.setRGB(1, 1 - 0.75 * k, 1 - 0.6 * k); };
  bird.dispose = () => { geos.forEach((g) => g.dispose()); own.forEach((m) => m.dispose()); im.dispose(); };
  bird.flap(0, 1); return bird;
}

function pipeGeo() {                     // mouth at y = 0, body running down
  const R = 0.72, L = 0.88, h = 0.56, b = 0.06, pr = [], arc = (cx, cy, a0, a1) => { for (let i = 0; i <= 3; i++) { const a = lerp(a0, a1, i / 3); pr.push(new T.Vector2(cx + Math.cos(a) * b, cy + Math.sin(a) * b)); } };
  pr.push(new T.Vector2(0.6, -1.6), new T.Vector2(0.6, -b)); arc(0.6 + b, -b, Math.PI, Math.PI / 2); arc(L - b, -b, Math.PI / 2, 0); arc(L - b, -h + b, 0, -Math.PI / 2); pr.push(new T.Vector2(R + 0.02, -h), new T.Vector2(R, -h - 0.04), new T.Vector2(R, -3.0));
  return new T.LatheGeometry(pr, 36);
}

export async function create(W, H) {
  T = T || await import(THREE_URL);
  const V = T.Vector3, canvas = document.createElement('canvas'), R = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  R.setPixelRatio(1); R.toneMapping = T.NeutralToneMapping; R.toneMappingExposure = 0.96;   // keeps colours full (ACES greyed the sky and the grass)
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(64, W / H, 0.1, 600), sunDir = new V(0.62, 0.66, 0.42).normalize(), r = rng(23); scene.fog = new T.FogExp2(HAZE, 0.0078);

  // One tileable noise picture feeds every surface.
  const nT = pixels(256, (x, y) => { const u = x / 256, v = y / 256; return [fbm(u * 8, v * 8, 4, 8) * 255, fbm(u * 13 + 13 * 3, v * 13, 4, 13) * 255, fbm(u * 6 + 6 * 9, v * 6 + 6 * 5, 5, 6) * 255, fbm(u * 5 + 5 * 17, v * 5 + 5 * 3, 4, 5) * 255]; }, false); await breathe();

  // Sky: drawn once into a cube.
  const skyM = new T.ShaderMaterial({ side: T.BackSide, uniforms: { nT: { value: nT } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform sampler2D nT; void main(){ vec3 n=normalize(d); float y=n.y; vec3 c=mix(vec3(.42,.76,.98),vec3(.02,.19,.80),pow(clamp(y*1.25,0.,1.),.62)); c=mix(c,vec3(1.,.93,.80),.55*exp(-abs(y+.02)*9.));
      vec2 p=n.xz/(abs(n.y)+.22); float f=texture2D(nT,p*vec2(.09,.26)).r*.65+texture2D(nT,p*vec2(.3,.7)).g*.35; c=mix(c,vec3(1.08),smoothstep(.50,.74,f)*.55*smoothstep(.08,.35,y)); if(y<0.) c=mix(c,vec3(.80,.90,.97),smoothstep(0.,-.12,y)); gl_FragColor=vec4(c,1.); }` });
  const es = new T.Scene(); es.add(new T.Mesh(new T.SphereGeometry(50, 32, 24), skyM));
  const cube = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType, generateMipmaps: false }); new T.CubeCamera(0.1, 100, cube).update(R, es); scene.background = cube.texture;
  const pm = new T.PMREMGenerator(R); scene.environment = pm.fromCubemap(cube.texture).texture; scene.environmentIntensity = 0.7; pm.dispose(); await breathe();
  const sun = new T.DirectionalLight('#ffe6b8', 4.4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.001; sun.shadow.normalBias = 0.11; Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 18, bottom: -16, near: 1, far: 90 });
  scene.add(sun, sun.target, new T.HemisphereLight('#cfe8ff', '#a8a888', 1.9));

  // Shared pictures and materials.
  const leafT = cutTex(256, 256, (g, w) => { const z = rng(80); for (let k = 0; k < 95; k++) { const a = z() * 6.283, d = Math.sqrt(z()) * w * 0.38, L = w * (0.08 + 0.05 * z()), li = 30 + 34 * (k / 95) + 10 * z(); g.save(); g.translate(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d); g.rotate(a + (z() - 0.5) * 1.8); g.fillStyle = `hsl(${80 + 16 * (z() - 0.5)} 62% ${li}%)`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.5, -L * 0.48, L * 1.1, 0); g.quadraticCurveTo(L * 0.5, L * 0.48, 0, 0); g.fill(); g.restore(); } });
  const pinkT = cutTex(256, 256, (g, w) => { const z = rng(8); for (let k = 0; k < 120; k++) { const a = z() * 6.283, d = Math.sqrt(z()) * w * 0.4, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, s = 9 + 6 * z(); g.fillStyle = `hsl(${338 + 14 * z()} 88% ${72 + 20 * z()}%)`; for (let e = 0; e < 5; e++) { const t = e * 1.257 + a; g.beginPath(); g.arc(x + Math.cos(t) * s * 0.55, y + Math.sin(t) * s * 0.55, s * 0.5, 0, 6.3); g.fill(); } g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(x, y, s * 0.22, 0, 6.3); g.fill(); } });
  const petalT = cutTex(64, 64, (g) => { g.translate(32, 32); for (let k = 0; k < 6; k++) { g.rotate(Math.PI / 3); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, -17, 9, 14, 0, 0, 6.3); g.fill(); } g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(0, 0, 7, 0, 6.3); g.fill(); });
  const cloudT = (() => { const N = 192, Z = N / 128, D = new Float32Array(N * N), z = rng(5), puffs = Array.from({ length: 13 }, () => { const a = z() * 2 - 1; return [0.5 + a * 0.32, 0.6 - 0.2 * (1 - a * a) * z(), 0.09 + 0.12 * (1 - Math.abs(a)) * (0.5 + z() * 0.6)]; });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N; let d = 0; for (const [px, py, pr] of puffs) d = Math.max(d, 1 - Math.hypot(u - px, (v - py) * 1.15) / pr); d += (fbm(u * 9 + 15, v * 9, 4) - 0.52) * 1.25; D[y * N + x] = d * smooth(0.86, 0.68, v) * smooth(0, 0.1, Math.min(u, 1 - u, v, 1 - v)); }
    const at = (x, y) => D[clamp(y, 0, N - 1) * N + clamp(x, 0, N - 1)];
    return pixels(N, (x, y) => { let o = 0; for (let s = 1; s <= 6; s++) o += clamp(at(Math.round(x + s * 2 * Z), Math.round(y - s * 2.5 * Z)) * 1.3); const L = clamp(1.08 - o * 0.115 + (0.55 - y / N) * 0.35); return [lerp(146, 255, L), lerp(174, 252, L), lerp(208, 246, L), smooth(0.02, 0.34, at(x, y)) * 255]; }); })(); await breathe();
  // The sea of clouds below: a tileable picture of billows lit from one side.
  const seaT = (() => { const N = 256, D = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * 5, v = y / N * 5, b = 1 - Math.abs(fbm(u, v, 4, 5) * 2 - 1); D[y * N + x] = 0.6 * b + 0.4 * fbm(u + 5, v + 10, 4, 5); } const at = (x, y) => D[((y + N) % N) * N + ((x + N) % N)]; const t = pixels(N, (x, y) => { const L = clamp(0.62 + (at(x, y) - at(x + 5, y - 5)) * 2.6 + (at(x, y) - 0.62) * 1.3); return [lerp(150, 255, L), lerp(186, 253, L), lerp(222, 250, L), 255]; }); t.anisotropy = 8; return t; })(); await breathe();

  const landM = detail(new T.MeshLambertMaterial({ side: T.DoubleSide }), nT, LAND, '.16', 'land'), barkM = new T.MeshLambertMaterial({ color: '#6b4a33' });
  const leafM = new T.MeshLambertMaterial({ map: leafT, alphaTest: 0.36, alphaToCoverage: true, side: T.DoubleSide }), pinkM = new T.MeshLambertMaterial({ map: pinkT, alphaTest: 0.36, alphaToCoverage: true, side: T.DoubleSide }), grassM = new T.MeshLambertMaterial({ side: T.DoubleSide }), flowerM = new T.MeshLambertMaterial({ map: petalT, alphaTest: 0.42, alphaToCoverage: true, side: T.DoubleSide });
  // Grass is lit like the ground it grows from (blades seen from behind went black), dark at the root, light at the tip.
  grassM.onBeforeCompile = (o) => {
    o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTip;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTip=position.y;');
    o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(vec3(.62,.66,.6),vec3(1.5,1.4,1.15),vTip);').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz*1.6+normal*.55);');
  }; grassM.customProgramCacheKey = () => 'grass';
  const fallM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { t: { value: 0 }, nT: { value: nT } }, vertexShader: 'varying vec2 u; varying float z; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); z=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying vec2 u; varying float z; uniform float t; uniform sampler2D nT; void main(){ float s=texture2D(nT,vec2(u.x*1.1,u.y*.35+t*.22)).r, f=texture2D(nT,vec2(u.x*2.3,u.y*.6+t*.36)).g, w=.16*u.y; float e=smoothstep(0.,.22,u.x-w+.2*(s-.5))*smoothstep(1.,.78,u.x+w+.2*(f-.5)); float a=e*(.45+.75*smoothstep(.36,.6,s*.6+f*.4))*smoothstep(0.,.55,u.y+.25*(s-.5)); vec3 c=mix(vec3(.52,.76,.86),vec3(1.),smoothstep(.34,.58,s*.5+f*.5)); c=mix(c,vec3(.76,.88,.95),1.-exp(-z*.008)); gl_FragColor=vec4(c,clamp(a,0.,.95));\n#include <colorspace_fragment>\n}' });
  const cloudM = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { m: { value: cloudT } }, vertexShader: 'varying vec2 u; varying float z; varying float h; void main(){ u=uv; vec4 q=modelMatrix*instanceMatrix*vec4(position,1.), p=viewMatrix*q; h=q.y; z=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying vec2 u; varying float z; varying float h; uniform sampler2D m; void main(){ vec4 c=texture2D(m,u); c.a*=smoothstep(-14.8,-9.5,h); c.rgb=mix(c.rgb,vec3(.66,.83,.92),1.-exp(-z*.0065)); c.a*=smoothstep(6.,24.,z)*(1.-smoothstep(150.,205.,z))*.95; if(c.a<.01) discard; gl_FragColor=c;\n#include <colorspace_fragment>\n}' });

  // ---------- The world: five chunks that move ahead as you pass them ----------
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), C = new T.Color(), F = new V(0, 0, 1), card = new T.PlaneGeometry(1, 1);
  const blade = new T.BufferGeometry(); blade.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0.25], 3)); blade.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0.3, 0, 1, 0.3, 0, 1, 0.3], 3)); blade.setIndex([0, 1, 2]);
  const cols = ['#ffffff', '#ff5b8a', '#ffd02e', '#a66bff', '#ff6a3c'], chunks = [];
  const r2 = rng(61);                    // later additions draw from here, so the islands stay where they were
  for (let c = 0; c < CHUNKS; c++) {
    const G = new T.Group(), isl = [], trunks = [[], []], falls = [], bag = { leaf: [[], []], pink: [[], []], grass: [[], []], flower: [[], []], cloud: [[], []] }; let R2 = 0; const put = (k) => bag[k][R2].push([M.clone(), C.clone()]);   // [the rest, the big islands on the right], see `trimmed`
    const blob = (k, p, rx, ry, n, size, li) => { for (let i = 0; i < n; i++) { const d = new V(r() * 2 - 1, r() * 2 - 0.7, r() * 2 - 1).normalize(), q = 0.7 + 0.34 * r(), s = size * (0.8 + 0.6 * r()); Q.setFromUnitVectors(F, d.clone().add(new V((r() - 0.5) * 0.9, 0.4 + (r() - 0.5) * 0.9, (r() - 0.5) * 0.9)).normalize()).multiply(new T.Quaternion().setFromAxisAngle(F, r() * 6.28)); M.compose(new V(p.x + d.x * rx * q, p.y + d.y * ry * q, p.z + d.z * rx * q), Q, new V(s, s, s)); C.setScalar(li * (0.66 + 0.34 * (d.y * 0.5 + 0.5)) + 0.1 * r()); put(k); } };
    // Local z runs 0..-CHUNK; the path is periodic over the whole loop, so chunk c always sees the same bend.
    for (let i = 0; i < 7; i++) { const s = i % 2 ? 1 : -1, z = -(i + r() * 0.6) * CHUNK / 7, R0 = 1.8 + 2.1 * r(), I = island(pathX(z - c * CHUNK) + s * (R0 + (s > 0 ? SIDE + 4.2 : 4) + 4.5 * r()), -1.4 + 5.6 * r(), z, R0, R0 * (1.5 + r()), c * 10 + i + 1); I.near = true; isl.push(I); if (i % 4 === 1) falls.push(I); }
    for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, z = -(i + r()) * CHUNK / 4, R0 = 5.5 + 5.5 * r(), I = island(s * (20 + 20 * r()), -5 + 15 * r(), z, R0, R0 * (1.1 + 0.7 * r()), c * 10 + i + 80); isl.push(I); if (i % 2) falls.push(I); }
    for (const I of isl) {
      R2 = !I.near && I.X > 0 ? 1 : 0;
      const nt = I.near ? (I.R > 2.6 ? 2 : 1) : 3;
      for (let k = 0; k < nt; k++) { const p = I.at(0.15 + 0.5 * r(), r() * 6.283), h = I.near ? 1.7 + 1.4 * r() : 3 + 2.5 * r(), kind = r() < 0.36 ? 'pink' : 'leaf', g = new T.CylinderGeometry(h * 0.03, h * 0.075, h, 6, 3), a = g.attributes.position, lean = (r() - 0.5) * h * 0.4; for (let j = 0; j < a.count; j++) { const q = a.getY(j) / h + 0.5; a.setX(j, a.getX(j) + lean * q * q); } g.translate(p.x, p.y + h / 2 - 0.15, p.z); g.computeVertexNormals(); trunks[R2].push(g); for (let b = 0; b < 4; b++) { const t = r() * 6.283, d = b ? h * 0.27 : 0; blob(kind, new V(p.x + lean + Math.cos(t) * d, p.y + h + (r() - 0.35) * h * 0.2, p.z + Math.sin(t) * d), h * 0.33, h * 0.24, 17, h * 0.33, kind === 'pink' ? 0.95 : 0.9); } }
      for (let k = 0; k < 3; k++) blob('leaf', I.at(0.6 + 0.3 * r(), r() * 6.283), I.near ? 0.5 : 1.1, I.near ? 0.35 : 0.8, 9, I.near ? 0.6 : 1.3, 0.82);
      if (!I.near) continue;
      for (let i = 0; i < 420; i++) { M.compose(I.at(Math.sqrt(r()) * 0.985, r() * 6.283), Q.setFromEuler(E.set((r() - 0.5) * 0.9, r() * 6.3, (r() - 0.5) * 0.9)), new V(0.06, 0.2 + 0.24 * r(), 0.3)); C.setHSL(0.215 + 0.06 * r(), 0.68, 0.2 + 0.2 * r()); put('grass'); }
      for (let i = 0; i < 260; i++) { M.compose(I.at(Math.sqrt(r2()) * 0.985, r2() * 6.283), Q.setFromEuler(E.set((r2() - 0.5) * 0.8, r2() * 6.3, (r2() - 0.5) * 0.8)), new V(0.045, 0.12 + 0.2 * r2(), 0.2)); C.setHSL(0.225 + 0.06 * r2(), 0.66, 0.16 + 0.2 * r2()); put('grass'); }
      for (let i = 0; i < 36; i++) { const p = I.at(Math.sqrt(r()) * 0.95, r() * 6.283), s = 0.15 + 0.12 * r(); p.y += 0.2 + 0.12 * r(); M.compose(p, Q.setFromEuler(E.set(-0.9 + (r() - 0.5) * 1.2, (r() - 0.5) * 1.6, 0)), new V(s, s, s)); C.set(cols[Math.floor(noise(p.x * 0.6 + 40, p.z * 0.6 + 90) * 9 + r()) % 5]); put('flower'); }
    }
    R2 = 0; const cl = []; for (let i = 0; i < 9; i++) { const s = 16 + 22 * r(); cl.push([(r() - 0.5) * 150, -12 - 4 * r(), -r() * CHUNK, s]); } for (let i = 0; i < 5; i++) { const s = 10 + 16 * r(); cl.push([(r() < 0.5 ? -1 : 1) * (18 + 50 * r()), -2 + 26 * r(), -r() * CHUNK, s]); }
    cl.sort((a, b) => a[2] - b[2]).forEach((q) => { M.compose(new V(q[0], q[1], q[2]), Q.identity(), new V(q[3] * (r() < 0.5 ? -1 : 1), q[3] * 0.62, 1)); C.set('#fff'); put('cloud'); });
    const big = (I) => !I.near && I.X > 0, count = (gs) => gs.reduce((n, g) => n + g.index.count, 0), lands = [isl.filter((I) => !big(I)), isl.filter(big)].map((a) => a.map((I) => I.g)), land = new T.Mesh(merge(lands.flat()), landM), wood = new T.Mesh(merge(trunks.flat()), barkM); G.trim = [[land, count(lands[0])], [wood, count(trunks[0])]]; land.castShadow = land.receiveShadow = wood.castShadow = true; G.add(land, wood);
    for (const [k, g, m, sh] of [['leaf', card, leafM, 1], ['pink', card, pinkM, 1], ['grass', blade, grassM, 0], ['flower', card, flowerM, 0], ['cloud', card, cloudM, 0]]) { const all = bag[k].flat(); if (!all.length) continue; const im = new T.InstancedMesh(g, m, all.length); G.trim.push([im, bag[k][0].length, all.length]); all.forEach(([a, b], i) => { im.setMatrixAt(i, a); if (k !== 'cloud') im.setColorAt(i, b); }); im.castShadow = !!sh; im.receiveShadow = k === 'grass'; if (k === 'cloud') im.renderOrder = 1; im.computeBoundingSphere(); G.add(im); }
    const fg = falls.map((I) => { const a = Math.PI / 2 + (I.X > 0 ? 0.55 : -0.55), p = I.at(0.97, a), w = I.near ? 0.9 : 2.6, L = I.near ? 7 : 20, g = new T.PlaneGeometry(w, 1, 2, 8), b = g.attributes.position, o = new V(Math.cos(a), 0, Math.sin(a)); for (let i = 0; i < b.count; i++) { const v = 0.5 - b.getY(i), x = b.getX(i) * (1 + v * 0.7), k = Math.sqrt(v) * (I.near ? 0.9 : 2.2); b.setXYZ(i, p.x - o.z * x + o.x * k, p.y + 0.04 - v * L, p.z + o.x * x + o.z * k); } return g; }); const fm = new T.Mesh(merge(fg), fallM); fm.renderOrder = 3; G.add(fm); G.trim.push([fm, count(fg.filter((g, i) => !big(falls[i])))]);
    scene.add(G); chunks.push(G); await breathe();
  }
  const seaM = new T.MeshBasicMaterial({ map: seaT }); seaT.repeat.set(9, 9); const TILE = 640 / 9, sea = new T.Mesh(new T.PlaneGeometry(640, 640), seaM); sea.rotation.x = -Math.PI / 2; sea.position.y = -15; scene.add(sea);
  const bow = new T.Mesh(new T.RingGeometry(46, 54, 60, 1, 0, Math.PI), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec2 p; void main(){ p=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 p; void main(){ float k=(length(p)-46.)/8.; vec3 c=clamp(abs(mod((1.-k)*.78*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); gl_FragColor=vec4(mix(c,vec3(1.),.25),.22*sin(k*3.14159)*smoothstep(0.,22.,p.y)); }' })); scene.add(bow);

  // ---------- Pipes, boxes, hoops ----------
  const pg = pipeGeo(), plugG = new T.CircleGeometry(0.61, 24); plugG.rotateX(-Math.PI / 2); plugG.translate(0, -1.5, 0);
  const pipeM = Object.fromEntries([['green', '#25b02c', 0.05], ['steel', '#4d6a85', 0.2]].map(([k, c, m]) => [k, detail(new T.MeshStandardMaterial({ color: c, roughness: 0.27, metalness: m, side: T.DoubleSide }), nT, PIPE, '.012', 'pipe')])), dark = new T.MeshBasicMaterial({ color: '#041003' });
  const bases = [0, 1, 2].map((k) => { const a = island(0, -2.3, 0, 1.75, 3.1, 100 + k, 28).g, b = island(0, 5.5, 0, 2.7, 1.5, 150 + k, 28).g; return [a, b]; });
  const pool = Array.from({ length: 7 }, (_, i) => { const mk = (up) => { const G = new T.Group(), p = new T.Mesh(pg, pipeM.green), d = new T.Mesh(plugG, dark), l = new T.Mesh(bases[i % 3][up], landM); if (up) { p.rotation.x = Math.PI; d.rotation.x = Math.PI; if (up) p.scale.y = 1.9; } p.castShadow = l.castShadow = p.receiveShadow = l.receiveShadow = true; G.add(p, d, l); scene.add(G); return { G, p }; }; return { lo: mk(0), up: mk(1) }; });
  // A sheet of light in each gap: green when you're level with it, amber when you have to move.
  const gateT = cutTex(64, 64, (g) => { const f = g.createLinearGradient(0, 0, 0, 64); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.3, 'rgba(255,255,255,.35)'); f.addColorStop(0.7, 'rgba(255,255,255,.35)'); f.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); });
  for (const o of pool) { o.gateM = new T.MeshBasicMaterial({ map: gateT, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false, toneMapped: false }); o.gate = new T.Mesh(card, o.gateM); o.gate.renderOrder = 4; scene.add(o.gate); }
  // The light trail: from the bird through the gaps ahead. Flat = you're level, a bend = move. One tube whose centre line
  // is rewritten every frame, drawn three times (white core, colour, glow), with beads that drift towards the bird.
  const TN = 72, TR = 7, tg = new T.BufferGeometry(), tp = new Float32Array((TN + 1) * TR * 3), tn = new Float32Array(tp.length), ti = [];
  for (let i = 0; i < TN; i++) for (let j = 0; j < TR; j++) { const a = i * TR + j, b = i * TR + (j + 1) % TR; ti.push(a, a + TR, b, b, a + TR, b + TR); }
  tg.setIndex(ti); tg.setAttribute('position', new T.BufferAttribute(tp, 3).setUsage(T.DynamicDrawUsage)); tg.setAttribute('off', new T.BufferAttribute(tn, 3).setUsage(T.DynamicDrawUsage));
  const trail = new T.Group(), trailC = { value: new T.Color() }; scene.add(trail);
  for (const [rad, op, core] of [[0.26, 0.2, 0], [0.12, 0.62, 0], [0.05, 1, 1]]) { const q = new T.Mesh(tg, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: core ? { value: new T.Color('#ffffff') } : trailC, r: { value: rad }, o: { value: op } }, vertexShader: 'attribute vec3 off; uniform float r; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position+off*r,1.); }', fragmentShader: 'uniform vec3 c; uniform float o; void main(){ gl_FragColor=vec4(c,o);\n#include <colorspace_fragment>\n}' })); q.frustumCulled = false; q.renderOrder = 6; trail.add(q); }
  const beadM = new T.MeshBasicMaterial({ toneMapped: false, fog: false }), beads = new T.InstancedMesh(new T.SphereGeometry(0.17, 12, 8), beadM, 24); beads.frustumCulled = false; beads.renderOrder = 7; trail.add(beads);
  // Where to be at each distance ahead: hold your height if it fits the next gap, else go to the nearest height that does.
  function planTrail(s) {
    let h = s.y; const kn = [[0, h]];
    for (const p of s.pipes) {
      if (p.x + p.w <= s.x + 4 * s.unit) continue;
      const m = Math.min(78 * s.unit, (p.bottom - p.top) * 0.35), t = clamp(h, p.top + m, p.bottom - m), x0 = kn[kn.length - 1][0];
      let x1 = lerp(x0, p.x - s.x - 10 * s.unit, 0.85);
      for (const e of s.extras) if (e.kind === 'box' && e.x - s.x > x0 && e.x < p.x) x1 = Math.min(x1, e.x - e.s / 2 - 30 * s.unit - s.x);   // clear of a box before reaching it
      kn.push([Math.max(x0 + 1, x1), t], [Math.max(x0 + 2, p.x + p.w - s.x + 10 * s.unit), t]); h = t;
    }
    return kn;
  }
  const along = (kn, px) => { for (let i = 1; i < kn.length; i++) if (px <= kn[i][0]) { const a = kn[i - 1], b = kn[i]; return lerp(a[1], b[1], smooth(a[0], b[0], px)); } return kn[kn.length - 1][1]; };
  // The player, cut out of the camera picture (takeCutout() in script.js), doing the reps on an island of their own that
  // flies along in the lower left. `me` = { img, mask (canvases), v (counts up), cx, foot (where they touch the ground,
  // 0..1 of the picture), tall (picture height in world units) }.
  const meG = new T.Group(), meTex = () => { const t = new T.CanvasTexture(document.createElement('canvas')); t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t; }; scene.add(meG);
  const meU = { a: { value: meTex() }, m: { value: meTex() } }; let meV = -1;
  { const I = island(0, 0, 0, 1.7, 2.8, 207, 72), l = new T.Mesh(I.g, landM); l.receiveShadow = true; meG.add(l);
    const q = rng(35), n = 5200, g = new T.InstancedMesh(blade, grassM, n); for (let i = 0; i < n; i++) { const k = Math.sqrt(q()) * 0.99, e = smooth(0.35, 1, k); g.setMatrixAt(i, M.compose(I.at(k, q() * 6.283), Q.setFromEuler(E.set((q() - 0.5) * 0.9, q() * 6.3, (q() - 0.5) * 0.9)), new V(0.023, 0.045 + 0.05 * q() + 0.07 * e * q(), 0.09))); g.setColorAt(i, C.setHSL(0.225 + 0.055 * q(), 0.68, 0.17 + 0.2 * q())); } g.receiveShadow = true; g.frustumCulled = false; meG.add(g); }
  const meShade = new T.Mesh(new T.PlaneGeometry(2.5, 2.2), new T.MeshBasicMaterial({ map: cutTex(128, 128, (g) => { const f = g.createRadialGradient(64, 64, 6, 64, 64, 62); f.addColorStop(0, 'rgba(8,24,8,.75)'); f.addColorStop(1, 'rgba(8,24,8,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128); }), color: '#081808', transparent: true, depthTest: false, depthWrite: false, fog: false }));
  meShade.rotation.x = -Math.PI / 2; meShade.position.set(0, 0.12, 0.1); meShade.renderOrder = 20; meG.add(meShade);
  const meMan = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: meU, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    // The mask is coarse: smooth it, cut a touch inside, take the edge's colour from further in (no rim of the room), sharpen the picture a little.
    fragmentShader: `uniform sampler2D a,m; varying vec2 u; float M(vec2 o){ return texture2D(m,u+o).a; }
void main(){ vec2 e=1.6/vec2(textureSize(m,0)), p=1./vec2(textureSize(a,0)); float r=M(vec2(e.x,0.)), l=M(vec2(-e.x,0.)), t=M(vec2(0.,e.y)), b=M(vec2(0.,-e.y)), q=(M(vec2(0.))*2.+r+l+t+b+.5*(M(e)+M(-e)+M(vec2(e.x,-e.y))+M(vec2(-e.x,e.y))))/8.;
float k=smoothstep(.34,.58,q)*min(1.,min(min(u.x,1.-u.x),1.-u.y)*60.); if(k<.01) discard; vec2 g=vec2(r-l,t-b); float s=length(g); vec2 w=u+(s>.02?g/s*e*2.6*(1.-smoothstep(.55,.95,q)):vec2(0.));
vec3 c=texture2D(a,w).rgb, f=.25*(texture2D(a,w+vec2(p.x,0.)).rgb+texture2D(a,w-vec2(p.x,0.)).rgb+texture2D(a,w+vec2(0.,p.y)).rgb+texture2D(a,w-vec2(0.,p.y)).rgb); c=clamp(c+(c-f)*.7,0.,1.)*1.08; gl_FragColor=vec4(mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.12),k); }` }));
  meMan.renderOrder = 21; meMan.frustumCulled = false; meG.add(meMan);
  { // tufts over the hands and feet, where a cut-out is always ragged
    const r = rng(77), n = 1000, m = grassM.clone(), g = new T.InstancedMesh(blade, m, n), Q = new T.Quaternion(), U = new V(0, 1, 0), C = new T.Color(); m.onBeforeCompile = grassM.onBeforeCompile; m.customProgramCacheKey = grassM.customProgramCacheKey; m.transparent = true; m.depthTest = false;
    for (let i = 0; i < n; i++) { Q.setFromAxisAngle(U, r() * 6.28); g.setMatrixAt(i, new T.Matrix4().compose(new V((i % 2 ? 0.74 : -0.74) + (r() + r() - 1) * 0.42, -0.03, 0.98 + r() * 0.3), Q, new V(0.028, 0.08 + r() * 0.13, 0.16))); g.setColorAt(i, C.setHSL(0.225 + r() * 0.055, 0.68, 0.17 + r() * 0.2)); }
    g.renderOrder = 22; g.frustumCulled = false; meG.add(g);
  }
  function takeMe(me) {                    // new camera picture and mask -> textures
    if (me.img && me.v !== meV) { meV = me.v; for (const [u, c] of [[meU.a, me.img], [meU.m, me.mask]]) { const t = u.value; if (t.image !== c || t.w0 !== c.width || t.h0 !== c.height) { t.dispose(); t.image = c; t.w0 = c.width; t.h0 = c.height; } t.needsUpdate = true; } }
  }
  function placeMe(me, now, m) {
    meG.visible = !!me; if (!me) return;
    takeMe(me); cam.updateMatrixWorld(); const d = new V(m ? m.x : -0.383, m ? m.y : -0.656, 0.5).unproject(cam).sub(cam.position).normalize(); meG.position.copy(cam.position).addScaledVector(d, 6.3); meG.position.y += Math.sin(now * 1.3) * 0.04;
    meG.rotation.y = Math.atan2(cam.position.x - meG.position.x, cam.position.z - meG.position.z);
    const h = me.tall, w = h * (me.img ? me.img.width / me.img.height : 0.5); meMan.scale.set(w, h, 1); meMan.position.set((0.5 - me.cx) * w, h * (me.foot - 0.5) - 0.12, 1.05);
  }
  // Plank: slim pipes, the same width as the 2D game's (half a unit of radius at the lip, sized in renderSide()).
  const slimG = (() => { const p = [], b = 0.05, arc = (x, y, a) => { for (let i = 0; i <= 4; i++) { const q = a - Math.PI / 2 * i / 4; p.push(new T.Vector2(x + Math.cos(q) * b, y + Math.sin(q) * b)); } }; p.push(new T.Vector2(0.33, -1.4), new T.Vector2(0.33, -b)); arc(0.33 + b, -b, Math.PI); arc(0.5 - b, -b, Math.PI / 2); arc(0.5 - b, -0.32 + b, 0); p.push(new T.Vector2(0.4, -0.32), new T.Vector2(0.4, -20)); return new T.LatheGeometry(p, 40); })();
  const slim = Array.from({ length: 7 }, () => [0, 1].map((up) => { const q = new T.Mesh(slimG, pipeM.green); if (up) q.rotation.x = Math.PI; q.visible = false; scene.add(q); return q; }));
  const skyBg = scene.background; let side = false, bw = 0, bh = 0;
  // Plank in the sky: a wide island across the picture, the player cut out at the size the camera sees them, their shadow.
  const lieG = new T.Group(), far = 1.5; lieG.visible = false; scene.add(lieG);
  { const l = new T.Mesh(island(0, 0, 0, 1.7, 2.3, 207, 40).g, landM); l.scale.set(1.35, 1, 2.3); l.receiveShadow = true; lieG.add(l);
    const q = rng(31), n = 700, g = new T.InstancedMesh(blade, grassM, n), U = new V(0, 1, 0); for (let i = 0; i < n; i++) { Q.setFromAxisAngle(U, q() * 6.28); g.setMatrixAt(i, M.compose(new V(0.55 + q() * 1.2, 0.02, (q() - 0.5) * 6), Q, new V(0.12, 0.12 + q() * 0.16, 0.12))); g.setColorAt(i, C.setHSL(0.24 + q() * 0.06, 0.68, 0.16 + q() * 0.16)); } g.frustumCulled = false; lieG.add(g); }
  const lieMan = new T.Mesh(card, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: meU, vertexShader: meMan.material.vertexShader, fragmentShader: meMan.material.fragmentShader.replace('min(min(u.x,1.-u.x),1.-u.y)*60.', '(1.-u.y)*60.') }));   // the screen's own sides cut them off, no fading there
  const lieShade = new T.Mesh(card, meShade.material.clone()); lieShade.material.depthTest = true; lieShade.material.opacity = 0.6; lieShade.renderOrder = -2; lieMan.renderOrder = -1;
  for (const o of [lieMan, lieShade]) { o.rotation.y = Math.PI / 2; o.visible = false; o.frustumCulled = false; scene.add(o); }
  // Seen from the side (plank), the big islands on the right would fly between the camera and the player: they're last in every list, so leave them off.
  const trimmed = (on) => chunks.forEach((G) => G.trim.forEach(([o, n, all]) => { if (all) o.count = on ? n : all; else o.geometry.setDrawRange(0, on ? n : Infinity); }));
  function setSide(on) {                   // swaps the sky world for a see-through picture of just the bird and pipes, and back
    side = on; cw = bw = bh = 0; trimmed(on); chunks.concat(sea, bow).forEach((o) => { o.visible = !on; }); scene.background = on ? null : skyBg; cam.clearViewOffset(); R.setScissorTest(on);
    if (on) { trail.visible = meG.visible = false; pool.forEach((o) => { o.lo.G.visible = o.up.G.visible = o.gate.visible = false; }); things.forEach((o) => { o.b.visible = o.h.visible = false; }); }
    else { slim.forEach((o) => { o[0].visible = o[1].visible = false; }); lieG.visible = lieMan.visible = lieShade.visible = false; chunks.forEach((G) => { G.position.x = 0; }); holder.scale.setScalar(1); ghostH.scale.setScalar(1); }
  }
  function setLook(l) { if (look === l) return; if (bird) { holder.remove(bird); bird.dispose(); } look = l; bird = makeBird(look, texS, texL); bird.scale.setScalar(0.6); bird.rotation.y = Math.PI; holder.add(bird); }
  function flyGhost(x, y, z) { if (!ghost) { ghost = makeBird('diamond', texS, texL, true); ghost.scale.setScalar(0.56); ghost.rotation.y = Math.PI; ghostH.add(ghost); } ghostH.position.set(x, y, z); ghost.flap(phase * 0.8, 1); }
  const faceT = canvasTex(128, 128, (g) => { g.fillStyle = '#1b2030'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#f4f6fb'; g.fillRect(9, 9, 110, 110); g.fillStyle = '#d5dcea'; g.fillRect(100, 9, 19, 110); g.fillRect(9, 100, 110, 19); g.strokeStyle = '#d3203a'; g.lineWidth = 13; g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(60 + 32 * s, 38); g.lineTo(60 + 12 * s, 50); g.stroke(); } g.fillStyle = '#1b2030'; g.fillRect(34, 54, 13, 20); g.fillRect(73, 54, 13, 20); g.beginPath(); g.arc(60, 98, 17, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 8; g.strokeStyle = '#1b2030'; g.stroke(); });
  const boxG = new T.BoxGeometry(1, 1, 1), boxM = new T.MeshStandardMaterial({ map: faceT, roughness: 0.6, emissive: '#ff2a2a', emissiveIntensity: 0 }), hoopG = new T.TorusGeometry(1, 0.13, 12, 44), hoopM = new T.MeshStandardMaterial({ color: '#ffc21a', metalness: 0.75, roughness: 0.2, emissive: '#c88400', emissiveIntensity: 0.55 });
  const things = Array.from({ length: 4 }, () => { const b = new T.Mesh(boxG, boxM), h = new T.Mesh(hoopG, hoopM); b.castShadow = h.castShadow = true; scene.add(b, h); return { b, h }; });

  let cm = null; const texS = featherTex(false), texL = featherTex(true), holder = new T.Group(), ghostH = new T.Group(); scene.add(holder, ghostH); let bird = null, look = null, ghost = null, phase = 0, last = 0, quality = -1, cw = 0, ch = 0, fallT = 0;
  // Size against the game's 720 units (1.5 = 1080 wide, the size clips are saved at) and shadow map size (0 = off).
  const QUAL = [[1.5, 2048], [1.25, 1024], [1, 1024], [0.8, 1024], [0.66, 0], [0.5, 0]];
  const v = new V(), api = {
    canvas, lowest: QUAL.length - 1, get quality() { return quality; }, info: R.info,
    setQuality(q) { q = clamp(q, 0, QUAL.length - 1); if (q === quality) return; quality = q; cw = 0; const sh = QUAL[q][1]; sun.castShadow = !!sh; if (sh && sun.shadow.mapSize.x !== sh) { sun.shadow.mapSize.set(sh, sh); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } },
    get size() { return QUAL[quality][0]; },
    // s: { W, H, unit, now (s), dist (px scrolled), x, y, vy, tilt, state, pipes, extras, look, heat, ghostY, ground, stage }
    render(s) {
      if (side) setSide(false);
      const w = Math.round(s.W * QUAL[quality][0]), h = Math.round(s.H * QUAL[quality][0]), dt = clamp(s.now - last, 0, 0.05); last = s.now;
      const m = s.mid && h > w ? VIEW.mid : null;
      if (w !== cw || h !== ch || m !== cm) { if (w !== cw || h !== ch) R.setSize(w, h, false); cw = w; ch = h; cm = m; cam.aspect = w / h; const L = h > w ? VIEW.port : VIEW.land; cam.fov = L.fov; cam.setViewOffset(w, h, -(m ? m.shift : L.shift) * w, m ? m.up * h : 0, w, h); }
      setLook(s.look);
      const k = PER_PX / s.unit, yy = (y) => Y0 + (s.ground - y) / s.H * S, z = -((s.dist * k) % LEN), X = pathX(z), y = yy(s.y), vy = -s.vy / s.H * S, port = h > w, L = port ? VIEW.port : VIEW.land, back = L.back;
      const over = s.state === 'over' ? s.stage : 0;               // seconds since the crash: the bird tumbles out of the picture
      holder.position.set(X, y - over * over * 7, z); holder.rotation.set(clamp(vy * 0.07, -0.42, 0.4) + 0.1 - over * 2.5, 0, clamp((pathX(z - 2) - X) * -0.5, -0.3, 0.3) + over * 1.5); holder.visible = over < 1.6;
      phase += dt * (over ? 4 : vy > 0.4 ? 22 : 15); bird.flap(phase, vy < -2 ? 0.55 : 1); bird.heat(s.heat);
      if (s.ghostY !== null) flyGhost(X + 0.9, yy(s.ghostY), z - 0.5); ghostH.visible = s.ghostY !== null;
      // The camera flies beside the bird, on its right: from straight behind, the bird covered the pipes and far gaps all
      // shrank to the middle of the screen, so players couldn't tell up from down.
      cam.position.set(lerp(X, pathX(z + back), 0.8) + L.side, lerp(y, MID, 0.75) + 1.2, z + back); cam.lookAt(X + (port ? 0.4 : 1.2), lerp(y, MID, 0.85) - 0.3, z - 3);
      sun.target.position.set(X, 2, z - 10); sun.position.copy(sun.target.position).addScaledVector(sunDir, 45);
      // Chunk c covers z = -c*CHUNK .. -(c+1)*CHUNK, repeated every LEN.
      chunks.forEach((G, c) => { let b = -c * CHUNK; while (b - CHUNK > z + back + 2) b -= LEN; G.position.z = b; });
      sea.position.set(0, -15, z - (z % TILE)); bow.position.set(-26 + X, -14, z - 180); fallT += dt; fallM.uniforms.t.value = fallT;
      const zAt = (px) => z - (px - s.x) * k, enter = (px, half) => smooth(s.W + half * 1.2, s.W * 0.86, px);   // things rise out of the clouds as they come into play
      const r0 = 20 * s.unit, next = s.state === 'playing' ? s.pipes.find((p) => p.x + p.w > s.x) : null, dir = !next ? 0 : s.y - r0 < next.top + 0.012 * s.H ? 1 : s.y + r0 > next.bottom - 0.012 * s.H ? -1 : 0;   // 1 = go down, -1 = go up
      pool.forEach((o, i) => {
        const p = s.pipes[i]; o.lo.G.visible = o.up.G.visible = !!p; o.gate.visible = !!p && p.x + p.w > s.x; if (!p) return;
        const zc = zAt(p.x + p.w / 2), wide = p.w / (79 * s.unit), sx = wide > 1.5 ? 1.25 : 1, x = pathX(zc), rise = 1 - enter(p.x, p.w), gone = smooth(0.35 + 0.75 * wide, 1.7 + 0.75 * wide, zc - z), m = p.boss ? pipeM.steel : pipeM.green, pad = 0.2;   // passed pipes part, or the camera would fly through them
        o.lo.G.position.set(x, yy(p.bottom) - pad - rise * 7 - gone * 7, zc); o.up.G.position.set(x, yy(p.top) + pad + rise * 9 + gone * 9, zc);
        if (o.gate.visible) { const a = yy(p.bottom) - pad, b = yy(p.top) + pad; o.gate.position.set(x, (a + b) / 2, zc); o.gate.scale.set(1.5 * sx, b - a, 1); o.gateM.color.set(p !== next ? '#ffffff' : dir ? '#ffb020' : '#35ff6b'); o.gateM.opacity = p !== next ? 0.3 : 0.7; }
        o.lo.G.scale.set(sx, 1, wide > 1.5 ? wide : 1); o.up.G.scale.copy(o.lo.G.scale); o.lo.p.material = o.up.p.material = m;
      });
      trail.visible = !!next;
      if (next) {
        const kn = planTrail(s), a0 = 8 * s.unit, end = kn[kn.length - 1][0], pt = (px) => { const zz = z - px * k; return v.set(pathX(zz), yy(along(kn, px)), zz); }, dx = (end - a0) / TN;
        for (let i = 0; i <= TN; i++) {
          const px = a0 + dx * i, y0 = pt(px - 2).y, y1 = pt(px + 2).y, L = Math.hypot(y1 - y0, 4 * k), ny = 4 * k / L, nz = (y1 - y0) / L; pt(px);
          for (let j = 0; j < TR; j++) { const q = (i * TR + j) * 3, c = Math.cos(j / TR * 6.2832), e = Math.sin(j / TR * 6.2832); tp[q] = v.x; tp[q + 1] = v.y; tp[q + 2] = v.z; tn[q] = c; tn[q + 1] = e * ny; tn[q + 2] = e * nz; }
        }
        tg.attributes.position.needsUpdate = tg.attributes.off.needsUpdate = true; trailC.value.set(dir ? '#ff9d00' : '#22ff66'); beadM.color.copy(trailC.value);
        const step = 62 * s.unit; let n = 0; for (let d = step - (s.dist % step); d < end && n < 24; d += step) if (d > 26 * s.unit) beads.setMatrixAt(n++, M.makeTranslation(pt(d))); beads.count = n; beads.instanceMatrix.needsUpdate = true;
      }
      things.forEach((o, i) => {
        const e = s.extras[i]; o.b.visible = o.h.visible = false; if (!e) return; const zc = zAt(e.x), sz = e.s / s.H * S, grow = enter(e.x, e.s);
        if (e.kind === 'box') { o.b.visible = true; o.b.position.set(pathX(zc), yy(e.y), zc); o.b.scale.setScalar(sz * 1.15 * grow + 0.001); o.b.rotation.set(Math.sin(e.t * 3) * 0.1, Math.sin(e.t * 2.2) * 0.25, 0); }
        else { const since = e.got === undefined ? 0 : e.t - e.got, a = 1 - since * 2.6; if (a <= 0) return; o.h.visible = true; o.h.position.set(pathX(zc), yy(e.y), zc); o.h.scale.setScalar(sz * 1.2 * grow * (1 + (1 - a) * 0.9) + 0.001); o.h.scale.z = sz * 1.2 * a; o.h.rotation.set(0, Math.sin(e.t * 2.4) * 0.3, 0); }
      });
      placeMe(s.me, s.now, m);
      boxM.emissiveIntensity = 0.18 + 0.18 * Math.sin(s.now * 9);
      R.render(scene, cam);
      v.set(X, y, z).project(cam); return { x: (v.x * 0.5 + 0.5) * s.W, y: (0.5 - v.y * 0.5) * s.H, dir };   // where the bird is on screen
    },
    // Plank: the bird and pipes exactly side-on. A game pixel is the same size up and across here, so everything lands where
    // the 2D game has it. Behind them the sky world with the player on a wide island (s.lie = where the camera picture goes,
    // x, y, w, h in game pixels, and `foot`, the ground's height in it); without s.lie it's see-through, to lay over the
    // camera picture. Returns the part of the canvas to draw: a laptop draws the game and its portrait clip in the same
    // frame, and both shapes fit without resizing.
    renderSide(s) {
      if (!side) setSide(true);
      const q = QUAL[quality][0], w = Math.round(s.W * q), h = Math.round(s.H * q), dt = clamp(s.now - last, 0, 0.05), k = S / s.H; last = s.now;
      if (!cw) { cw = 1; bw = bh = 0; } if (w > bw || h > bh) { bw = Math.max(bw, w); bh = Math.max(bh, h); R.setSize(bw, bh, false); }
      R.setViewport(0, 0, w, h); R.setScissor(0, 0, w, h); setLook(s.look);
      const yy = (y) => Y0 + (s.ground - y) * k, z = -((s.dist * k) % LEN), y = yy(s.y), vy = -s.vy * k, over = s.state === 'over' ? s.stage : 0, D = Math.max(8, s.W * k * 1.15), mid = yy(s.H / 2), size = s.unit * k / 0.0108;
      holder.position.set(0, y - over * over * 7, z); holder.rotation.set(clamp(vy * 0.07, -0.42, 0.4) + 0.1 - over * 2.5, 0, 0); holder.scale.setScalar(size); holder.visible = over < 1.6;
      phase += dt * (over ? 4 : vy > 0.4 ? 22 : 15); bird.flap(phase, vy < -2 ? 0.55 : 1); bird.heat(s.heat);
      ghostH.visible = s.ghostY !== null; if (ghostH.visible) { flyGhost(-0.8, yy(s.ghostY), z); ghostH.scale.setScalar(size); }
      cam.fov = 2 * Math.atan(S / 2 / D) * 180 / Math.PI; cam.aspect = s.W / s.H; cam.position.set(D, mid, z - (s.W / 2 - s.x) * k); cam.lookAt(0, mid, cam.position.z); cam.updateProjectionMatrix();
      sun.target.position.set(0, 2, z - 10); sun.position.copy(sun.target.position).addScaledVector(sunDir, 45);
      slim.forEach((o, i) => { const p = s.pipes[i]; o[0].visible = o[1].visible = !!p; if (p) o.forEach((m, up) => { m.position.set(0, yy(up ? p.top : p.bottom), z - (p.x + p.w / 2 - s.x) * k); m.scale.setScalar(p.w * 1.2 * k); }); });
      if (s.lie) {
        // First the world, from a little higher up so the island shows its grass, then the player, bird and pipes over it.
        const r = s.lie, gy = r.y + r.foot * r.h, zc = cam.position.z, front = [holder, ghostH, ...slim.flat()], was = front.map((o) => o.visible), set = (on) => { front.forEach((o, i) => { o.visible = on && was[i]; }); chunks.concat(sea, lieG).forEach((o) => { o.visible = !on; }); scene.background = on ? null : skyBg; };
        set(false); lieMan.visible = lieShade.visible = false; fallT += dt; fallM.uniforms.t.value = fallT;
        chunks.forEach((G, c) => { let b = -c * CHUNK; while (b - CHUNK > z + 70) b -= LEN; G.position.set(-28, 0, b); }); sea.position.set(0, -15, z - (z % TILE));
        const f0 = cam.fov, g0 = yy(gy); cam.fov = 48.5; cam.position.set(9, g0 + 3.4, zc); cam.lookAt(-6, g0 + 0.7, zc); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        const ray = v.set(0, 1 - 2 * (gy + 22 * s.unit) / s.H, 0.5).unproject(cam).sub(cam.position); lieG.position.set(-1.3, cam.position.y - 9 * ray.y / ray.x, zc); lieG.scale.z = Math.max(1, s.W / s.H / 0.5625);
        R.render(scene, cam);
        set(true); cam.fov = f0; cam.position.set(D, mid, zc); cam.lookAt(0, mid, zc); cam.updateProjectionMatrix();
        const e = k * (D + far) / D, at = (o, px, py, w, h) => { o.position.set(-far, mid + (s.H / 2 - py) * e, zc - (px - s.W / 2) * e); o.scale.set(w * e, h * e, 1); };
        if (r.me) { takeMe(r.me); at(lieMan, r.x + r.w / 2, r.y + r.h / 2, r.w, r.h); at(lieShade, s.W / 2, gy + 8 * s.unit, s.W * 1.15, 70 * s.unit); lieMan.visible = lieShade.visible = true; }
        R.autoClear = false; R.clearDepth(); R.render(scene, cam); R.autoClear = true;
      } else { scene.background = null; chunks.concat(sea, lieG, lieMan, lieShade).forEach((o) => { o.visible = false; }); R.render(scene, cam); }
      return { y: bh - h, w, h };
    },
  };
  api.setQuality(0);
  api.render({ W, H, unit: Math.min(W, H) / 720, now: 0, dist: 0, x: W * 0.32, y: H / 2, vy: 0, state: 'ready', pipes: [{ x: W * 0.6, w: 79, top: H * 0.3, bottom: H * 0.6 }], extras: [{ kind: 'box', x: W * 0.7, y: H / 2, s: 90, t: 0 }], look: 'classic', heat: 0, me: { v: -1, cx: 0.5, foot: 0.9, tall: 3 }, ghostY: null, ground: H * 0.925, stage: 0 });   // compiles every shader before play starts
  return api;
}
