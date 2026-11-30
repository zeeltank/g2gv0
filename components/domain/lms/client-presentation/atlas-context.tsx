'use client'

import { createContext, useContext } from 'react'

import { DEFAULT_ATLAS_RUNTIME, type AtlasRuntime } from '@/lib/client-presentation/atlas'

/**
 * The Product Atlas of the deck that is playing. Every atlas and tour scene reads its products, plan and tours from here, so one scene set can play
 * ScholarClone's atlas or G2G's. Without a provider (the video render page, a test) the context holds ScholarClone's atlas, as before.
 */
export const AtlasContext = createContext<AtlasRuntime>(DEFAULT_ATLAS_RUNTIME)
export const AtlasProvider = AtlasContext.Provider
export const useAtlas = (): AtlasRuntime => useContext(AtlasContext)
