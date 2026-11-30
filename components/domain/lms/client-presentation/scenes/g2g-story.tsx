'use client'

import { useRef, type CSSProperties } from 'react'

import { textOf, textsOf } from '@/lib/client-presentation/deck'
import { themeVars } from '@/lib/client-presentation/palette'

import { useAtlas } from '../atlas-context'
import { SplitText } from '../motion/gsap'
import { useBeatTimeline } from '../motion/use-beat-timeline'

import './g2g-story.css'
import { stopKeys } from './atlas-shared'
import type { SceneProps } from './types'

/**
 * The story scenes of the G2G deck (slides 1 to 9). Each reads its words from the slide's lines by role, lays itself out on the 1920 x 1080 stage and plays from one
 * paused timeline (use-beat-timeline.ts). Nothing here is random: every position is a fixed number or a pure function of an index, so Back, a jump and the renderer agree.
 */
export const BEATS_OF: Record<number, number> = { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 3, 8: 5, 9: 3, 10: 0 }

/** "See: the skills each role needs" -> ["See", "the skills each role needs"]. */
const split = (t: string): [string, string] => {
  const i = t.indexOf(':')
  return i < 0 ? [t, ''] : [t.slice(0, i).trim(), t.slice(i + 1).trim()]
}

/* ---------- 1. the hook: a skills grid with gaps that close ---------- */
const COLS = 9
const ROWS = 6
const isGap = (r: number, c: number) => (r * 7 + c * 3) % 11 < 2 || (r === 2 && c === 5)
const GAPS: [number, number][] = []
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (isGap(r, c)) GAPS.push([r, c])

