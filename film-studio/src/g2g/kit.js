// Shared kit of the G2G film: palette, easing, index hashes (no random numbers), instanced tile matrices (also a word sampled from a canvas bitmap),
// glass cards, cartoon stickers, a gradient backdrop, dust, halos, threads and the HTML caption helpers (kinetic type on the master GSAP timeline).
// Everything here is a pure function of its arguments: no random numbers (index hashes instead), no wall-clock time, no animation-frame callback, no clock object.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { gsap } from 'gsap'
import { H, W, clamp01 } from '../common.js'
import { root } from '../dom.js'

export { THREE, gsap, W, H, clamp01 }

export const PAL = { navy: '#06182b', navy2: '#0b2a47', navy3: '#123a5c', navy4: '#1a527a', teal: '#0e9f8e', teal2: '#19c9b4', amber: '#f2a93b', mint: '#7fe3d6', white: '#f4f8fb' }
export const col = (hex) => new THREE.Color(hex)

/* ---- numbers: easing and hashes ---- */
export const seg = (t, a, b) => clamp01((t - a) / (b - a))
export const mix = (a, b, k) => a + (b - a) * k
export const eo2 = (x) => 1 - (1 - x) * (1 - x)
export const eo3 = (x) => 1 - Math.pow(1 - x, 3)
export const eo4 = (x) => 1 - Math.pow(1 - x, 4)
export const ei2 = (x) => x * x
export const ei3 = (x) => x * x * x
export const eio2 = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)
export const eio3 = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
export const eoExpo = (x) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x))
export const eoBack = (x, s = 1.70158) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2)
export const smooth = (x) => x * x * (3 - 2 * x)
/** A repeatable pseudo-random number in 0..1 for an index (and an optional stream number). */
export function hash(i, s = 0) {
  let x = (Math.imul(i + 1 + s * 7919, 0x9e3779b1) ^ 0x85ebca6b) >>> 0
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0
  x ^= x >>> 15
  return (x >>> 0) / 4294967296
}

/* ---- pictures ---- */
const texLoader = new THREE.TextureLoader()
const texCache = new Map()
/** A picture as a texture. premult: upload with premultiplied alpha (cut-out cartoons: no dark or white fringe on the edge). */
export function tex(url, { premult = false } = {}) {
  const key = url + (premult ? '#p' : '')
  if (!texCache.has(key)) {
    texCache.set(key, texLoader.loadAsync(url).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.premultiplyAlpha = premult
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
      return t
    }))
  }
  return texCache.get(key)
}
export const artUrl = (id) => { const fam = id.split('-')[0]; return `/art/${fam}/${id}.webp` }
export const aspectOf = (t) => t.image.width / t.image.height

/** A canvas label (rounded plate with text) as a texture, for chips on a sphere. Needs the fonts loaded. */
export function labelTex(str, { w = 512, h = 168, bg = PAL.teal, fg = PAL.navy, font = '800 66px Manrope', r = 44 } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const g = cv.getContext('2d')
  g.fillStyle = bg; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, r); g.fill()
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 5; g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, r); g.stroke()
  g.font = font; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(str, w / 2, h / 2 + 3)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}

/** The cells of a word drawn on a canvas, as tile coordinates (centred, y up). Used to build 'G2G' out of tiles. */
export function sampleText(str, { rows = 12, weight = 800, family = 'Manrope', thresh = 0.5 } = {}) {
  const S = 360
  const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 520
  const g = cv.getContext('2d', { willReadFrequently: true })
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height)
  g.fillStyle = '#fff'; g.font = `${weight} ${S}px ${family}`; g.textBaseline = 'alphabetic'; g.fillText(str, 80, 400)
  const d = g.getImageData(0, 0, cv.width, cv.height).data
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4] > 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  const cell = (y1 - y0 + 1) / rows
  const cols = Math.round((x1 - x0 + 1) / cell)
  const cells = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let s = 0, n = 0
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const px = Math.min(cv.width - 1, Math.floor(x0 + (c + (i + 0.5) / 4) * cell)), py = Math.min(cv.height - 1, Math.floor(y0 + (r + (j + 0.5) / 4) * cell)); s += d[(py * cv.width + px) * 4] / 255; n++ }
    if (s / n > thresh) cells.push({ x: c - (cols - 1) / 2, y: (rows - 1) / 2 - r })
  }
  return { cells, cols, rows }
}

