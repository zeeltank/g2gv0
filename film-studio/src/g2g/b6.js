// Beat 6, illustrative samples (32-38.5 s). The camera flies through five drawn dashboards (drawings with "Illustrative sample" in their own corner,
// rendered once from dash-art.tsx; no product screenshot). Each card sharpens in with a light sweep and dissolves as the camera passes through it.
import { THREE, PAL, seg, mix, eio2, makeCamera, backdrop, dust, gridFloor, panel, tex, kinetic, pill, scrim, shiftView } from './kit.js'

const POS = [[3.5, 0.2, -6.5, -0.42], [-3.5, 0.35, -11.1, 0.42], [3.5, 0.1, -15.7, -0.42], [-3.5, 0.3, -20.3, 0.42], [0, 0.15, -25.2, 0]]
const T0 = 32.0, T1 = 38.15
const camZ = (t) => 4 - 24.8 * mix(seg(t, T0, T1), eio2(seg(t, T0, T1)), 0.45)

export async function make({ beat, film, tl }) {
  const scene = new THREE.Scene()
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0e3b66', cy: 0.45 })
  const dst = dust(scene, { n: 160, center: [0, 0, -14], box: [16, 9, 40], size: 0.05 })
  const floor = gridFloor({ y: -2.9, alpha: 0.2, fade: 40 }); scene.add(floor)
  shiftView(camera, 0, -60)

  const cards = []
  for (let i = 0; i < 5; i++) {
    const map = await tex(`/dash/${film.meta.art.dashboards[i]}.png`)
    const c = panel({ w: 5.1, h: 3.4, radius: 0.18, map, fillA: 1, edge: '#dfeaf6', edgeA: 0.55, glow: 0.7, margin: 0.5 })
    c.u.uEdge.value.set(PAL.mint)
    c.mesh.position.set(POS[i][0], POS[i][1], POS[i][2]); c.mesh.rotation.y = POS[i][3]
    scene.add(c.mesh); cards.push(c)
  }
  const look = new THREE.Vector3()

  scrim(tl, { side: 'bottom', h: 330, at: 32.3, out: 38.0 })
  kinetic(tl, beat.lines[0].text, { cx: 960, w: 1800, y: 860, size: 60, align: 'center', accents: ['people'], at: 32.55, step: 0.07, out: 35.15, track: -0.035 })
  kinetic(tl, beat.lines[1].text, { cx: 960, w: 1800, y: 860, size: 60, align: 'center', accents: ['gap'], at: 35.35, step: 0.07, out: 38.0, track: -0.035 })
  pill(tl, beat.lines[2].text, { x: 96, y: 66, size: 28, color: PAL.amber, bg: 'rgba(6,24,43,0.85)', border: PAL.amber, at: 32.6, out: 38.0 })

  return {
    scene, camera,
    seam() { return { x: 0.5, y: 0.52, r: 1.3 } },
    frame(t) {
      const z = camZ(t), x = 0.55 * Math.sin((t - T0) * 0.95)
      camera.position.set(x, 0.25 + 0.1 * Math.sin(t * 1.1), z)
      look.set(x * 0.3, 0.2, z - 8); camera.lookAt(look); camera.updateMatrixWorld()
      cards.forEach((c, i) => {
        const dist = z - POS[i][2]
        const a = (1 - seg(dist, 17, 25)) * seg(dist, 0.5, 2.0) * (dist < 0 ? 0 : 1)
        c.u.uAlpha.value = a
        c.u.uSweep.value = mix(-0.4, 1.5, 1 - seg(dist, 5.0, 12.0))
        c.u.uLod.value = 3.0 * seg(dist, 13, 23)
        c.mesh.visible = a > 0.002
      })
      dst.set(t)
    },
  }
}
