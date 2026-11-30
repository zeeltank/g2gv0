// Beat 4, the name (19-24.5 s). The tiles fly in from every side and form "G2G" (a word sampled from a canvas bitmap, one tile per cell); the
// eleven-odd empty slots glow amber, then fill teal, and the whole word turns teal in a sweep. The camera pulls back and the name lands.
import { THREE, PAL, col, seg, mix, eo3, eo4, eoBack, eio2, hash, makeCamera, backdrop, dust, gridFloor, tileMesh, setInst, slotMesh, sampleText, kinetic, shiftView } from './kit.js'

const P = 0.37

export async function make({ beat, env, tl }) {
  const scene = new THREE.Scene()
  scene.environment = env; scene.environmentIntensity = 0.75
  scene.fog = new THREE.Fog(PAL.navy, 18, 40)
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0e3b66', cy: 0.42 })
  const dst = dust(scene, { n: 110, center: [0, 0, -3], box: [26, 14, 26] })
  const floor = gridFloor({ y: -3.6, alpha: 0.1, fade: 40 }); scene.add(floor)
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-4, 6, 8); scene.add(key)
  shiftView(camera, 0, -150)

  const { cells, cols } = sampleText('G2G', { rows: 12 })
  const N = cells.length
  const word = new THREE.Group(); scene.add(word)
  const tiles = tileMesh(N, { w: 0.33, h: 0.33, d: 0.26, r: 0.07 }); word.add(tiles)
  const slots = slotMesh(N, 0.33); word.add(slots.mesh)
  const gaps = [...Array(N).keys()].sort((a, b) => hash(a, 11) - hash(b, 11)).slice(0, 14)
  const gapRank = new Map(gaps.map((g, k) => [g, k]))
  const blues = ['#23648f', '#2b79a8', '#1d557d', '#2f84b2'].map(col), teals = ['#0e9f8e', '#12b3a0', '#0b8c7e', '#19c9b4'].map(col), tmp = new THREE.Color()
  const pick = (i) => Math.floor(hash(i, 8) * 4)
  const x0 = (cols - 1) / 2

  kinetic(tl, beat.lines[0].text, { cx: 960, w: 1500, y: 705, size: 134, align: 'center', accents: ['Growth'], at: 21.85, step: 0.13, out: 24.0, track: -0.045 })
  kinetic(tl, beat.lines[1].text, { cx: 960, w: 1500, y: 880, size: 46, weight: 600, color: PAL.mint, align: 'center', at: 22.55, step: 0.08, out: 24.0, track: -0.01 })

  return {
    scene, camera,
    frame(t) {
      for (let i = 0; i < N; i++) {
        const { x, y } = cells[i]
        const st = ((x + x0) / cols) * 0.9 + hash(i, 2) * 0.22
        const p = eo4(seg(t, 18.95 + st, 19.95 + st)), q = 1 - p
        const tx = x * P, ty = y * P
        const sx = (hash(i, 3) - 0.5) * 34 * q, sy = (hash(i, 4) - 0.5) * 20 * q, sz = (hash(i, 5) - 0.65) * 22 * q
        const wave = eio2(seg(t, 21.0 + ((x + x0) / cols) * 0.9, 21.55 + ((x + x0) / cols) * 0.9))
        if (gapRank.has(i)) {
          const F = 20.6 + gapRank.get(i) * 0.06
          const f = eoBack(seg(t, F, F + 0.45), 2.2)
          setInst(slots.mesh, i, tx + sx, ty + sy, sz, 1, 1, 1, q * 2, q * 3, 0); slots.aA.setX(i, p * (1 - seg(t, F, F + 0.25)))
          const s = Math.max(0.0001, f)
          setInst(tiles, i, tx, ty, 0, s, s, s, 0, 0, 0)
          tmp.copy(teals[3]).lerp(teals[pick(i)], seg(t, F + 0.2, F + 0.8)); tiles.setColorAt(i, tmp)
        } else {
          setInst(tiles, i, tx + sx, ty + sy, sz, 1, 1, 1, q * 3.2 + 0.0, q * 4.1, q * 2.3)
          setInst(slots.mesh, i, tx, ty, 0, 0.0001, 0.0001, 0.0001); slots.aA.setX(i, 0)
          tmp.copy(blues[pick(i)]).lerp(teals[pick(i)], wave); tiles.setColorAt(i, tmp)
        }
      }
      tiles.instanceMatrix.needsUpdate = true; tiles.instanceColor.needsUpdate = true
      slots.mesh.instanceMatrix.needsUpdate = true; slots.aA.needsUpdate = true
      slots.mat.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(t * 4)
      word.rotation.y = mix(0.5, -0.1, eio2(seg(t, 19, 24.5)))
      dst.set(t)
      const D = mix(8.6, 16.0, eio2(seg(t, 19.9, 22.9))) + 0.35 * seg(t, 22.9, 24.5)
      camera.position.set(Math.sin(t * 0.45) * 0.3, 0.5 + Math.sin(t * 0.3) * 0.12, D)
      camera.lookAt(0, 0, 0); camera.updateMatrixWorld()
    },
  }
}
