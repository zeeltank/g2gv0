// Beat 2, where the gaps hide (5-12 s). Five problem photographs (Pexels, from the G2G tours) hang on a curved wall; the camera glides along it.
// Each photograph is blurred until its tag lands, then it sharpens and its edge lights. The five tags are the lines of story slide 2, verbatim.
import { THREE, PAL, seg, mix, eo3, eoBack, eio2, spline, makeCamera, backdrop, dust, gridFloor, panel, tex, artUrl, kinetic, place, dom, gsap } from './kit.js'

const R = 15, D = 9.4, DTH = 0.335
const ACCENT = ['nobody', 'habit', 'unnoticed']

export async function make({ beat, film, tl }) {
  const scene = new THREE.Scene()
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0d3358', cy: 0.55 })
  const dst = dust(scene, { n: 110, center: [0, 0.5, -8], box: [30, 10, 16], size: 0.06 })
  const floor = gridFloor({ y: -2.7, alpha: 0.13, fade: 34, step: 1.2 }); scene.add(floor)

  const lines = beat.lines.filter((l) => l.role === 'ring').map((l) => l.text)
  const ids = film.meta.art.photos
  const cards = []
  for (let i = 0; i < 5; i++) {
    const map = await tex(artUrl(ids[i]))
    const th = (i - 2) * DTH
    const c = panel({ w: 4.4, h: 2.93, radius: 0.17, map, fillA: 1, edge: PAL.mint, glow: 0.4 })
    c.mesh.position.set(R * Math.sin(th), 0, -R * Math.cos(th)); c.mesh.rotation.y = -th
    scene.add(c.mesh)
    cards.push({ ...c, th, T: 6.25 + 1.05 * i })
  }

  /* the tags (one per photograph) follow their photograph on screen */
  const tags = cards.map((c, i) => {
    const outer = document.createElement('div'); outer.style.cssText = 'position:absolute;transform:translateX(-50%);will-change:left,top;'
    const p = document.createElement('div'); p.className = 'pill'
    p.style.cssText = 'position:relative;display:inline-block;font-size:37px;color:#f4f8fb;background:rgba(6,24,43,0.9);border:3px solid #7fe3d6;padding:0.3em 0.8em;opacity:0;'
    lines[i].split(' ').forEach((w, k, a) => { const s = document.createElement('span'); if (ACCENT.includes(w.replace(/[^a-z]/gi, ''))) { s.className = 'it'; s.style.color = PAL.amber; s.style.fontSize = '1.12em' } s.textContent = w + (k < a.length - 1 ? ' ' : ''); p.appendChild(s) })
    outer.appendChild(p); dom().appendChild(outer)
    tl.fromTo(p, { opacity: 0, scale: 1.3, filter: 'blur(10px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 0.46, ease: 'expo.out' }, c.T - 0.18)
    tl.to(p, { opacity: 0, duration: 0.25, ease: 'power2.in' }, 11.25)
    return outer
  })
  kinetic(tl, beat.lines[0].text, { x: 96, y: 62, size: 86, accents: ['gaps'], at: 5.4, step: 0.1, out: 11.25 })

  const ts = [5.0, ...cards.map((c) => c.T), 11.95], th = [cards[0].th - 0.17, ...cards.map((c) => c.th), cards[4].th + 0.07]
  const look = new THREE.Vector3(), anchor = new THREE.Vector3()
  return {
    scene, camera,
    frame(t) {
      const a = spline(ts, th, t)
      const rc = R - D
      camera.position.set(rc * Math.sin(a), 0.25 + 0.08 * Math.sin(t * 0.8), -rc * Math.cos(a))
      look.set(R * Math.sin(a), 0.05, -R * Math.cos(a)); camera.lookAt(look); camera.updateMatrixWorld()
      cards.forEach((c, i) => {
        const L = seg(t, c.T - 0.6, c.T + 0.12)
        c.u.uLod.value = 6.2 * (1 - eo3(L))
        c.u.uDim.value = mix(0.42, 1, eo3(L))
        c.u.uEdgeA.value = mix(0.2, 0.95, eo3(L)); c.u.uGlow.value = mix(0.1, 0.75, eo3(L))
        c.u.uSweep.value = mix(-0.4, 1.5, seg(t, c.T - 0.15, c.T + 0.75))
        c.u.uReveal.value = eio2(seg(t, 4.75 + i * 0.07, 5.55 + i * 0.07))
        const s = mix(0.94, 1, eoBack(seg(t, c.T - 0.3, c.T + 0.4), 1.2)); c.mesh.scale.set(s, s, 1)
        anchor.set(c.mesh.position.x, -1.62, c.mesh.position.z)
        place(tags[i], anchor, camera, 0, 0)
      })
      dst.set(t)
    },
  }
}
