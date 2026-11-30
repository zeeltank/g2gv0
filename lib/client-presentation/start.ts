import { ATLAS_KEYS } from './atlas'
import type { Mode } from './navigation'

/** How many story slides and atlas slides a deck has (decks.ts `deckLimits`). ScholarClone's by default. */
export interface StartLimits {
  story: number
  atlas: number
}

/**
 * Where the deck opens, from the page address: ?slide=, ?beat=, ?mode=short. Shared by the signed-in page
 * (app/module/lms/learning/client-presentation) and the public share page (app/present) so the two cannot drift apart.
 * Anything out of range is ignored, never trusted.
 */
export function deckStart(search: { get(name: string): string | null } | null, limits: StartLimits = { story: 17, atlas: ATLAS_KEYS.length }): { initialSlide: number | undefined; initialBeat: number | undefined; mode: Mode } {
  const slideParam = Number(search?.get('slide') ?? NaN)
  // 1 to `story` are the story slides; 201 and up the Product Atlas slides
  const initialSlide = Number.isInteger(slideParam) && ((slideParam >= 1 && slideParam <= limits.story) || (slideParam > 200 && slideParam <= 200 + limits.atlas)) ? slideParam : undefined
  const beatParam = Number(search?.get('beat') ?? NaN)
  return {
    initialSlide,
    initialBeat: Number.isInteger(beatParam) && beatParam > 0 ? beatParam : undefined,
    mode: search?.get('mode') === 'short' ? 'short' : 'full',
  }
}
