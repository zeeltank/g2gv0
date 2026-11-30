// Beat 5, seven connected modules (24.5-32 s). Seven glass slabs stand on an arc, each with a G2G cartoon sticker (die-cut, white border) and a number.
// The camera glides along the arc; the module names of story slide 6 arrive one every 0.9 s with a counter, and the slab of the name lifts and lights.
import { THREE, PAL, seg, mix, eo3, eo4, eoBack, eio2, spline, makeCamera, backdrop, dust, gridFloor, panel, sticker, tex, artUrl, labelTex, kinetic, gsap } from './kit.js'

const R = 12, DTH = 0.27, T0 = 25.45, STEP = 0.9

export async function make({ beat, film, tl }) {
  const scene = new THREE.Scene()
  const camera = makeCamera(35)
  backdrop(scene, camera, { a: '#0d3358', cy: 0.5 })
  const dst = dust(scene, { n: 110, center: [0, 0.5, -7], box: [30, 10, 16], size: 0.06 })
  const floor = gridFloor({ y: -2.35, alpha: 0.2, fade: 30 }); scene.add(floor)

  const names = beat.lines.filter((l) => l.role === 'product').map((l) => l.text)
  const ids = film.meta.art.cartoons.slice(0, 7)
  const slabs = []
  for (let i = 0; i < 7; i++) {
    const th = (i - 3) * DTH
    const grp = new THREE.Group()
    const slab = panel({ w: 2.9, h: 3.5, radius: 0.24, fill: PAL.navy2, fillA: 0.78, edge: PAL.mint, glow: 0.4 }); grp.add(slab.mesh)
    const tx = await tex(artUrl(ids[i]), { premult: true })
    const asp = tx.image.width / tx.image.height
    const st = sticker(tx, { h: Math.min(2.25, 2.55 / asp) }); st.mesh.position.set(0, -0.12, 0.07); grp.add(st.mesh)
    const badgeTex = labelTex(String(i + 1).padStart(2, '0'), { w: 256, h: 112, bg: PAL.teal, fg: PAL.navy, font: '800 64px Manrope', r: 40 })
    const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.32), new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, depthWrite: false })); badge.position.set(-0.78, 1.45, 0.09); grp.add(badge)
    grp.position.set(R * Math.sin(th), 0, -R * Math.cos(th)); grp.rotation.y = -th
    scene.add(grp)
    slabs.push({ grp, slab, st, th, t: T0 + STEP * i, badge })
  }

  /* captions: the title, then a counter and a name for every module */
  kinetic(tl, beat.lines[0].text, { x: 96, y: 60, size: 76, accents: ['connected'], at: 24.95, step: 0.09, out: 31.45 })
  names.forEach((nm, i) => {
    const t = T0 + STEP * i, last = i === 6
    const c = kinetic(tl, `${String(i + 1).padStart(2, '0')} of 7`, { x: 100, y: 770, size: 40, weight: 700, color: 'rgba(244,248,251,0.62)', at: t, step: 0.05, out: last ? 31.45 : t + STEP - 0.12, outDur: 0.2 })
    c.inners[0].style.color = PAL.amber; c.inners[0].style.fontSize = '1.7em'; c.inners[0].style.letterSpacing = '-0.03em'
    kinetic(tl, nm, { x: 96, y: 842, size: 92, at: t + 0.02, step: 0.06, out: last ? 31.45 : t + STEP - 0.12, outDur: 0.2, track: -0.04 })
  })

  const ts = [24.5, ...slabs.map((s) => s.t + 0.28), 32.2], thf = [slabs[0].th - 0.09, ...slabs.map((s) => s.th), slabs[6].th + 0.12]
  const look = new THREE.Vector3()
  return {
    scene, camera,
    frame(t) {
      const a = spline(ts, thf, t)
      const rc = R - mix(11.2, 9.6, eio2(seg(t, 24.5, 32)))
      camera.position.set(rc * Math.sin(a * 0.8), 0.45, -rc * Math.cos(a * 0.8) + 0.3)
      look.set(R * Math.sin(a) * 0.96, 0.0, -R * Math.cos(a)); camera.lookAt(look); camera.updateMatrixWorld()
      slabs.forEach((s, i) => {
        const e = eo4(seg(t, 24.5 + i * 0.07, 25.35 + i * 0.07))
        const on = eo3(seg(t, s.t - 0.1, s.t + 0.3)), off = i < 6 ? eo3(seg(t, s.t + STEP - 0.15, s.t + STEP + 0.15)) : 0
        const act = on * (1 - off)
        s.grp.position.y = (1 - e) * -2.4 + act * 0.12
        s.grp.scale.setScalar(1 + 0.07 * act)
        const dim = mix(0.62, 1, act)
        s.slab.u.uAlpha.value = e; s.slab.u.uDim.value = dim; s.slab.u.uEdgeA.value = mix(0.35, 1, act); s.slab.u.uGlow.value = mix(0.15, 0.95, act)
        s.slab.u.uSweep.value = mix(-0.4, 1.5, seg(t, s.t, s.t + 0.75))
        s.st.u.uAlpha.value = e; s.st.u.uDim.value = mix(0.7, 1, act)
        s.badge.material.opacity = e
        s.st.mesh.position.z = 0.07 + act * 0.22; s.st.mesh.scale.setScalar(1 + 0.06 * act)
      })
      dst.set(t)
    },
  }
}
