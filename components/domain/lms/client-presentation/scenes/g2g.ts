import { G2G_ATLAS } from '@/lib/client-presentation/g2g-atlas'
import { G2G_ORDERS } from '@/lib/client-presentation/decks'

import AtlasScene from './atlas-scenes'
import G2GFilm from './g2g-film'
import { BEATS_OF, G2GBuyers, G2GConnected, G2GFamiliar, G2GHidden, G2GHook, G2GIntro, G2GLoop, G2GModules, G2GNext } from './g2g-story'
import type { SceneDef } from './types'
import type { ComponentType } from 'react'
import type { SceneProps } from './types'

const STORY: ComponentType<SceneProps>[] = [G2GHook, G2GHidden, G2GFamiliar, G2GLoop, G2GIntro, G2GModules, G2GConnected, G2GBuyers, G2GNext, G2GFilm]

/** The scenes of the G2G deck. Story scenes are s1 to s10 (slide n is scene s<n>; s10 is the film); the Product Atlas scenes come from G2G's own plan. */
export const G2G_SCENES: Record<string, SceneDef> = {}
STORY.forEach((Component, i) => { G2G_SCENES[`s${i + 1}`] = { key: `s${i + 1}`, slides: [i + 1], beats: BEATS_OF[i + 1], Component } })
for (const a of G2G_ATLAS.ATLAS_PLAN) G2G_SCENES[a.key] = { key: a.key, slides: [a.n], beats: a.beats, Component: AtlasScene }

// A scene key in either order must exist, or navigation would land on nothing.
for (const k of [...G2G_ORDERS.full, ...G2G_ORDERS.short]) {
  if (!G2G_SCENES[k]) throw new Error(`G2G deck: no scene registered for ${k}`)
}
