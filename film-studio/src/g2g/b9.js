// Beat 9, the invitation (52-59 s). The complete teal grid (every slot filled) lies on the floor; the camera rises from a low angle to straight down
// while "Start with a fit review" and "Tell us the problem that matters most." arrive, then the lock-up "G2G, Gaps to Growth". Fully static from 57 s.
import { THREE, PAL, col, seg, mix, eo3, eo4, eio3, hash, makeCamera, backdrop, tileMesh, setInst, kinetic, scrim, dom, shiftView, gsap } from './kit.js'

const COLS = 9, ROWS = 6, P = 1.2, FREEZE = 57

export async function make({ beat, env, tl }) {
  const scene = new THREE.Scene()
  scene.environment = env; scene.environmentIntensity = 0.7
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0d3358', cy: 0.5 })
  const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-4, 8, 4); scene.add(key)
  shiftView(camera, 0, 95)

  const N = COLS * ROWS
  const grid = new THREE.Group(); grid.rotation.x = -Math.PI / 2; scene.add(grid)   // tiles face up
  const tiles = tileMesh(N, { w: 1.0, h: 1.0, d: 0.34, r: 0.12 }); grid.add(tiles)
  const base = ['#0b6f66', '#0e8a7c', '#0c7a6f', '#12988a'].map(col), hi = col(PAL.mint), tmp = new THREE.Color()
  for (let i = 0; i < N; i++) tiles.setColorAt(i, base[Math.floor(hash(i, 8) * 4)])

  scrim(tl, { side: 'top', h: 330, at: 52.3, a: 0.92 })
  kinetic(tl, beat.lines[0].text, { cx: 960, w: 1700, y: 66, size: 92, align: 'center', accents: ['fit', 'review'], at: 52.5, step: 0.11, track: -0.04 })
  kinetic(tl, beat.lines[1].text, { cx: 960, w: 1700, y: 186, size: 54, weight: 600, color: PAL.mint, align: 'center', at: 53.55, step: 0.07, track: -0.02 })
  const band = document.createElement('div')
  band.style.cssText = 'position:absolute;left:260px;top:600px;width:1400px;height:200px;border-radius:30px;background:rgba(6,24,43,0.82);border:3px solid rgba(127,227,214,0.55);opacity:0;'
  dom().appendChild(band)
  tl.fromTo(band, { opacity: 0, scale: 0.94 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'expo.out' }, 55.0)
  const lock = kinetic(tl, beat.lines[2].text, { cx: 960, w: 1380, y: 640, size: 112, align: 'center', accents: ['Gaps', 'to', 'Growth'], at: 55.25, step: 0.1, track: -0.04 })

  const c0 = new THREE.Vector3(0, 0, 0)
  return {
    scene, camera,
    frame(t) {
      const tt = Math.min(t, FREEZE)
      for (let i = 0; i < N; i++) {
        const c = i % COLS, r = Math.floor(i / COLS)
        const p = eo4(seg(tt, 51.75 + c * 0.04 + r * 0.05, 52.6 + c * 0.04 + r * 0.05))
        setInst(tiles, i, (c - (COLS - 1) / 2) * P, (r - (ROWS - 1) / 2) * P, (1 - p) * -0.9, mix(0.85, 1, p), mix(0.85, 1, p), 1)
        const w = Math.exp(-Math.pow(c * 0.6 + r * 0.5 - ((tt - 52.2) * 3.2 - 2), 2) / 1.3) * 0.55 * (1 - seg(tt, 55.4, 56.2))
        tmp.copy(base[Math.floor(hash(i, 8) * 4)]).lerp(hi, w); tiles.setColorAt(i, tmp)
      }
      tiles.instanceMatrix.needsUpdate = true; tiles.instanceColor.needsUpdate = true
      const k = eio3(seg(tt, 52.0, 56.6)), el = mix(0.32, 1.54, k), d = mix(19.5, 17.2, k)
      camera.position.set(0, d * Math.sin(el), d * Math.cos(el)); camera.lookAt(c0); camera.updateMatrixWorld()
    },
  }
}
