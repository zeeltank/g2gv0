'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react'

import { DECKS, slideByN, type Deck } from '@/lib/client-presentation/deck'
import { buildDeckNav } from '@/lib/client-presentation/deck-nav'
import { detour as navDetour, orderOf, goto as navGoto, initial, keyAt, next as navNext, prev as navPrev, progress, returnFromDetour, setBeat as navSetBeat, setMode, type Mode, type NavState } from '@/lib/client-presentation/navigation'
import { rootVars } from '@/lib/client-presentation/palette'
import { firstBeatOfTab, tabForCode } from '@/lib/client-presentation/tour'

import './styles/base.css'
import './styles/chrome.css'
import { AtlasProvider } from './atlas-context'
import { RUNTIMES } from './decks'
import type { SceneNav } from './scenes/types'
import { DeckDock } from './ui/deck-dock'
import { DeckNavPanel, DeckNavRail, NAV_W } from './ui/deck-nav'

type Action =
  | { t: 'next' } | { t: 'prev' } | { t: 'beat'; beat: number } | { t: 'goto'; key: string; end?: boolean } | { t: 'detour'; key: string } | { t: 'return' } | { t: 'mode'; mode: Mode } | { t: 'sync'; state: NavState }

// One reducer per deck: how many beats a scene has depends on the deck's scenes.
const makeReducer = (beatsOf: (key: string) => number) => (s: NavState, a: Action): NavState => {
  switch (a.t) {
    case 'next': return navNext(s, beatsOf)
    case 'prev': return navPrev(s, beatsOf)
    case 'beat': return navSetBeat(s, a.beat, beatsOf)
    case 'goto': return navGoto(s, a.key, beatsOf, a.end)
    case 'detour': return navDetour(s, a.key)
    case 'return': return returnFromDetour(s)
    case 'mode': return setMode(s, a.mode)
    case 'sync': return a.state
  }
}

const CHANNEL = 'g2g-client-presentation'
export const STAGE_W = 1920
export const STAGE_H = 1080
/** The slides' own grid: the controls sit on the same 140 .. 1780 columns. */
const GRID_L = 140
const GRID_R = 1780
const DOCK_H = 44
const NAV_KEY = 'cp-nav'
const DECK_NAMES: Record<string, string> = { scholarclone: 'ScholarClone', g2g: 'G2G' }

interface Props {
  productKey: string
  /** Scene to open on ('s7'), or a slide number. */
  initialSlide?: number
  /** Open a scene already revealed to this beat (deep links and screenshots). */
  initialBeat?: number
  mode?: Mode
  embedded?: boolean
  /** The presenter window (P key and the button). Off on the public share page, where there are no presenter notes to show. */
  presenter?: boolean
}