/* ---- scenes ---- */
export function makeCamera(fov = 35) { const c = new THREE.PerspectiveCamera(fov, W / H, 0.1, 300); return c }
/** Shift the picture on screen by (sx, sy) pixels (sy positive = down) without changing the view direction. */
export function shiftView(cam, sx = 0, sy = 0) { cam.setViewOffset(W, H, -sx, -sy, W, H) }
export function orbit(cam, c, radius, az, el) {
  cam.position.set(c.x + radius * Math.cos(el) * Math.sin(az), c.y + radius * Math.sin(el), c.z + radius * Math.cos(el) * Math.cos(az))
  cam.lookAt(c); cam.updateMatrixWorld()
}

/** A gradient ground fixed to the camera (so it never slides), navy with a soft glow. */
export function backdrop(scene, camera, { a = '#0e3b66', b = PAL.navy, cx = 0.5, cy = 0.5, r = 0.95, sx = 1.0 } = {}) {
  scene.add(camera)
  const D = 80, h = 2 * D * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.01
  const m = new THREE.Mesh(new THREE.PlaneGeometry(h * (W / H), h), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, fog: false,
    uniforms: { uA: { value: col(a) }, uB: { value: col(b) }, uC: { value: new THREE.Vector2(cx, cy) }, uR: { value: r }, uSx: { value: sx } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2. / vec2(' + (h * (W / H)).toFixed(3) + ',' + h.toFixed(3) + '), 0.999, 1.); }',
    fragmentShader: `uniform vec3 uA; uniform vec3 uB; uniform vec2 uC; uniform float uR; uniform float uSx; varying vec2 vUv;
      void main(){ float d = length((vUv - uC) * vec2(1.78 * uSx, 1.)); float k = smoothstep(0., uR, d); k = k * k * (3. - 2. * k);
        gl_FragColor = vec4(mix(uA, uB, k), 1.); }`,
  }))
  m.renderOrder = -100; m.frustumCulled = false
  scene.add(m)
  return m
}

/** Round soft dots drifting slowly (position is a function of uT only). */
export function dust(scene, { n = 140, box = [22, 12, 26], center = [0, 0, -4], size = 0.05, color = PAL.mint, alpha = 0.5, fov = 35 } = {}) {
  const pos = new Float32Array(n * 3), ph = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = center[0] + (hash(i, 1) - 0.5) * box[0]; pos[i * 3 + 1] = center[1] + (hash(i, 2) - 0.5) * box[1]; pos[i * 3 + 2] = center[2] + (hash(i, 3) - 0.5) * box[2]; ph[i] = hash(i, 4)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uColor: { value: col(color) }, uAlpha: { value: alpha }, uSize: { value: size * H / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))) } },
    vertexShader: `attribute float aPh; uniform float uT; uniform float uSize; varying float vA;
      void main(){ vec3 p = position; p.y += sin(uT * .5 + aPh * 6.2832) * .35; p.x += cos(uT * .37 + aPh * 9.) * .25;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = max(1., uSize * (.4 + aPh) / -mv.z); vA = .35 + .65 * aPh; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying float vA;
      void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .05, d) * uAlpha * vA; gl_FragColor = vec4(uColor, a); }`,
  })
  const pts = new THREE.Points(g, m); pts.frustumCulled = false
  scene.add(pts)
  return { pts, set(t) { m.uniforms.uT.value = t } }
}

let _glowTex = null
function glowTexture() {
  if (_glowTex) return _glowTex
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  _glowTex = new THREE.CanvasTexture(cv); _glowTex.colorSpace = THREE.SRGBColorSpace
  return _glowTex
}
/** An additive halo that always faces the camera. */
export function halo(color, size = 1, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: col(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }))
  s.scale.set(size, size, 1)
  return s
}

