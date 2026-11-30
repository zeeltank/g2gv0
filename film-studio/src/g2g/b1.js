// Beat 1, the question (0-5 s). A 9 x 6 matrix of tiles (the skills a company holds) rises in a wave on a tilted plane; eleven slots stay empty and
// glow amber (the gaps nobody has named). The camera pushes slowly in while the question rises word by word; "next year?" is amber.
// Pure function of t: every tile, slot and the camera are computed from the time alone.
import { THREE, PAL, col, seg, mix, eo4, eio2, hash, makeCamera, backdrop, dust, tileMesh, setInst, slotMesh, kinetic, scrim, shiftView } from './kit.js'

const COLS = 9, ROWS = 6, P = 1.2

export async function make({ env, beat, tl }) {
  const scene = new THREE.Scene()
  scene.environment = env; scene.environmentIntensity = 0.7
  scene.fog = new THREE.Fog(PAL.navy, 15, 30)
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0e3b66', cy: 0.35 })
  const dst = dust(scene, { n: 120, center: [0, 1, -3], box: [24, 12, 24] })
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-4, 7, 6); scene.add(key)
  shiftView(camera, 0, 110)

  const grid = new THREE.Group(); grid.rotation.x = -1.02; grid.position.set(0, -1.0, 0); scene.add(grid)
  const N = COLS * ROWS
  const tiles = tileMesh(N, { w: 1.0, h: 1.0, d: 0.34, r: 0.12 }); grid.add(tiles)
  const empties = [...Array(N).keys()].sort((a, b) => hash(a, 9) - hash(b, 9)).slice(0, 11)
  const isEmpty = new Set(empties)
  const slots = slotMesh(N, 1.0); grid.add(slots.mesh)
  const base = [], hi = col(PAL.teal2), tmp = new THREE.Color()
  for (let i = 0; i < N; i++) base.push(col(hash(i, 5) < 0.2 ? '#15667a' : hash(i, 6) < 0.5 ? PAL.navy3 : PAL.navy4))
  const delay = (i) => (i % COLS) * 0.05 + Math.floor(i / COLS) * 0.06 + hash(i, 2) * 0.1
  const pos = (i) => [((i % COLS) - (COLS - 1) / 2) * P, (Math.floor(i / COLS) - (ROWS - 1) / 2) * P]

  /* the question: two lines, centred; the last two words are amber italic */
  scrim(tl, { side: 'top', h: 470, at: 0.1, out: 4.3, a: 0.85 })
  kinetic(tl, beat.lines[0].text, { cx: 960, w: 1560, y: 112, size: 112, wrap: true, align: 'center', accents: ['next', 'year?'], at: 0.35, step: 0.15, out: 4.25, lh: 1.06, track: -0.04 })

  return {
    scene, camera,
    frame(t) {
      for (let i = 0; i < N; i++) {
        const [x, y] = pos(i)
        const p = eo4(seg(t, 0.15 + delay(i), 1.2 + delay(i)))
        if (isEmpty.has(i)) {
          setInst(tiles, i, x, y, 0, 0.0001, 0.0001, 0.0001)
          const a = eio2(seg(t, 0.15 + delay(i) + 0.7, 1.4 + delay(i)))
          setInst(slots.mesh, i, x, y, 0.02, 1, 1, 1); slots.aA.setX(i, a)
        } else {
          setInst(tiles, i, x, y, (1 - p) * -3.4, mix(0.6, 1, p), mix(0.6, 1, p), 1, (1 - p) * 0.9, 0, 0)
          setInst(slots.mesh, i, x, y, 0, 0.0001, 0.0001, 0.0001); slots.aA.setX(i, 0)
          // a soft teal light travels across the finished matrix
          const w = Math.exp(-Math.pow(((i % COLS) * 0.55 + Math.floor(i / COLS) * 0.4) - (t * 3.4 - 2.5), 2) / 0.9) * 0.55 * seg(t, 1.3, 1.8)
          tmp.copy(base[i]).lerp(hi, w); tiles.setColorAt(i, tmp)
        }
      }
      tiles.instanceMatrix.needsUpdate = true; tiles.instanceColor.needsUpdate = true
      slots.mesh.instanceMatrix.needsUpdate = true; slots.aA.needsUpdate = true
      slots.mat.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(t * 3.1)
      dst.set(t)
      const k = eio2(seg(t, 0, 5.3))
      camera.position.set(mix(-0.6, 0.5, k), mix(5.2, 4.4, k), mix(15.4, 12.6, k))
      camera.lookAt(0, mix(-0.5, -0.9, k), 0); camera.updateMatrixWorld()
    },
  }
}
