// Beat 3, the loop (12-19 s). SEE, MEASURE, CLOSE and GROW slam in one after the other, each with the subline of story slide 4. A glass ring carries a comet;
// when the comet reaches a node the node lights and its word lands. The camera orbits the ring; small tiles drift around it.
import { THREE, PAL, col, seg, mix, eo3, eoBack, eio2, hash, spline, makeCamera, backdrop, dust, tileMesh, setInst, halo, kinetic, slam, shiftView, orbit } from './kit.js'

const RR = 2.0
const COLORS = [PAL.mint, PAL.white, PAL.amber, PAL.teal2]
const H = [12.9, 14.3, 15.7, 17.1]   // the comet reaches node k (and its word lands)

export async function make({ env, beat, tl }) {
  const scene = new THREE.Scene()
  scene.environment = env; scene.environmentIntensity = 0.9
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0e3b66', cx: 0.7, cy: 0.5 })
  const dst = dust(scene, { n: 100, center: [0, 0, -2], box: [22, 11, 14], size: 0.05 })
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-3, 5, 6); scene.add(key)
  shiftView(camera, 400, 10)

  const g = new THREE.Group(); g.rotation.set(-0.5, 0, 0.18); scene.add(g)
  const glass = new THREE.Mesh(new THREE.TorusGeometry(RR, 0.085, 32, 220), new THREE.MeshStandardMaterial({ color: '#8fe9dd', metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.42, envMapIntensity: 1.8 }))
  g.add(glass)
  const disc = new THREE.Mesh(new THREE.CircleGeometry(RR - 0.06, 96), new THREE.MeshBasicMaterial({ color: PAL.navy2, transparent: true, opacity: 0.4, depthWrite: false })); disc.position.z = -0.05; g.add(disc)
  const trail = new THREE.Mesh(new THREE.RingGeometry(RR - 0.3, RR + 0.3, 200), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uHead: { value: 0 }, uA: { value: col(PAL.teal) }, uB: { value: col(PAL.mint) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uHead; uniform vec3 uA; uniform vec3 uB; varying vec2 vP;
      void main(){ float ang = atan(vP.y, vP.x); float s = mod(1.5708 - ang, 6.28318); float dd = uHead - s;
        float rd = abs(length(vP) - ${RR.toFixed(3)}); float core = 1. - smoothstep(0., .06, rd); float gl = exp(-rd * 9.) * .45;
        float done = step(0., dd) * step(uHead, 6.2832);
        float tail = exp(-max(dd, 0.) * 2.4) * step(0., dd); float head = exp(-pow(dd * 7., 2.));
        float a = (.1 + done * .38 + tail * .8 + head * 1.3) * (core + gl);
        gl_FragColor = vec4(mix(uA, uB, clamp(tail + head, 0., 1.)) * (1. + head * 1.5), a); }`,
  })); trail.position.z = 0.12; g.add(trail)

  const nodes = COLORS.map((c, k) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 20), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.15, roughness: 0.3, metalness: 0.1 }))
    const a = Math.PI / 2 - k * Math.PI / 2
    m.position.set(RR * Math.cos(a), RR * Math.sin(a), 0.03); g.add(m)
    const h = halo(c, 1.1, 0); h.position.copy(m.position); g.add(h)
    return { m, h }
  })
  const comet = halo(PAL.mint, 0.9, 1); g.add(comet)
  const cometCore = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff' })); g.add(cometCore)

  /* tiles drifting round the ring */
  const NT = 30, tiles = tileMesh(NT, { w: 0.3, h: 0.3, d: 0.12, r: 0.05, color: PAL.navy4 }); g.add(tiles)
  for (let i = 0; i < NT; i++) tiles.setColorAt(i, col(hash(i, 3) < 0.3 ? PAL.teal : hash(i, 4) < 0.5 ? PAL.navy3 : PAL.navy4))

  /* type: kicker, then four rows (word + subline) */
  kinetic(tl, beat.lines[0].text.toUpperCase(), { x: 110, y: 130, size: 28, weight: 800, color: PAL.mint, track: 0.14, at: 12.35, step: 0.06, out: 18.35 })
  const steps = beat.lines.filter((l) => l.role === 'step').map((l) => l.text.split(': '))
  steps.forEach(([w, sub], k) => {
    const y = 200 + k * 178
    slam(tl, w.toUpperCase(), { x: 108, y, size: 108, color: COLORS[k], at: H[k] - 0.05, dimAt: k < 3 ? H[k + 1] - 0.05 : null, dimTo: 0.5, out: 18.3 })
    kinetic(tl, sub, { x: 114, y: y + 118, size: 36, weight: 600, color: 'rgba(244,248,251,0.9)', track: -0.01, at: H[k] + 0.12, step: 0.05, out: 18.3 })
  })

  const ts = [12.0, 12.9, 13.35, 14.3, 14.75, 15.7, 16.15, 17.1, 17.55, 18.5], ks = [-0.6, 0, 0, 1, 1, 2, 2, 3, 3, 4]
  const c0 = new THREE.Vector3(0, 0, 0)
  return {
    scene, camera,
    frame(t) {
      const kk = spline(ts, ks, t), head = kk * Math.PI / 2, ang = Math.PI / 2 - head
      trail.material.uniforms.uHead.value = head
      comet.position.set(RR * Math.cos(ang), RR * Math.sin(ang), 0.05); cometCore.position.copy(comet.position)
      comet.material.opacity = seg(t, 12.0, 12.4)
      nodes.forEach((n, k) => {
        const lit = seg(t, H[k] - 0.08, H[k] + 0.3)
        n.m.material.emissiveIntensity = mix(0.15, 1.7, eo3(lit)); n.m.scale.setScalar(mix(0.7, 1, eoBack(lit, 2)) * (1 + 0.14 * Math.sin(t * 4 + k) * lit))
        n.h.material.opacity = eo3(lit) * 0.9; n.h.scale.setScalar(mix(0.5, 1.5, eo3(lit)) * (1 + 0.1 * Math.sin(t * 4 + k) * lit))
      })
      for (let i = 0; i < NT; i++) {
        const a = hash(i, 1) * 6.2832 + t * (0.05 + hash(i, 2) * 0.09), r = 3.0 + hash(i, 5) * 1.5, z = (hash(i, 6) - 0.5) * 2.6
        const s = eo3(seg(t, 11.9 + hash(i, 7) * 0.8, 12.9 + hash(i, 7) * 0.8))
        setInst(tiles, i, r * Math.cos(a), r * Math.sin(a) * 0.9, z, s, s, s, t * 0.4 + i, t * 0.3, t * 0.2 + i)
      }
      tiles.instanceMatrix.needsUpdate = true
      const k = eio2(seg(t, 11.9, 19.0))
      orbit(camera, c0, mix(9.6, 8.6, k), mix(-0.5, 0.5, k), mix(0.28, 0.36, k))
      dst.set(t)
    },
  }
}
