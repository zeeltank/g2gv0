/**
 * The Product Atlas of the G2G (Gaps to Growth) deck: its seven modules and their tours, built from generated/g2g/atlas.json
 * (scripts/client-presentation/build-atlas.mjs --deck g2g). ScholarClone's atlas lives in atlas.ts; both are made by createAtlas.
 */
import { createAtlas, type Atlas } from './atlas'
import g2gAtlasJson from './generated/g2g/atlas.json'

/** The rail labels: G2G's seven product names are long, so each pill carries a short form that fits on one line (the full names stay on the hub and the openers). */
export const G2G_SHORT_NAMES: Record<string, string> = {
  capability: 'Capability',
  sales: 'Sales & Marketing',
  talent: 'Talent',
  people: 'People',
  learning: 'Learning',
  tasks: 'Tasks & Projects',
  reports: 'Insight & Reports',
}

export const G2G_ATLAS = createAtlas(g2gAtlasJson as unknown as Atlas, G2G_SHORT_NAMES)