export function G2GHook({ slide, beat, beats, entry, reduced }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  useBeatTimeline(ref, (tl, { q }) => {
    const words = SplitText.create(q('.gs-h')[0], { type: 'words', mask: 'words' })
    tl.fromTo(q('.gs-cell'), { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.6, stagger: { each: 0.018, from: 'start' }, ease: 'back.out(1.6)' }, 0.1)
    tl.fromTo(words.words, { yPercent: 110, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1.0, stagger: 0.07, ease: 'power3.out' }, 0.3)
    tl.fromTo(q('.gs-support'), { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 1.5)
    tl.addLabel('b0', 2.7)
    // b1: the gaps close, one after another, and the line that says what G2G does arrives.
    tl.to(q('.gs-cell.gap'), { backgroundColor: 'var(--g2g-accent)', borderColor: 'var(--g2g-accent)', duration: 0.5, stagger: 0.12, ease: 'power2.out' }, 'b0+=0.1')
    tl.fromTo(q('.gs-closing'), { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 'b0+=0.9')
    tl.addLabel('b1', 'b0+=2.4')
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="ink" style={themeVars('ink')}>
      <div className="gs-wash" />
      <div className="gs-grid" aria-hidden="true">
        {Array.from({ length: ROWS * COLS }, (_, i) => {
          const r = Math.floor(i / COLS); const c = i % COLS
          return <span key={i} className={`gs-cell${isGap(r, c) ? ' gap' : ''}`} />
        })}
      </div>
      <h2 className="cp-display gs-h">{textOf(slide, 'headline')}</h2>
      <p className="gs-support">{textOf(slide, 'support')}</p>
      <p className="gs-closing">{textOf(slide, 'closing')}</p>
    </div>
  )
}

/* ---------- 2. where the gaps hide: five places around "the gap" ---------- */
// the ring and its five tags stay inside the deck grid (the widest tag, centred on x 1580, ends at about 1776)
const RING_C = { x: 1340, y: 560 }
const RING_POS = [{ x: 1340, y: 215 }, { x: 1580, y: 440 }, { x: 1580, y: 830 }, { x: 1090, y: 830 }, { x: 1045, y: 440 }]

export function G2GHidden({ slide, beat, beats, entry, reduced }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const tags = textsOf(slide, 'ring')
  useBeatTimeline(ref, (tl, { q }) => {
    const words = SplitText.create(q('.gs-h')[0], { type: 'words', mask: 'words' })
    tl.fromTo(q('.gs-ring'), { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 2.0, ease: 'power2.inOut' }, 0)
    tl.fromTo(words.words, { yPercent: 110, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1.0, stagger: 0.08, ease: 'power3.out' }, 0.3)
    tl.fromTo(q('.gs-centre'), { autoAlpha: 0, scale: 0.8 }, { autoAlpha: 1, scale: 1, duration: 0.8, ease: 'power3.out' }, 0.9)
    tl.fromTo(q('.gs-tag'), { autoAlpha: 0, scale: 0.88, y: 30 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.8, stagger: 0.16, ease: 'power3.out' }, 1.1)
    tl.addLabel('b0', 2.8)
    // b1: a thread runs from every place to the middle: they are one gap, seen from five sides.
    tl.fromTo(q('.gs-thread'), { drawSVG: '0% 0%', autoAlpha: 1 }, { drawSVG: '0% 100%', duration: 1.0, stagger: 0.14, ease: 'power2.inOut' }, 'b0+=0.1')
    tl.to(q('.gs-centre'), { backgroundColor: 'var(--g2g-accent)', color: '#04201c', duration: 0.6 }, 'b0+=0.9')
    tl.addLabel('b1', 'b0+=2.0')
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="ink" style={themeVars('ink')}>
      <div className="gs-wash" />
      <svg className="gs-svg" viewBox="0 0 1920 1080" aria-hidden="true">
        <ellipse className="gs-ring" cx={RING_C.x} cy={RING_C.y} rx="310" ry="345" fill="none" stroke="rgba(14,159,142,0.4)" strokeWidth="1.5" strokeDasharray="3 10" />
        {RING_POS.slice(0, tags.length).map((p, i) => <path key={i} className="gs-thread" d={`M${p.x} ${p.y} L${RING_C.x} ${RING_C.y}`} fill="none" stroke="var(--g2g-accent)" strokeWidth="3" strokeLinecap="round" opacity="0.8" />)}
      </svg>
      <h2 className="cp-display gs-h gs-h-left">{textOf(slide, 'headline')}</h2>
      <div className="gs-centre" style={{ left: RING_C.x, top: RING_C.y }}>{textOf(slide, 'centre')}</div>
      {tags.map((t, i) => <span key={t} className="gs-tag" style={{ left: RING_POS[i % 5].x, top: RING_POS[i % 5].y, transform: 'translate(-50%, -50%)' }}>{t}</span>)}
    </div>
  )
}

/* ---------- 3. familiar situations: three cards, then today against with G2G ---------- */
export function G2GFamiliar({ slide, beat, beats, entry, reduced }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const cards = textsOf(slide, 'card')
  useBeatTimeline(ref, (tl, { q }) => {
    tl.fromTo(q('.gs-h'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
    tl.fromTo(q('.gs-card'), { autoAlpha: 0, x: -60, rotate: -2 }, { autoAlpha: 1, x: 0, rotate: 0, duration: 0.8, stagger: 0.35, ease: 'power3.out' }, 0.5)
    tl.addLabel('b0', 2.4)
    // b1: the same situations as scattered notes, then as one tidy record.
    tl.to(q('.gs-card'), { scale: 0.92, opacity: 0.55, duration: 0.6 }, 'b0')
    tl.fromTo(q('.gs-cmp'), { autoAlpha: 0, y: 40 }, { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.3, ease: 'power3.out' }, 'b0+=0.2')
    tl.fromTo(q('.gs-row'), { scaleX: 0, transformOrigin: '0% 50%' }, { scaleX: 1, duration: 0.5, stagger: 0.12, ease: 'power2.out' }, 'b0+=1.0')
    tl.addLabel('b1', 'b0+=2.2')
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="paper" style={themeVars('paper')}>
      <h2 className="cp-display gs-h gs-h-paper gs-h-top">{textOf(slide, 'headline')}</h2>
      <div className="gs-cards">{cards.map((c) => <p key={c} className="gs-card">{c}</p>)}</div>
      <div className="gs-cmp gs-cmp-l">
        <b>{textOf(slide, 'compare-left')}</b>
        <div className="gs-notes" aria-hidden="true"><i /><i /><i /><i /><i /></div>
      </div>
      <div className="gs-cmp gs-cmp-r">
        <b>{textOf(slide, 'compare-right')}</b>
        <div className="gs-table" aria-hidden="true">{Array.from({ length: 5 }, (_, i) => <span key={i} className="gs-row" />)}</div>
      </div>
    </div>
  )
}

/* ---------- 4. from a gap to a plan, then the room chooses a question ---------- */
const NODE_AT = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }]   // See at the top, Measure right, Close at the bottom, Grow left
/** The module each question opens (the family key of G2G's atlas). */
const CHOOSER_FAMILY = ['capability', 'talent', 'talent', 'talent', 'sales']

export function G2GLoop({ slide, beat, beats, entry, reduced, nav }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { ATLAS_PLAN } = useAtlas()
  const steps = textsOf(slide, 'step').map(split)
  const chips = textsOf(slide, 'q')
  const target = (family: string) => ATLAS_PLAN.find((s) => s.kind === 'tour' && s.family === family)?.key ?? ATLAS_PLAN.find((s) => s.kind === 'opener' && s.family === family)?.key ?? null
  const R = 275
  const C = { x: 640, y: 625 }
  useBeatTimeline(ref, (tl, { q }) => {
    tl.fromTo(q('.gs-h'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
    tl.fromTo(q('.gs-orbit'), { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 2.0, ease: 'power2.inOut' }, 0.3)
    tl.fromTo(q('.gs-step'), { autoAlpha: 0, scale: 0.7 }, { autoAlpha: 1, scale: 1, duration: 0.6, stagger: 0.35, ease: 'back.out(1.8)' }, 0.8)
    tl.addLabel('b0', 2.8)
    // b1: the loop steps aside and the room picks the question on its mind.
    tl.to(q('.gs-loop'), { x: -150, scale: 0.9, transformOrigin: '50% 50%', duration: 0.9, ease: 'power3.inOut' }, 'b0')
    tl.fromTo(q('.gs-choose'), { autoAlpha: 0, x: 60 }, { autoAlpha: 1, x: 0, duration: 0.7, ease: 'power3.out' }, 'b0+=0.5')
    tl.fromTo(q('.gs-chip'), { autoAlpha: 0, x: 40 }, { autoAlpha: 1, x: 0, duration: 0.6, stagger: 0.1, ease: 'power2.out' }, 'b0+=0.8')
    tl.addLabel('b1', 'b0+=1.8')
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="ink" style={themeVars('ink')}>
      <div className="gs-wash" />
      <h2 className="cp-display gs-h gs-h-top">{textOf(slide, 'headline')}</h2>
      <div className="gs-loop">
        <svg className="gs-svg" viewBox="0 0 1920 1080" aria-hidden="true">
          <circle className="gs-orbit" cx={C.x} cy={C.y} r={R} fill="none" stroke="rgba(14,159,142,0.55)" strokeWidth="3" strokeDasharray="2 12" transform={`rotate(-90 ${C.x} ${C.y})`} />
        </svg>
        {steps.map(([name, desc], i) => (
          <div key={name} className="gs-step" style={{ left: C.x + NODE_AT[i].x * R, top: C.y + NODE_AT[i].y * R } as CSSProperties}>
            <span className="gs-step-n">{i + 1}</span>
            <b>{name}</b>
            <small>{desc}</small>
          </div>
        ))}
      </div>
      <div className="gs-choose">{textOf(slide, 'prompt')}</div>
      <div className="gs-chips">
        {chips.map((c, i) => {
          const to = target(CHOOSER_FAMILY[i] ?? '')
          return <button key={c} type="button" className="gs-chip" disabled={!to || beat < 1} onKeyDown={stopKeys} onClick={() => to && nav.detour(to)}>{c}</button>
        })}
      </div>
    </div>
  )
}

/* ---------- 5. introducing G2G ---------- */
export function G2GIntro({ slide, beat, beats, entry, reduced }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  useBeatTimeline(ref, (tl, { q }) => {
    tl.fromTo(q('.gs-brand'), { autoAlpha: 0, scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 1.0, ease: 'power3.out' }, 0.1)
    tl.fromTo(q('.gs-curve'), { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 1.8, ease: 'power2.inOut' }, 0.5)
    tl.fromTo(q('.gs-name'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 1.1)
    tl.addLabel('b0', 2.6)
    tl.fromTo(q('.gs-def'), { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 1.0, ease: 'power3.out' }, 'b0+=0.1')
    tl.addLabel('b1', 'b0+=1.3')
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="ink" style={themeVars('ink')}>
      <div className="gs-wash" />
      <svg className="gs-svg" viewBox="0 0 1920 1080" aria-hidden="true">
        <path className="gs-curve" d="M140 1000 C 600 1000, 900 960, 1180 800 S 1550 470, 1766 250" fill="none" stroke="var(--g2g-accent)" strokeWidth="6" strokeLinecap="round" />
        <circle cx="1766" cy="250" r="14" fill="var(--g2g-amber)" />
      </svg>
      <div className="gs-brand">{textOf(slide, 'brand')}</div>
      <h2 className="cp-display gs-name">{textOf(slide, 'headline')}</h2>
      <p className="gs-def">{textOf(slide, 'definition')}</p>
    </div>
  )
}

/* ---------- 6. the modules: seven tiles, each opens its module ---------- */
export function G2GModules({ slide, beat, beats, entry, reduced, nav }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { PRODUCT_NAV } = useAtlas()
  const tiles = textsOf(slide, 'product')
  useBeatTimeline(ref, (tl, { q }) => {
    tl.fromTo(q('.gs-h'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
    tl.fromTo(q('.gs-tile'), { autoAlpha: 0, y: 44 }, { autoAlpha: 1, y: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out' }, 0.4)
    tl.addLabel('b0', 2.0)
    // b1: the lead module: where most conversations start.
    tl.to(q('.gs-tile-0'), { scale: 1.04, transformOrigin: '0% 50%', duration: 0.6, ease: 'power2.out' }, 'b0')   // grows to the right, so it never crosses the left margin
    tl.to(q('.gs-tile:not(.gs-tile-0)'), { opacity: 0.55, duration: 0.6 }, 'b0')
    tl.addLabel('b1', 'b0+=0.9')
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="paper" style={themeVars('paper')}>
      <h2 className="cp-display gs-h gs-h-paper gs-h-top">{textOf(slide, 'headline')}</h2>
      <div className="gs-tiles">
        {tiles.map((t, i) => {
          const to = PRODUCT_NAV[i]?.opener
          return (
            <button key={t} type="button" className={`gs-tile gs-tile-${i}`} onKeyDown={stopKeys} onClick={() => to && nav.goto(to)} disabled={!to}>
              <span className="gs-tile-n">{i + 1}</span>
              <span className="gs-tile-t">{t}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- 7. one record behind every module ---------- */
// four nodes of width 300 spread evenly from the left margin (140) to the right edge (1780)
const CONN_X = [290, 737, 1183, 1630]

export function G2GConnected({ slide, beat, beats, entry, reduced }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const nodes = textsOf(slide, 'node')
  const links = textsOf(slide, 'link')
  useBeatTimeline(ref, (tl, { q }) => {
    tl.fromTo(q('.gs-h'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
    tl.fromTo(q('.gs-node'), { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.6, stagger: 0.25, ease: 'back.out(1.8)' }, 0.5)
    tl.addLabel('b0', 2.2)
    for (let i = 1; i <= 3; i++) {
      const at = `b${i - 1}`
      tl.fromTo(q(`.gs-conn-${i}`), { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 0.9, ease: 'power2.inOut' }, `${at}+=0.05`)
      tl.fromTo(q(`.gs-link-${i}`), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.6 }, `${at}+=0.6`)
      tl.addLabel(`b${i}`, `${at}+=1.4`)
    }
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="paper" style={themeVars('paper')}>
      <h2 className="cp-display gs-h gs-h-paper gs-h-top">{textOf(slide, 'headline')}</h2>
      <svg className="gs-svg" viewBox="0 0 1920 1080" aria-hidden="true">
        {[1, 2, 3].map((i) => <path key={i} className={`gs-conn-${i}`} d={`M${CONN_X[i - 1] + 150} 560 L${CONN_X[i] - 150} 560`} fill="none" stroke="var(--g2g-accent-d)" strokeWidth="5" strokeLinecap="round" />)}
      </svg>
      {nodes.map((n, i) => <div key={n} className="gs-node" style={{ left: CONN_X[i], top: 560 }}>{n}</div>)}
      {links.map((l, i) => <p key={l} className={`gs-link gs-link-${i + 1}`} style={{ left: (CONN_X[i] + CONN_X[i + 1]) / 2 }}>{l}</p>)}
    </div>
  )
}

/* ---------- 8. what each person sees: five buyers, one lit at a time ---------- */
export function G2GBuyers({ slide, beat, beats, entry, reduced, nav }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const roles = textsOf(slide, 'role').map(split)
  useBeatTimeline(ref, (tl, { q }) => {
    tl.fromTo(q('.gs-h'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
    tl.fromTo(q('.gs-role'), { autoAlpha: 0, y: 50 }, { autoAlpha: 1, y: 0, duration: 0.7, stagger: 0.14, ease: 'power3.out' }, 0.4)
    tl.addLabel('b0', 2.0)
    for (let i = 1; i <= 5; i++) {
      const at = `b${i - 1}`
      tl.to(q('.gs-role'), { opacity: 0.35, scale: 0.97, duration: 0.45 }, `${at}+=0.05`)
      tl.to(q(`.gs-role-${i - 1}`), { opacity: 1, scale: 1.03, duration: 0.45 }, `${at}+=0.05`)
      tl.addLabel(`b${i}`, `${at}+=0.8`)
    }
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="ink" style={themeVars('ink')}>
      <div className="gs-wash" />
      <h2 className="cp-display gs-h gs-h-top">{textOf(slide, 'headline')}</h2>
      <div className="gs-roles">
        {roles.map(([who, what], i) => (
          <button key={who} type="button" className={`gs-role gs-role-${i}`} onKeyDown={stopKeys} onClick={() => nav.setBeat(i + 1)}>
            <span className="gs-role-n">{i + 1}</span>
            <b>{who}</b>
            <span>{what}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------- 9. the next step ---------- */
export function G2GNext({ slide, beat, beats, entry, reduced }: SceneProps) {
  const ref = useRef<HTMLDivElement>(null)
  const items = textsOf(slide, 'item')
  useBeatTimeline(ref, (tl, { q }) => {
    const words = SplitText.create(q('.gs-h')[0], { type: 'words', mask: 'words' })
    tl.fromTo(words.words, { yPercent: 110, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 1.0, stagger: 0.08, ease: 'power3.out' }, 0.2)
    tl.fromTo(q('.gs-support'), { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 1.0)
    tl.fromTo(q('.gs-rail'), { drawSVG: '0% 0%' }, { drawSVG: '0% 100%', duration: 1.2, ease: 'power2.inOut' }, 1.2)
    tl.addLabel('b0', 2.4)
    for (let i = 1; i <= 3; i++) {
      const at = `b${i - 1}`
      tl.fromTo(q(`.gs-item-${i - 1}`), { autoAlpha: 0, y: 34 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out' }, `${at}+=0.05`)
      tl.addLabel(`b${i}`, `${at}+=1.0`)
    }
  }, { beat, beats, entry, reduced })
  return (
    <div ref={ref} className="cp-scene gs" data-theme="ink" style={themeVars('ink')}>
      <div className="gs-wash" />
      <svg className="gs-svg" viewBox="0 0 1920 1080" aria-hidden="true">
        <path className="gs-rail" d="M210 735 L1260 735" fill="none" stroke="rgba(14,159,142,0.6)" strokeWidth="3" strokeDasharray="2 12" />
      </svg>
      <h2 className="cp-display gs-h gs-h-wide">{textOf(slide, 'headline')}</h2>
      <p className="gs-support gs-support-top">{textOf(slide, 'support')}</p>
      <div className="gs-items">
        {items.map((t, i) => (
          <div key={t} className={`gs-item gs-item-${i}`}>
            <span className="gs-item-n">{i + 1}</span>
            <p>{t}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
