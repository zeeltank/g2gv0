/**
 * The Product Atlas of the G2G (Gaps to Growth) deck: its seven modules and their tours, built from generated/g2g/atlas.json
 * (scripts/client-presentation/build-atlas.mjs --deck g2g). ScholarClone's atlas lives in atlas.ts; both are made by createAtlas.
 */
import { createAtlas, type Atlas } from './atlas'
import g2gAtlasJson from './generated/g2g/atlas.json'

export const G2G_ATLAS = createAtlas(g2gAtlasJson as unknown as Atlas)
