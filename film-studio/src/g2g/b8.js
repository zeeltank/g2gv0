// Beat 8, what each person sees (45-52 s). Five G2G cartoons stand on pedestals along an arc. The five role lines of story slide 8 are lit in turn
// (about 1.25 s each, quoted verbatim): the pedestal glows, a light shaft opens above it and the cartoon steps forward. The camera tracks sideways.
import { THREE, PAL, col, seg, mix, eo3, eoBack, eio2, spline, makeCamera, backdrop, dust, gridFloor, sticker, tex, artUrl, kinetic, scrim } from './kit.js'

const R = 11, DTH = 0.3, T0 = 45.3, STEP = 1.25, TOP = -1.1

export async function make({ beat, film, tl }) {
  const scene = new THREE.Scene()
  scene.environment = null
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0e3b66', cy: 0.5 })
  const dst = dust(scene, { n: 120, center: [0, 0.5, -8], box: [30, 10, 16], size: 0.055 })
  const floor = gridFloor({ y: TOP - 0.32, alpha: 0.2, fade: 30 }); scene.add(floor)
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-3, 6, 4); scene.add(key); scene.add(new THREE.AmbientLight(0x88a8c8, 1.2))

  const ids = film.meta.art.cartoons.slice(7, 12)
  const roles = beat.lines.filter((l) => l.role === 'role').map((l) => l.text)
  const peds = []
  for (let i = 0; i < 5; i++) {
    const th = (i - 2) * DTH
    const g = new THREE.Group()
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.32, 56), new THREE.MeshStandardMaterial({ color: PAL.navy3, metalness: 0.45, roughness: 0.32 })); base.position.y = TOP - 0.16; g.add(base)
    const ringMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOn: { value: 0 }, uColor: { value: col(PAL.mint) } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uOn; uniform vec3 uColor; varying vec2 vP; void main(){ float d = length(vP); float a = (smoothstep(1.12, 1.0, d) * smoothstep(.78, .96, d) * (.55 + .45 * uOn) + exp(-abs(d - 1.0) * 7.) * .5 * uOn); gl_FragColor = vec4(uColor, a * (.22 + .78 * uOn)); }' })
    const ring = new THREE.Mesh(new THREE.CircleGeometry(1.4, 64), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = TOP + 0.01; g.add(ring)
    const shaftMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uOn: { value: 0 }, uColor: { value: col(PAL.teal2) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uOn; uniform vec3 uColor; varying vec2 vUv; void main(){ float a = pow(1. - vUv.y, 1.6) * .34 * uOn; gl_FragColor = vec4(uColor, a); }' })
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.1, 4.4, 40, 1, true), shaftMat); shaft.position.y = TOP + 2.2; g.add(shaft)
    const tx = await tex(artUrl(ids[i]), { premult: true })
    const asp = tx.image.width / tx.image.height
    const st = sticker(tx, { h: Math.min(3.1, 2.7 / asp) }); st.mesh.position.set(0, TOP + st.h / 2 + 0.06, 0); g.add(st.mesh)
    g.position.set(R * Math.sin(th), 0, -R * Math.cos(th)); g.rotation.y = -th
    scene.add(g)
    peds.push({ g, base, ringMat, shaftMat, st, th, T: T0 + STEP * i, y0: TOP + st.h / 2 + 0.06 })
  }

  kinetic(tl, beat.lines[0].text, { x: 96, y: 60, size: 72, accents: ['person'], at: 45.15, step: 0.09, out: 51.45 })
  scrim(tl, { side: 'bottom', h: 280, at: 45.3, out: 51.5, a: 0.7 })
  roles.forEach((s, i) => {
    const last = i === 4, nm = s.split(':')[0].split(' ')
    kinetic(tl, s, { cx: 960, w: 1800, y: 902, size: 54, align: 'center', accents: nm, accentColor: PAL.amber, color: PAL.white, at: peds[i].T, step: 0.05, out: last ? 51.45 : peds[i].T + STEP - 0.14, outDur: 0.2, track: -0.03 })
  })

  const ts = [45.0, ...peds.map((p) => p.T + 0.25), 52.0], xs = [peds[0].th - 0.18, ...peds.map((p) => p.th), peds[4].th + 0.1]
  const look = new THREE.Vector3()
  return {
    scene, camera,
    frame(t) {
      const a = spline(ts, xs, t)
      camera.position.set(R * Math.sin(a) * 0.92, 1.1, -2.4)
      look.set(R * Math.sin(a), 0.1, -R * Math.cos(a)); camera.lookAt(look); camera.updateMatrixWorld()
      peds.forEach((p, i) => {
        const e = eo3(seg(t, 44.7 + i * 0.08, 45.4 + i * 0.08))
        const on = eo3(seg(t, p.T, p.T + 0.3)), off = i < 4 ? eo3(seg(t, p.T + STEP - 0.1, p.T + STEP + 0.2)) : 0
        const lit = on * (1 - off)
        p.g.position.y = (1 - e) * -2.0 + lit * 0.1
        p.ringMat.uniforms.uOn.value = lit; p.shaftMat.uniforms.uOn.value = lit * e
        p.st.u.uAlpha.value = e; p.st.u.uDim.value = mix(0.5, 1, lit)
        const pop = 1 + 0.08 * lit * Math.min(1.25, eoBack(seg(t, p.T, p.T + 0.5), 2.2))
        p.st.mesh.scale.setScalar(pop); p.st.mesh.position.z = lit * 0.35
        p.st.mesh.position.y = p.y0 + (pop - 1) * p.st.h / 2
      })
      dst.set(t)
    },
  }
}
