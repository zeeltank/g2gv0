import { DECK_INFO, type DeckInfo } from '@/lib/client-presentation/decks'

import { SCENES } from './scenes'
import { G2G_SCENES } from './scenes/g2g'
import type { SceneDef } from './scenes/types'

/** What the player needs to play one deck: its info (atlas, orders, end scene) and its scenes. */
export interface DeckRuntime {
  info: DeckInfo
  scenes: Record<string, SceneDef>
  beatsOf: (key: string) => number
}

const make = (key: string, scenes: Record<string, SceneDef>): DeckRuntime => ({ info: DECK_INFO[key], scenes, beatsOf: (k) => scenes[k]?.beats ?? 0 })

export const RUNTIMES: Record<string, DeckRuntime> = {
  scholarclone: make('scholarclone', SCENES),
  g2g: make('g2g', G2G_SCENES),
}