export function ClientPresentation({ productKey, initialSlide, initialBeat, mode = 'full', embedded = false, presenter = true }: Props) {
  const deck: Deck = DECKS[productKey]
  const rt = RUNTIMES[productKey]
  const { beatsOf, scenes: SCENES } = rt
  const { PRODUCT_NAV, tourOf } = rt.info.atlas
  const reducedPref = useReducedMotion()
  const reduced = Boolean(reducedPref)
  const reducer = useMemo(() => makeReducer(rt.beatsOf), [rt])
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    const s = initial(mode, initialSlide ? (initialSlide > 200 ? `a${initialSlide - 200}` : `s${initialSlide}`) : undefined, rt.info.orders)   // 201 and up are the Product Atlas slides (a1, a2, ...)
    return initialBeat ? { ...s, beat: Math.min(Math.max(0, Math.floor(initialBeat)), beatsOf(keyAt(s))) } : s
  })
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 1920, h: 1080 })
  const [uiOn, setUiOn] = useState(true)
  const [credits, setCredits] = useState(false)
  // the slide sidebar: closed by default, remembered between visits; ?nav=open or ?nav=closed decides for a link; off in an embedded frame
  const navAvailable = !embedded
  const [navOpen, setNavOpenState] = useState(false)
  const setNavOpen = useCallback((open: boolean) => {
    setNavOpenState(open)
    try { window.localStorage.setItem(NAV_KEY, open ? 'open' : 'closed') } catch { /* private window: the choice just is not remembered */ }
  }, [])
  const channel = useRef<BroadcastChannel | null>(null)
  const stateRef = useRef(state)
  const uiTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const key = keyAt(state)
  const scene = SCENES[key]
  const slide = slideByN(deck, scene.slides[0])

  // Fit the fixed stage to the window, centred, never cropped.
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const scale = Math.min(box.w / STAGE_W, box.h / STAGE_H)
  const frameStyle: CSSProperties = { transform: `translate(${(box.w - STAGE_W * scale) / 2}px, ${(box.h - STAGE_H * scale) / 2}px) scale(${scale})` }

  useEffect(() => {
    if (!navAvailable) return
    let want: string | null = null
    try { want = new URLSearchParams(window.location.search).get('nav') ?? window.localStorage.getItem(NAV_KEY) } catch { /* ignore */ }
    // read after mount on purpose: the server renders the sidebar closed, and a lazy initial state would not match it on the client
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (want === 'open' || want === '1') setNavOpenState(true)
  }, [navAvailable])

  const showUi = useCallback(() => {
    setUiOn(true)
    if (uiTimer.current) clearTimeout(uiTimer.current)
    uiTimer.current = setTimeout(() => setUiOn(false), 3200)
  }, [])
  useEffect(() => {
    // The controls start visible and fade after a moment; the timer callback (not the effect body) changes state.
    const first = setTimeout(() => setUiOn(false), 3200)
    return () => {
      clearTimeout(first)
      if (uiTimer.current) clearTimeout(uiTimer.current)
    }
  }, [])

  const nav: SceneNav = useMemo(() => ({
    detour: (k) => dispatch({ t: 'detour', key: k }),
    goto: (k) => dispatch({ t: 'goto', key: k }),
    returnBack: () => dispatch({ t: 'return' }),
    canReturn: Boolean(state.back),
    setBeat: (beat) => dispatch({ t: 'beat', beat }),
  }), [state.back])

  const openPresenter = useCallback(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('view', 'presenter')
    url.searchParams.delete('embed')
    window.open(url.toString(), 'cp-presenter', 'width=900,height=900')
  }, [])

  const toggleFullscreen = useCallback(() => {
    const el = rootRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }, [])

  // Keyboard: the presenter drives with arrows, space and page keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key
      // a focused chrome button or sidebar row does its own thing on Enter and Space, and the list owns the vertical keys
      if (e.target instanceof HTMLElement && e.target.closest('.cp-ui')) {
        if ((k === 'Enter' || k === ' ') && e.target.closest('button')) return
        if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k) && e.target.closest('[data-cp-nav-list]')) return
      }
      // Shift + a digit opens the Nth tab of a product tour. It reads the physical key (e.code), so plain digits 1 to 5 stay "open this product".
      const tour = e.shiftKey ? tourOf(key) : null
      if (tour) {
        const tab = tabForCode(tour, e.code)
        const to = tab ? firstBeatOfTab(tour, tab) : null
        if (to !== null) { e.preventDefault(); dispatch({ t: 'beat', beat: to }); showUi(); return }
      }
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ' || k === 'Enter') { e.preventDefault(); dispatch({ t: 'next' }) }
      else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'Backspace') { e.preventDefault(); dispatch({ t: 'prev' }) }
      else if (k === 'Home') dispatch({ t: 'goto', key: keyAt(initial(state.mode)) })
      else if (k === 'End') dispatch({ t: 'goto', key: rt.info.endKey, end: true })
      else if (k === 'Escape') { if (credits) setCredits(false); else if (navOpen) setNavOpen(false); else if (state.back) dispatch({ t: 'return' }) }
      else if ((k === 's' || k === 'S') && navAvailable) setNavOpen(!navOpen)
      else if (/^[1-9]$/.test(k) && PRODUCT_NAV[Number(k) - 1]) dispatch({ t: 'goto', key: PRODUCT_NAV[Number(k) - 1].opener })   // 1 to 5: open a product of the Product Atlas
      else if ((k === 'p' || k === 'P') && presenter) openPresenter()
      else if (k === 'f' || k === 'F') toggleFullscreen()
      else if (k === 'c' || k === 'C') setCredits((v) => !v)
      else if (k === 'm' || k === 'M') dispatch({ t: 'mode', mode: state.mode === 'full' ? 'short' : 'full' })
      showUi()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [credits, key, navAvailable, navOpen, openPresenter, presenter, rt, setNavOpen, showUi, state.back, state.mode, toggleFullscreen, PRODUCT_NAV, tourOf])

  // Presenter window: broadcast the state, accept commands.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel(CHANNEL)
    channel.current = ch
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data as { t?: string }
      if (m?.t === 'cmd-next') dispatch({ t: 'next' })
      else if (m?.t === 'cmd-prev') dispatch({ t: 'prev' })
      else if (m?.t === 'hello') ch.postMessage({ t: 'state', key: keyAt(stateRef.current), beat: stateRef.current.beat, mode: stateRef.current.mode })
    }
    return () => { ch.close(); channel.current = null }
  }, [])
  useEffect(() => {
    stateRef.current = state
    channel.current?.postMessage({ t: 'state', key: keyAt(state), beat: state.beat, mode: state.mode })
    if (embedded && typeof window !== 'undefined' && window.parent !== window) {
      const pct = Math.round(progress(state, beatsOf) * 100)
      const last = keyAt(state) === rt.info.endKey && state.beat >= beatsOf(rt.info.endKey)
      window.parent.postMessage({ src: 'g2g-client-presentation', key: productKey, type: last ? 'completed' : 'progress', slide: scene.slides[0], step: state.pos + 1, of: orderOf(state.mode, rt.info.orders).length, mode: state.mode, percent: pct }, window.location.origin)
    }
  }, [beatsOf, embedded, productKey, rt, scene.slides, state])

  const order = orderOf(state.mode, rt.info.orders)
  const groups = useMemo(() => buildDeckNav({ deck, order, slideNumberOf: (k) => SCENES[k]?.slides[0] ?? null, atlas: rt.info.atlas }), [SCENES, deck, order, rt])
  const gotoSlide = useCallback((k: string) => { dispatch({ t: 'goto', key: k }); showUi() }, [showUi])

  // The dock sits on the stage's own columns (140 .. 1780, scaled), in the letterbox under the stage when the window leaves room for it, otherwise in the free band under the content.
  const stageW = STAGE_W * scale
  const stageH = STAGE_H * scale
  const stageLeft = (box.w - stageW) / 2
  const gridW = (GRID_R - GRID_L) * scale
  const dockW = Math.min(box.w - 32, Math.max(gridW, 720))
  const dockLeft = Math.min(Math.max(16, stageLeft + GRID_L * scale - (dockW - gridW) / 2), Math.max(16, box.w - dockW - 16))
  const letterbox = box.h - (box.h - stageH) / 2 - stageH
  const dockBottom = letterbox >= DOCK_H + 16 ? (letterbox - DOCK_H) / 2 : letterbox + Math.max(8, 16 * scale)
  const dockStyle: CSSProperties = { left: dockLeft, width: dockW, bottom: dockBottom }

  const pct = Math.round(progress(state, beatsOf) * 100)
  const Scene = scene.Component
  const credited = Object.entries(deck.assets).filter(([, a]) => a.src && a.credit)
  const atEnd = keyAt(state) === rt.info.endKey && state.beat >= beatsOf(rt.info.endKey)
  const lastOfShort = state.mode === 'short' && keyAt(state) === rt.info.endKey
  const positionLabel = state.mode === 'short' ? `Short ${state.pos + 1}/5` : `${state.pos + 1}/${order.length}`

  return (
    <AtlasProvider value={rt.info.atlas}>
    <div ref={rootRef} className="cp-root" data-deck={productKey} data-ui={uiOn ? 'on' : 'off'} data-nav={navAvailable && navOpen ? 'open' : 'closed'} onMouseMove={showUi} style={{ ...(rootVars as CSSProperties), ['--cp-side' as string]: navAvailable && navOpen ? `${NAV_W}px` : '0px' }} role="region" aria-label={deck.title}>
      <div className="cp-progress" style={{ width: `${pct}%` }} aria-hidden="true" />
      <div className="cp-stage" ref={stageRef}>
      <div className="cp-frame" style={frameStyle}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${state.mode}:${key}`}
            style={{ position: 'absolute', inset: 0 }}
            initial={{ opacity: reduced ? 1 : 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: reduced ? 1 : 0 }}
            transition={{ duration: reduced ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <Scene deck={deck} slide={slide} beat={state.beat} beats={scene.beats} entry={state.entry} reduced={reduced} nav={nav} short={state.mode === 'short'} />
          </motion.div>
        </AnimatePresence>
      </div>

      <DeckDock
        style={dockStyle}
        position={positionLabel}
        canPrev={state.pos > 0 || state.beat > 0}
        canNext={!(atEnd || lastOfShort && state.beat >= beatsOf(rt.info.endKey))}
        navAvailable={navAvailable}
        navOpen={navOpen}
        canReturn={Boolean(state.back)}
        mode={state.mode}
        presenter={presenter}
        onPrev={() => dispatch({ t: 'prev' })}
        onNext={() => dispatch({ t: 'next' })}
        onToggleNav={() => setNavOpen(!navOpen)}
        onReturn={() => dispatch({ t: 'return' })}
        onMode={() => dispatch({ t: 'mode', mode: state.mode === 'full' ? 'short' : 'full' })}
        onPresenter={openPresenter}
        onCredits={() => setCredits(true)}
        onFullscreen={toggleFullscreen}
      />
      </div>

      <div aria-live="polite" className="cp-sr">{`${slide.section}: slide ${state.pos + 1} of ${orderOf(state.mode, rt.info.orders).length}`}</div>

      {navAvailable && (
        <>
          <DeckNavRail groups={groups} currentKey={key} hidden={navOpen} onOpen={() => setNavOpen(true)} onGoto={gotoSlide} />
          <DeckNavPanel title={DECK_NAMES[productKey] ?? productKey} groups={groups} currentKey={key} total={order.length} open={navOpen} onClose={() => setNavOpen(false)} onGoto={gotoSlide} versionLabel={state.mode === 'short' ? 'Five-slide version' : 'Full deck'} />
        </>
      )}

      {credits && (
        <div className="cp-credits" role="dialog" aria-label="Image credits" onClick={() => setCredits(false)}>
          <div className="cp-credits-card" onClick={(e) => e.stopPropagation()}>
            <h2>Image credits</h2>
            <p>{rt.info.creditsNote}</p>
            <ul style={{ padding: 0 }}>
              {credited.length === 0 && <li>No credited images are placed yet.</li>}
              {credited.map(([slot, a]) => <li key={slot}><b>{slot}</b>: {a.ai ? 'AI-generated image. ' : ''}{a.credit}</li>)}
            </ul>
            <button type="button" onClick={() => setCredits(false)} style={{ marginTop: 10, padding: '10px 18px', borderRadius: 8, border: 0, background: '#1088f6', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Close</button>
          </div>
        </div>
      )}
    </div>
    </AtlasProvider>
  )
}