/* ---- tiles ---- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3()
export function setInst(mesh, i, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz); _m.compose(_p, _q, _s)
  mesh.setMatrixAt(i, _m)
}
/** An instanced matrix of rounded tiles. The colour of every instance is set once at the start (instanceColor must exist before the first render). */
export function tileMesh(count, { w = 1, h = 1, d = 0.3, r = 0.1, roughness = 0.34, metalness = 0.12, color = PAL.navy3 } = {}) {
  const mesh = new THREE.InstancedMesh(new RoundedBoxGeometry(w, h, d, 2, r), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness }), count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false
  const c = col(color); for (let i = 0; i < count; i++) mesh.setColorAt(i, c)
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
  return mesh
}
/** Glowing rounded outlines for the empty slots (additive), one instance per slot; aA is the alpha of each (0..1). */
export function slotMesh(count, size, color = PAL.amber) {
  const geo = new THREE.PlaneGeometry(size * 1.7, size * 1.7)
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); aA.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aA', aA)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: col(color) }, uPulse: { value: 0 }, uSize: { value: size } },
    vertexShader: 'attribute float aA; varying vec2 vP; varying float vA; void main(){ vP = position.xy; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 uColor; uniform float uPulse; uniform float uSize; varying vec2 vP; varying float vA;
      float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
      void main(){ float d = sdRB(vP, vec2(uSize * .5), uSize * .16);
        float ring = 1. - smoothstep(0., uSize * .05, abs(d));
        float glow = exp(-abs(d) / (uSize * .13)) * (.4 + .35 * uPulse);
        float fill = (1. - smoothstep(-uSize * .05, 0., d)) * (.07 + .06 * uPulse);
        float a = (ring + glow + fill) * vA; gl_FragColor = vec4(uColor, a); }`,
  })
  const mesh = new THREE.InstancedMesh(geo, mat, count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false
  return { mesh, aA, mat }
}

/* ---- glass card (optionally with a picture inside: photo with blur, or a drawn dashboard) ---- */
const SDF = 'float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }'
export function panel({ w = 4, h = 2.6, radius = 0.2, map = null, cover = true, fill = PAL.navy2, fillA = 0.62, edge = PAL.mint, edgeA = 0.9, glow = 0.55, margin = 0.35 } = {}) {
  let ms = [1, 1]
  if (map && cover) { const ta = aspectOf(map), pa = w / h; ms = pa > ta ? [1, ta / pa] : [pa / ta, 1] }
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map }, uHasMap: { value: map ? 1 : 0 }, uMapS: { value: new THREE.Vector2(ms[0], ms[1]) }, uSize: { value: new THREE.Vector2(w, h) }, uFull: { value: new THREE.Vector2(w + 2 * margin, h + 2 * margin) },
      uRadius: { value: radius }, uFill: { value: col(fill) }, uFillA: { value: fillA }, uEdge: { value: col(edge) }, uEdgeA: { value: edgeA }, uGlow: { value: glow },
      uReveal: { value: 1 }, uSweep: { value: -2 }, uLod: { value: 0 }, uDim: { value: 1 }, uAlpha: { value: 1 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `${SDF}
      uniform sampler2D uMap; uniform float uHasMap; uniform vec2 uMapS; uniform vec2 uSize; uniform vec2 uFull; uniform float uRadius;
      uniform vec3 uFill; uniform float uFillA; uniform vec3 uEdge; uniform float uEdgeA; uniform float uGlow; uniform float uReveal; uniform float uSweep; uniform float uLod; uniform float uDim; uniform float uAlpha;
      varying vec2 vUv;
      void main(){
        vec2 p = (vUv - .5) * uFull; float d = sdRB(p, uSize * .5, uRadius);
        float aa = fwidth(d) * .8 + 1e-5; float inside = 1. - smoothstep(-aa, aa, d);
        vec2 uvc = p / uSize + .5;
        float e = uReveal * 1.25; float rv = 1. - smoothstep(e - .25, e, uvc.x);
        vec3 c = uFill * (.75 + .45 * uvc.y); float a = uFillA;
        if (uHasMap > .5) { vec4 m = textureLod(uMap, (uvc - .5) * uMapS + .5, uLod); c = mix(c, m.rgb, m.a); a = mix(a, 1., m.a); }
        float rim = (1. - smoothstep(0., .05, -d)) * step(d, 0.);
        c = mix(c, uEdge * (.7 + .5 * uvc.y), rim * uEdgeA);
        float sw = smoothstep(.1, 0., abs(uvc.x * .75 + uvc.y * .25 - uSweep)); c += sw * .24 * inside;
        c *= uDim;
        float mg = (uFull.x - uSize.x) * .5; float outer = exp(-max(d, 0.) / .12) * uGlow * (1. - inside) * step(0., d) * (1. - smoothstep(0., mg, d));
        float aIn = inside * max(a, rim * uEdgeA);
        float A = aIn + outer * (1. - aIn);
        vec3 col = (c * aIn + uEdge * outer * (1. - aIn)) / max(A, 1e-4);
        gl_FragColor = vec4(col, A * rv * uAlpha);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w + 2 * margin, h + 2 * margin), mat)
  return { mesh, u: mat.uniforms }
}

