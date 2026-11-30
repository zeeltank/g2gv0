/**
 * What differs from deck to deck, in one place: the Product Atlas, the order of the scenes, how many story slides there are and which scene ends the deck.
 * Pure TypeScript (no React), so the pages, the start-address reader and the tests can use it. The scenes themselves are registered in
 * components/domain/lms/client-presentation/decks.ts.
 */
import { DEFAULT_ATLAS_RUNTIME, type AtlasRuntime } from './atlas'
import { G2G_ATLAS } from './g2g-atlas'
import { FULL_ORDER, SHORT_ORDER, type Orders } from './navigation'

export interface DeckInfo {
  key: string
  atlas: AtlasRuntime
  orders: Orders
  /** The highest story-slide number (the Product Atlas slides are numbered from 201). */
  story: number
  /** The scene that closes the deck: the Next button stops there, and a lesson frame reports "completed" there. */
  endKey: string
  /** One sentence at the top of the Credits panel. */
  creditsNote: string
}

/** G2G: story scenes s1 to s5, the 59-second film (s10, the sixth slide), s6, then the Product Atlas (the hub, seven openers, seven tours), then s7 to s9. The five-slide version skips the atlas and the film. */
export const G2G_ORDERS: Orders = {
  full: ['s1', 's2', 's3', 's4', 's5', 's10', 's6', ...G2G_ATLAS.ATLAS_KEYS, 's7', 's8', 's9'],
  short: ['s1', 's4', 's6', 's8', 's9'],
}

export const DECK_INFO: Record<string, DeckInfo> = {
  scholarclone: {
    key: 'scholarclone',
    atlas: DEFAULT_ATLAS_RUNTIME,
    orders: { full: FULL_ORDER, short: SHORT_ORDER },
    story: 17,
    endKey: 's15',
    creditsNote: 'Photographs are illustrative stock imagery. They do not show ScholarClone customers.',
  },
  g2g: {
    key: 'g2g',
    atlas: G2G_ATLAS,
    orders: G2G_ORDERS,
    story: 10,
    endKey: 's9',
    creditsNote: 'Photographs and drawings are illustrative. They do not show G2G customers.',
  },
}

/** The slide numbers a start address may name for a deck: story slides 1..story and atlas slides 201..200+count. */
export const deckLimits = (key: string): { story: number; atlas: number } => {
  const d = DECK_INFO[key] ?? DECK_INFO.scholarclone
  return { story: d.story, atlas: d.atlas.ATLAS_KEYS.length }
}
