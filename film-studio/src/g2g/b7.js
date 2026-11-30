// Beat 7, one record (38.5-45 s). A glowing core (the one record of people and roles) with four labelled nodes joined to it by threads that draw themselves
// (labels: story slide 7, verbatim). Seven module chips fly in one by one and dock on the core; the camera then dives in towards it.
import { THREE, PAL, col, seg, mix, eo3, eo4, eoBack, eio2, eio3, hash, makeCamera, backdrop, dust, labelTex, halo, followTag, kinetic, place } from './kit.js'
import { threadMaterial } from '../layout.js'

const NODES = [[-3.9, 1.9, 0.3, PAL.mint], [3.9, 1.5, 0.2, PAL.amber], [-3.6, -1.1, 0.6, PAL.teal2], [3.7, -1.0, 0.4, PAL.white]]
const DOCK = [[-38, 38], [38, 38], [-62, 0], [0, 0], [62, 0], [-38, -38], [38, -38]]   // azimuth, elevation (degrees) on the core, 0 = facing the camera
const D0 = 41.4, DSTEP = 0.24

export async function make({ beat, env, tl }) {
  const scene = new THREE.Scene()
  scene.environment = env; scene.environmentIntensity = 0.9
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0e3b66', cy: 0.5 })
  const dst = dust(scene, { n: 120, center: [0, 0, -2], box: [26, 14, 18], size: 0.05 })
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-4, 5, 7); scene.add(key)

  const core = new THREE.Group(); scene.add(core)
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.35, 64, 40), new THREE.MeshStandardMaterial({ color: PAL.navy3, emissive: PAL.teal, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.28, envMapIntensity: 1.3 }))
  core.add(sphere)
  const shell = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.92, 2)), new THREE.LineBasicMaterial({ color: PAL.mint, transparent: true, opacity: 0.22 }))
  core.add(shell)
  const glow = halo(PAL.teal2, 6.5, 0.55); scene.add(glow)

  /* four nodes, each joined to the core by a thread that draws itself */
  const nodes = NODES.map(([x, y, z, c], k) => {
    const p = new THREE.Vector3(x, y, z)
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 20), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9, roughness: 0.3 })); m.position.copy(p); scene.add(m)
    const h = halo(c, 1.9, 0.8); h.position.copy(p); scene.add(h)
    const dir = p.clone().normalize()
    const curve = new THREE.CatmullRomCurve3([dir.clone().multiplyScalar(1.4), dir.clone().multiplyScalar(2.6).add(new THREE.Vector3(0, 0.6 * (k % 2 ? -1 : 1), 0.5)), p.clone().sub(dir.clone().multiplyScalar(0.3))])
    const mat = threadMaterial(c)
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.035, 8, false), mat); scene.add(tube)
    return { m, h, mat, p }
  })

  /* seven module chips */
  const chipNames = beat.lines.filter((l) => l.role === 'chip').map((l) => l.text)
  const chips = chipNames.map((nm, k) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.49), new THREE.MeshBasicMaterial({ map: labelTex(nm, { w: 512, h: 168, bg: k % 2 ? PAL.mint : PAL.teal2, fg: PAL.navy }), transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    const [az, el] = DOCK[k].map((d) => THREE.MathUtils.degToRad(d))
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    const dock = dir.clone().multiplyScalar(1.64)
    mesh.position.copy(dock); mesh.lookAt(dir.clone().multiplyScalar(4)); core.add(mesh)
    return { mesh, dir, dock, T: D0 + DSTEP * k }
  })

  /* captions */
  kinetic(tl, beat.lines[0].text, { x: 96, y: 60, size: 70, accents: ['record'], at: 38.95, step: 0.09, out: 43.4 })
  const nodeTexts = beat.lines.filter((l) => l.role === 'node').map((l) => l.text)
  const tags = nodeTexts.map((s, k) => followTag(tl, s, { at: 39.75 + 0.3 * k, out: 43.4, size: 34, border: NODES[k][3] }))
  kinetic(tl, beat.lines.find((l) => l.role === 'link').text, { cx: 960, w: 1700, y: 925, size: 50, align: 'center', accents: ['same'], at: 42.55, step: 0.07, out: 44.15, track: -0.03 })

  const c0 = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion()
  return {
    scene, camera,
    frame(t) {
      const u = t - 38.5
      core.rotation.y = 0.2 * u * 0.4 - 0.2
      const done = seg(t, D0 + DSTEP * 7 - 0.2, D0 + DSTEP * 7 + 0.4)
      sphere.material.emissiveIntensity = 0.35 + 0.5 * eo3(done) + 0.12 * Math.sin(t * 3)
      const pulse = 1 + 0.035 * Math.sin(Math.max(0, t - 43) * 12) * seg(t, 43, 43.2) * (1 - seg(t, 43.6, 44.4))
      sphere.scale.setScalar(pulse); shell.scale.setScalar(1 + 0.02 * Math.sin(t * 2))
      glow.material.opacity = 0.35 + 0.25 * eo3(done)
      nodes.forEach((n, k) => {
        const s = eo3(seg(t, 39.3 + 0.3 * k, 39.8 + 0.3 * k)), pr = eo3(seg(t, 39.55 + 0.3 * k, 40.45 + 0.3 * k))
        n.m.scale.setScalar(Math.max(0.0001, eoBack(s, 2))); n.h.material.opacity = 0.8 * s; n.h.scale.setScalar(1.9 * (0.9 + 0.1 * Math.sin(t * 3 + k)))
        n.mat.uniforms.uProg.value = pr; n.mat.uniforms.uPulse.value = t > 41 ? ((t - 41) * 0.45 + k * 0.27) % 1 : -1
        place(tags[k], n.p, camera, 0, 34)
      })
      chips.forEach((c, k) => {
        const p = eo4(seg(t, c.T - 1.15, c.T)), r = 1 - p
        const swirl = r * 1.7 * (k % 2 ? 1 : -1)
        tmp.copy(c.dock).addScaledVector(c.dir, r * (7 + 4 * hash(k, 1)))
        const cs = Math.cos(swirl), sn = Math.sin(swirl); const x = tmp.x * cs + tmp.z * sn, z = -tmp.x * sn + tmp.z * cs
        c.mesh.position.set(x, tmp.y + r * (hash(k, 2) - 0.5) * 4, z)
        c.mesh.scale.setScalar(Math.max(0.0001, mix(0.6, 1, p)) * (1 + 0.1 * Math.max(0, 1 - seg(t, c.T, c.T + 0.35))))
        c.mesh.material.opacity = seg(t, c.T - 1.15, c.T - 0.7)
      })
      const k = eio3(seg(t, 43.15, 44.85))
      const az = mix(0.2, -0.15, eio2(seg(t, 38.5, 44))), R = mix(10.4, 9.6, eio2(seg(t, 38.5, 43.2))) * (1 - 0.6 * k)
      camera.position.set(R * Math.sin(az), 0.8, R * Math.cos(az)); camera.lookAt(c0); camera.updateMatrixWorld()
      dst.set(t)
    },
  }
}