/* ---- cartoon sticker: a transparent cut-out with a white die-cut border and a soft shadow (premultiplied alpha, no fringe) ---- */
export function sticker(texture, { h = 3, border = 0.018 } = {}) {
  const asp = aspectOf(texture), M = 1.3
  const w = h * asp
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uMap: { value: texture }, uM: { value: M }, uR: { value: border }, uAsp: { value: asp }, uDim: { value: 1 }, uAlpha: { value: 1 }, uShadow: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D uMap; uniform float uM; uniform float uR; uniform float uAsp; uniform float uDim; uniform float uAlpha; uniform float uShadow; varying vec2 vUv;
      float inb(vec2 q){ return step(0., q.x) * step(q.x, 1.) * step(0., q.y) * step(q.y, 1.); }
      float al(vec2 q){ return texture2D(uMap, q).a * inb(q); }
      void main(){
        vec2 uv = (vUv - .5) * uM + .5;
        vec4 s = texture2D(uMap, uv) * inb(uv);
        float oa = s.a;
        for (int i = 0; i < 12; i++){ float a = float(i) * .5236; vec2 o = vec2(cos(a), sin(a) * uAsp) * uR; oa = max(oa, max(al(uv + o), al(uv + o * .55))); }
        float sh = 0.;
        for (int i = 0; i < 8; i++){ float a = float(i) * .7854; vec2 o = vec2(cos(a), sin(a) * uAsp) * uR * 2.4 + vec2(-.012, .03); sh += al(uv + o); }
        sh = (sh / 8. + al(uv + vec2(-.012, .03))) * .5;
        vec3 white = vec3(.97, .985, 1.);
        vec4 st = vec4(s.rgb * uDim + (1. - s.a) * white * uDim * oa, oa);
        vec4 res = st + vec4(0., 0., 0., sh * .38 * uShadow) * (1. - st.a);
        gl_FragColor = res * uAlpha;
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w * M, h * M), mat)
  mesh.userData = { w, h }
  return { mesh, u: mat.uniforms, w, h }
}

