// The G2G film engine (a copy of main.js with its own beats, light and seams). One paused GSAP master timeline drives the HTML type; every 3D
// beat is a pure function of t (src/g2g/b1.js to b9.js). window.seek(t) sets the clock, renders the live beat(s) into half-float multisampled
// targets and composites them (seam, vignette, very fine grain, neutral tone mapping) to the canvas.
// No animation-frame loop, no clock object, no wall-time call: a frame depends only on t, so a render repeats exactly on the same GPU.
// Words and the seam table come from /g2g/g2g-film.json (docs/client-presentation/content/g2g/g2g-film.json).
import { gsap } from 'gsap'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { H, W, clamp01 } from './common.js'
import { root } from './dom.js'

const params = new URLSearchParams(location.search)
const FILM = await (await fetch('/g2g/g2g-film.json')).json()
const LENGTH = FILM.meta.length_seconds
const FILES = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9']
const MODES = { iris: 1, zoom: 2, flood: 3, whip: 4, mosaic: 5, panels: 6 }
const FREEZE = 57   // the film is fully static from 57 s: the grain stops too

const canvas = document.getElementById('gl')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false })
renderer.setPixelRatio(1)
renderer.setSize(W, H, false)
renderer.toneMapping = THREE.NeutralToneMapping
renderer.toneMappingExposure = 1.0
renderer.outputColorSpace = THREE.SRGBColorSpace
{
  const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info')
  window.__gl = { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', max: gl.getParameter(gl.MAX_TEXTURE_SIZE) }
}

await Promise.all(['300 80px Fraunces', '800 80px Fraunces', 'italic 500 80px Fraunces', '500 40px Manrope', '700 40px Manrope', '800 40px Manrope'].map((f) => document.fonts.load(f)))
await document.fonts.ready

// the only light source besides one key light per beat: three's built-in studio room (no downloaded HDRI)
const pm = new THREE.PMREMGenerator(renderer)
const env = pm.fromScene(new RoomEnvironment(), 0.04).texture
pm.dispose()
const tl = gsap.timeline({ paused: true })

/* ---- beats ---- */
const beats = []
for (let i = 0; i < FILES.length; i++) {
  const beat = FILM.beats[i]
  try {
    const mod = await import(`./g2g/${FILES[i]}.js`)
    const b = await mod.make({ renderer, env, film: FILM, beat, dom: root(), tl })
    b.index = i; b.id = beat.id; b.start = beat.start; b.end = beat.end
    beats.push(b)
  } catch (e) {
    console.error('beat', FILES[i], e)
    beats.push(null)
  }
}

/* ---- seams: from beat i to i+1, from the table in g2g-film.json ---- */
const TR = FILM.transitions.map((x) => ({ at: x.at, dur: x.dur, mode: MODES[x.mode] }))
for (let i = 0; i < beats.length; i++) {
  if (!beats[i]) continue
  beats[i].win = [i === 0 ? 0 : TR[i - 1].at, i === beats.length - 1 ? LENGTH + 1 : TR[i].at + TR[i].dur]
  beats[i].build?.(tl, { TR: { in: TR[i - 1], out: TR[i] }, T: { start: beats[i].start, end: beats[i].end } })
}

/* ---- persistent overlay: the disclosure corner label from 3 s ---- */
{
  const e = document.createElement('div'); e.className = 'corner'; e.textContent = FILM.meta.disclosure; root().appendChild(e)
  tl.fromTo(e, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' }, 3)
}

/* ---- composite ---- */
const rtOpts = { type: THREE.HalfFloatType, samples: 4, depthBuffer: true }
const rtA = new THREE.WebGLRenderTarget(W, H, rtOpts)
const rtB = new THREE.WebGLRenderTarget(W, H, rtOpts)
const quadScene = new THREE.Scene()
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
const mat = new THREE.ShaderMaterial({
  uniforms: { tA: { value: rtA.texture }, tB: { value: rtB.texture }, uMode: { value: 0 }, uP: { value: 0 }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uR: { value: 1.3 }, uAspect: { value: W / H }, uFrame: { value: 0 }, uRX: { value: 0 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tA; uniform sampler2D tB; uniform float uMode; uniform float uP; uniform vec2 uC; uniform float uR; uniform float uAspect; uniform float uFrame; uniform float uRX;
    varying vec2 vUv;
    float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec3 blurX(sampler2D t, vec2 uv, float a){ vec3 s = vec3(0.); float n = 0.; for (int i = -6; i <= 6; i++){ float k = float(i) / 6.; float w = 1. - abs(k) * .6; s += texture2D(t, uv + vec2(k * a, 0.)).rgb * w; n += w; } return s / n; }
    vec3 zoomBlur(sampler2D t, vec2 uv, vec2 c, float a){ vec3 s = vec3(0.); for (int i = 0; i < 10; i++){ float k = float(i) / 9.; s += texture2D(t, c + (uv - c) * (1. - a * k)).rgb; } return s / 10.; }
    void main(){
      vec2 uv = vUv; vec3 col = texture2D(tA, uv).rgb;
      vec2 q = (uv - uC) * vec2(uAspect, 1.); float d = length(q);
      if (uMode > .5 && uMode < 1.5) {                       // 1 iris: B shows inside a circle that grows from uC
        float r = uRX > 0. ? uRX : uR * uP; float m = 1. - smoothstep(r - .0025, r + .0025, d);
        vec3 b = texture2D(tB, uv).rgb; col = mix(col, b, m);
        float rim = (1. - smoothstep(0., .007, abs(d - r))) * step(.002, uP) * step(uP, .995); col += rim * vec3(.05, .35, .32);
      } else if (uMode > 1.5 && uMode < 2.5) {               // 2 zoom through: radial blur on A, then B
        float a = sin(3.14159 * clamp(uP * 1.15, 0., 1.)) * .22;
        vec3 ca = zoomBlur(tA, uv, uC, a); vec3 cb = zoomBlur(tB, uv, uC, (1. - smoothstep(.0, .6, uP)) * .12);
        col = mix(ca, cb, smoothstep(.38, .7, uP));
      } else if (uMode > 3.5 && uMode < 4.5) {               // 4 whip: both worlds slide left with a horizontal smear
        float s = uP; float blur = sin(3.14159 * s) * .09;
        vec2 ua = uv + vec2(s * 1.0, 0.); vec2 ub = uv - vec2((1. - s) * 1.0, 0.);
        col = vec3(.002, .007, .016);
        if (ua.x >= 0. && ua.x <= 1.) col = blurX(tA, ua, blur);
        if (ub.x >= 0. && ub.x <= 1.) col = blurX(tB, ub, blur);
      } else if (uMode > 4.5 && uMode < 5.5) {               // 5 mosaic: every cell flips from A to B in a wave from the top left
        vec2 cells = vec2(24., 13.5); vec2 g = uv * cells; vec2 id = floor(g); vec2 f = fract(g) - .5;
        float dly = clamp(id.x / 24. * .62 + (1. - id.y / 13.5) * .18 + h21(id) * .2, 0., 1.);
        float p = clamp((uP - dly * .5) / .5, 0., 1.);
        float a = p * 3.14159; float w = abs(cos(a)); float gap = .07 * sin(a);
        float hx = .5 * w * (1. - gap), hy = .5 * (1. - gap);
        float inside = (1. - smoothstep(hx - .025, hx, abs(f.x))) * (1. - smoothstep(hy - .025, hy, abs(f.y)));
        vec3 src = p < .5 ? col : texture2D(tB, uv).rgb;
        float edge = smoothstep(hx - .12, hx, abs(f.x)) * sin(a) * inside;
        col = mix(vec3(.003, .012, .026), src, inside) + edge * vec3(.02, .32, .28);
      } else if (uMode > 5.5) {                              // 6 panels: eight bars slide B over A, alternately from the bottom and the top
        float n = 8.; float i = floor(uv.x * n); float fx = fract(uv.x * n);
        float p = clamp((uP - i * .045) / .62, 0., 1.); p = p * p * (3. - 2. * p);
        float up = mod(i, 2.) < .5 ? 1. : 0.;
        float sd = up > .5 ? uv.y - p : (1. - p) - uv.y;
        vec3 a = col * (1. - .4 * p); vec3 b = texture2D(tB, uv).rgb;
        float m = 1. - smoothstep(-.0015, .0015, sd);
        col = mix(a, b, m);
        float line = (1. - smoothstep(0., .005, abs(sd))) * step(.003, p) * step(p, .997);
        col += line * vec3(.9, .42, .04);
        float sep = smoothstep(.0, .012, fx) * smoothstep(1., .988, fx);
        col *= mix(1., sep, sin(3.14159 * p) * .85);
      }
      float v = smoothstep(.95, .35, length((uv - .5) * vec2(1.25, 1.)));
      col *= mix(.82, 1., v);
      col += (ign(gl_FragCoord.xy + uFrame * vec2(37., 17.)) - .5) * .012;
      gl_FragColor = vec4(col, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
})
quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat))

function renderBeat(b, target, t) {
  b.frame?.(t)
  renderer.setRenderTarget(target)
  renderer.render(b.scene, b.camera)
}

function renderFrame(t) {
  tl.time(t, false)
  const only = params.get('only')
  const live = beats.filter((b) => b && (only ? b.index === Number(only) - 1 : t >= b.win[0] && t < b.win[1]))
  mat.uniforms.uFrame.value = Math.round(Math.min(t, FREEZE) * 30)
  mat.uniforms.uMode.value = 0
  if (!live.length) { renderer.setRenderTarget(null); renderer.setClearColor(0x06182b); renderer.clear(); return }
  const a = live[0]; const b = live[1]
  renderBeat(a, rtA, t)
  if (b) {
    renderBeat(b, rtB, t)
    const tr = TR[a.index]
    mat.uniforms.uMode.value = tr.mode
    mat.uniforms.uP.value = clamp01((t - tr.at) / tr.dur)
    const c = a.seam?.(t) ?? { x: 0.5, y: 0.5, r: 1.3 }
    mat.uniforms.uC.value.set(c.x, c.y); mat.uniforms.uR.value = c.r ?? 1.3; mat.uniforms.uRX.value = c.rx ?? 0
  }
  renderer.setRenderTarget(null)
  renderer.render(quadScene, quadCam)
}

// A throwaway frame per beat compiles every shader before the first captured frame.
renderer.compile(quadScene, quadCam)
for (const b of beats) if (b) { await renderer.compileAsync(b.scene, b.camera); renderBeat(b, rtA, b.start) }
renderFrame(0)

window.film = { length: LENGTH, beats, tl, renderer }
window.seek = (t) => { renderFrame(t); renderer.getContext().finish() }
window.__ready = true
window.__duration = LENGTH

// Preview helper: scale the fixed stage into a smaller window.
{
  const fit = () => { const s = Math.min(innerWidth / W, innerHeight / H); document.getElementById('stage').style.transform = `scale(${s})` }
  if (!params.has('render')) { fit(); addEventListener('resize', fit) }
}
