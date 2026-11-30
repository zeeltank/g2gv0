/**
 * Types and helpers for the client-facing presentation (ScholarClone first).
 *
 * The browser only ever sees the public deck written by scripts/client-presentation/export-deck.mjs from the checked story:
 * on-slide text, scenarios and image files. Claims, their sources, the visual direction, the presenter notes (say / ask / limits)
 * and the image-slot briefs stay out of this file's data; only presenter-deck.ts imports them, and only the signed-in presenter
 * window loads that. Keep it that way: the public share page (app/present) bundles this module.
 */
import { atlasSlides, DEFAULT_ATLAS_RUNTIME, type AtlasRuntime } from './atlas'
import { G2G_ATLAS } from './g2g-atlas'
import g2gDeckJson from './generated/g2g.public.json'
import deckJson from './generated/scholarclone.public.json'

export interface Line {
  role: string
  text: string
  kind: string
}

export interface Slot {
  id: string
  type: string
  brief: string
}

export interface Slide {
  n: number
  id: string
  section: string
  lines: Line[]
  say: string
  ask: string
  transition: string
  /** Presenter-only cautions (what to avoid clicking or claiming). Never rendered on a slide. */
  limits: string[]
  slots: Slot[]
}

export interface Scenario {
  id: string
  n: number
  title: string
  label: string
  slide: number
  situation: string
  challenge: string
  capability: string
  next_action: string
  value: string
}

export interface Asset {
  type: string
  src: string | null
  alt: string | null
  credit: string | null
  ai: boolean
  w: number | null
  h: number | null
  focus: string | null
}

export interface Deck {
  product: string
  title: string
  slides: Slide[]
  short: { n: number; title: string; uses: number[] }[]
  scenarios: Scenario[]
  assets: Record<string, Asset>
}

/** The Product Atlas slides are appended after the story slides (numbers from 201), so notes and slide lookups work the same way. */
export function withAtlas(d: Deck, atlas: AtlasRuntime = DEFAULT_ATLAS_RUNTIME): Deck {
  return { ...d, slides: [...d.slides, ...atlasSlides(atlas.ATLAS_PLAN, atlas.ATLAS)] }
}

/** What a deck must hold. ScholarClone: 12 to 18 slides, a five-slide version, five scenarios. G2G: 6 to 18 slides, a five-slide version, scenarios optional. */
export interface DeckLimits {
  minSlides: number
  maxSlides: number
  scenarios: number | null
}
export const SCHOLARCLONE_LIMITS: DeckLimits = { minSlides: 12, maxSlides: 18, scenarios: 5 }
export const G2G_LIMITS: DeckLimits = { minSlides: 6, maxSlides: 18, scenarios: null }

export const DECKS: Record<string, Deck> = {
  scholarclone: withAtlas(parseDeck(deckJson)),
  g2g: withAtlas(parseDeck(g2gDeckJson, G2G_LIMITS), G2G_ATLAS),
}

export const DECK_KEYS = Object.keys(DECKS)

export function parseDeck(raw: unknown, limits: DeckLimits = SCHOLARCLONE_LIMITS): Deck {
  const d = raw as Deck
  if (!d || !Array.isArray(d.slides) || d.slides.length < limits.minSlides || d.slides.length > limits.maxSlides) throw new Error(`deck: needs ${limits.minSlides} to ${limits.maxSlides} slides`)
  const seen = new Set<number>()
  for (const s of d.slides) {
    if (seen.has(s.n)) throw new Error(`deck: duplicate slide ${s.n}`)
    seen.add(s.n)
    if (!Array.isArray(s.lines) || !s.lines.length) throw new Error(`deck: slide ${s.n} has no lines`)
  }
  if (!Array.isArray(d.short) || d.short.length !== 5) throw new Error('deck: short version needs 5 slides')
  if (!Array.isArray(d.scenarios) || (limits.scenarios !== null && d.scenarios.length !== limits.scenarios)) throw new Error(`deck: needs ${limits.scenarios ?? 'a list of'} scenarios`)
  return d
}

export const linesOf = (slide: Slide, role: string): Line[] => slide.lines.filter((l) => l.role === role)
export const lineOf = (slide: Slide, role: string): Line | undefined => slide.lines.find((l) => l.role === role)
export const textOf = (slide: Slide, role: string): string => lineOf(slide, role)?.text ?? ''
export const textsOf = (slide: Slide, role: string): string[] => linesOf(slide, role).map((l) => l.text)

export function slideByN(deck: Deck, n: number): Slide {
  const s = deck.slides.find((x) => x.n === n)
  if (!s) throw new Error(`deck: no slide ${n}`)
  return s
}

/** Used by scenes that show an image: the slot's real file, or null while the photo has not been authorised and placed. */
export const assetOf = (deck: Deck, slot: string): Asset | null => deck.assets[slot] ?? null