/** A faint perspective grid on the floor, fading with distance. */
export function gridFloor({ size = 80, step = 1, color = PAL.teal, alpha = 0.22, y = -2, fade = 30 } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: col(color) }, uAlpha: { value: alpha }, uStep: { value: step }, uFade: { value: fade }, uOn: { value: 1 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; uniform float uStep; uniform float uFade; uniform float uOn; varying vec3 vW;
      void main(){ vec2 g = vW.xz / uStep; vec2 f = abs(fract(g - .5) - .5) / fwidth(g); float l = 1. - min(min(f.x, f.y), 1.);
        float d = length(vW.xz - cameraPosition.xz); float fade = 1. - smoothstep(uFade * .3, uFade, d);
        gl_FragColor = vec4(uColor, l * uAlpha * fade * uOn); }`,
  }))
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.frustumCulled = false
  return m
}

/* ---- HTML captions on the master timeline ---- */
const split = (str) => str.split(' ')
const bare = (w) => w.replace(/[^A-Za-z0-9]/g, '').toLowerCase()
/**
 * Kinetic type: every word rises out of a mask. opts: x or cx (+ w), y, size, weight, color, accents (words set in Fraunces italic and accentColor),
 * align, wrap, at (in), out (leave), step, dur, track (em), lh. Returns { el, inners }.
 */
export function kinetic(tl, str, o) {
  const e = document.createElement('div'); e.className = 'g' + (o.wrap ? ' wrap' : '')
  const w = o.w ?? 0
  e.style.cssText = `font-size:${o.size ?? 80}px;font-weight:${o.weight ?? 800};color:${o.color ?? PAL.white};text-align:${o.align ?? 'left'};${o.track != null ? `letter-spacing:${o.track}em;` : ''}${o.lh ? `line-height:${o.lh};` : ''}${w ? `width:${w}px;` : ''}`
  if (o.cx != null) e.style.left = `${o.cx - w / 2}px`; else if (o.x != null) e.style.left = `${o.x}px`; else if (o.right != null) e.style.right = `${o.right}px`
  if (o.y != null) e.style.top = `${o.y}px`; else if (o.bottom != null) e.style.bottom = `${o.bottom}px`
  const acc = (o.accents ?? []).map((a) => bare(a))
  const inners = []
  split(str).forEach((word, i, a) => {
    const g = document.createElement('span'); g.className = 'gw'
    const s = document.createElement('span'); s.className = 'gi' + (acc.includes(bare(word)) ? ' it' : '')
    if (acc.includes(bare(word))) s.style.color = o.accentColor ?? PAL.amber
    s.textContent = word; g.appendChild(s); e.appendChild(g)
    if (i < a.length - 1) e.appendChild(document.createTextNode(' '))
    inners.push(s)
  })
  root().appendChild(e)
  if (o.at != null) {
    tl.fromTo(inners, { yPercent: 118, opacity: 0 }, { yPercent: 0, opacity: 1, duration: o.dur ?? 0.62, ease: 'expo.out', stagger: o.step ?? 0.08 }, o.at)
  }
  if (o.out != null) tl.to(e, { opacity: 0, y: -18, duration: o.outDur ?? 0.3, ease: 'power2.in' }, o.out)
  return { el: e, inners }
}

/** A big word that slams in (scale and blur settle), then optionally dims. */
export function slam(tl, str, o) {
  const e = document.createElement('div'); e.className = 'g'
  e.style.cssText = `font-size:${o.size ?? 110}px;font-weight:${o.weight ?? 800};color:${o.color ?? PAL.white};letter-spacing:${o.track ?? -0.03}em;transform-origin:0 60%;opacity:0;`
  if (o.x != null) e.style.left = `${o.x}px`; if (o.y != null) e.style.top = `${o.y}px`
  e.textContent = str
  root().appendChild(e)
  tl.fromTo(e, { opacity: 0, scale: 1.45, filter: 'blur(16px)', x: -40 }, { opacity: 1, scale: 1, filter: 'blur(0px)', x: 0, duration: o.dur ?? 0.46, ease: 'expo.out' }, o.at)
  if (o.dimAt != null) tl.to(e, { opacity: o.dimTo ?? 0.38, duration: 0.35, ease: 'power2.out' }, o.dimAt)
  if (o.out != null) tl.to(e, { opacity: 0, filter: 'blur(8px)', duration: 0.3, ease: 'power2.in' }, o.out)
  return e
}

/** A rounded label (pill) that pops in. */
export function pill(tl, str, o) {
  const e = document.createElement('div'); e.className = 'pill'
  e.style.cssText = `font-size:${o.size ?? 30}px;color:${o.color ?? PAL.navy};background:${o.bg ?? PAL.amber};padding:${o.pad ?? '0.28em 0.8em'};${o.border ? `border:3px solid ${o.border};` : ''}opacity:0;`
  if (o.x != null) e.style.left = `${o.x}px`; if (o.right != null) e.style.right = `${o.right}px`; if (o.y != null) e.style.top = `${o.y}px`
  e.textContent = str
  root().appendChild(e)
  if (o.at != null) tl.fromTo(e, { opacity: 0, scale: 0.7, y: 14 }, { opacity: 1, scale: 1, y: 0, duration: 0.4, ease: 'back.out(2.2)' }, o.at)
  if (o.out != null) tl.to(e, { opacity: 0, duration: 0.25, ease: 'power2.in' }, o.out)
  return e
}

/** A dark gradient under captions that sit over bright 3D (top or bottom). */
export function scrim(tl, { side = 'bottom', h = 340, at, out, a = 0.78 } = {}) {
  const e = document.createElement('div')
  e.style.cssText = `position:absolute;left:0;width:1920px;height:${h}px;${side}:0;background:linear-gradient(${side === 'bottom' ? '0deg' : '180deg'},rgba(6,24,43,${a}),rgba(6,24,43,0));opacity:0;`
  root().appendChild(e)
  tl.fromTo(e, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' }, at)
  if (out != null) tl.to(e, { opacity: 0, duration: 0.3 }, out)
  return e
}

/** Put an element at the screen position of a 3D point. Returns false when the point is behind the camera. */
const _v = new THREE.Vector3()
export function place(el, v3, camera, dx = 0, dy = 0) {
  _v.copy(v3).project(camera)
  const ok = _v.z < 1
  el.style.left = `${(_v.x * 0.5 + 0.5) * W + dx}px`; el.style.top = `${(-_v.y * 0.5 + 0.5) * H + dy}px`
  return ok
}
export const dom = root

/** A smooth curve through (ts, vs): monotone Hermite, flat at both ends (ease in and out). Pure function of t. */
export function spline(ts, vs, t) {
  const n = ts.length
  if (t <= ts[0]) return vs[0]
  if (t >= ts[n - 1]) return vs[n - 1]
  let k = 0; while (t > ts[k + 1]) k++
  const h = ts[k + 1] - ts[k], s = (t - ts[k]) / h
  const slope = (i) => (vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i])
  const tan = (i) => (i === 0 || i === n - 1 ? 0 : slope(i - 1) * slope(i) <= 0 ? 0 : (slope(i - 1) + slope(i)) / 2)
  const m0 = tan(k) * h, m1 = tan(k + 1) * h, s2 = s * s, s3 = s2 * s
  return (2 * s3 - 3 * s2 + 1) * vs[k] + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * vs[k + 1] + (s3 - s2) * m1
}

/** A label that follows a 3D point (place() it every frame); the outer element is positioned, the pill inside is animated. */
export function followTag(tl, str, { at, out, size = 32, color = PAL.white, bg = 'rgba(6,24,43,0.9)', border = PAL.mint }) {
  const outer = document.createElement('div'); outer.style.cssText = 'position:absolute;transform:translateX(-50%);will-change:left,top;'
  const p = document.createElement('div'); p.className = 'pill'
  p.style.cssText = `position:relative;display:inline-block;font-size:${size}px;color:${color};background:${bg};border:3px solid ${border};padding:0.3em 0.8em;opacity:0;`
  p.textContent = str; outer.appendChild(p); root().appendChild(outer)
  tl.fromTo(p, { opacity: 0, scale: 0.7, y: 12 }, { opacity: 1, scale: 1, y: 0, duration: 0.42, ease: 'back.out(2)' }, at)
  if (out != null) tl.to(p, { opacity: 0, duration: 0.25, ease: 'power2.in' }, out)
  return outer
}
