'use client'

import { ChevronLeft, ChevronRight, Info, ListMinus, ListOrdered, Maximize, NotebookText, PanelLeft, Undo2 } from 'lucide-react'
import type { CSSProperties } from 'react'

/**
 * The control dock: one bar, three groups on a three-column grid. Left, the slide list (the sidebar's open button); middle, Back, the position and Next
 * (the only filled button, in the deck's accent); right, the things a presenter reaches for less often. The shell places it on the stage's own 140 .. 1780
 * columns, under the slide's content. `.cp-ui-pill` and its first `span` (the position) are what the check scripts read, so they keep those names.
 */
interface Props {
  style: CSSProperties
  position: string
  canPrev: boolean
  canNext: boolean
  navAvailable: boolean
  navOpen: boolean
  canReturn: boolean
  mode: 'full' | 'short'
  presenter: boolean
  onPrev: () => void
  onNext: () => void
  onToggleNav: () => void
  onReturn: () => void
  onMode: () => void
  onPresenter: () => void
  onCredits: () => void
  onFullscreen: () => void
}

export function DeckDock(p: Props) {
  return (
    <div className="cp-ui cp-dock" data-cp-dock style={p.style}>
      <div className="cp-ui-pill" role="toolbar" aria-label="Deck controls">
        <div className="cp-dock-group cp-dock-start">
          {p.navAvailable && (
            <button type="button" className="cp-btn" onClick={p.onToggleNav} aria-expanded={p.navOpen} aria-controls="cp-nav" aria-label="Slides" title="Slides (S)">
              <PanelLeft />
              <b>Slides</b>
            </button>
          )}
        </div>
        <div className="cp-dock-group cp-dock-mid">
          <button type="button" className="cp-btn" onClick={p.onPrev} aria-label="Previous" disabled={!p.canPrev} title="Back (left arrow)">
            <ChevronLeft />
            <b>Back</b>
          </button>
          <span className="cp-count" aria-hidden="true">{p.position}</span>
          <button type="button" className="cp-btn cp-btn-primary" onClick={p.onNext} aria-label="Next" disabled={!p.canNext} title="Next (right arrow)">
            <b>Next</b>
            <ChevronRight />
          </button>
        </div>
        <div className="cp-dock-group cp-dock-end">
          {p.canReturn && (
            <button type="button" className="cp-btn" onClick={p.onReturn} aria-label="Return to journey" title="Return to journey (Esc)">
              <Undo2 />
              <b>Return to journey</b>
            </button>
          )}
          <button type="button" className="cp-btn" onClick={p.onMode} aria-label={p.mode === 'full' ? 'Five-slide version' : 'Full deck'} title={`${p.mode === 'full' ? 'Five-slide version' : 'Full deck'} (M)`}>
            {p.mode === 'full' ? <ListMinus /> : <ListOrdered />}
            <b>{p.mode === 'full' ? 'Five-slide version' : 'Full deck'}</b>
          </button>
          {p.presenter && (
            <button type="button" className="cp-btn cp-btn-icon" onClick={p.onPresenter} aria-label="Presenter notes" title="Presenter notes (P)">
              <NotebookText />
            </button>
          )}
          <button type="button" className="cp-btn cp-btn-icon" onClick={p.onCredits} aria-label="Credits" title="Credits (C)">
            <Info />
          </button>
          <button type="button" className="cp-btn cp-btn-icon" onClick={p.onFullscreen} aria-label="Full screen" title="Full screen (F)">
            <Maximize />
          </button>
        </div>
      </div>
    </div>
  )
}
