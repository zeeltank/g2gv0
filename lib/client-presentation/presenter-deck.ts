/**
 * The deck WITH its presenter notes (say, ask, then, the "careful" cautions). Only the presenter window imports this.
 *
 * It must never be imported by anything the public share page (app/present) renders: this module pulls the full
 * scholarclone.deck.json into the JavaScript of every page that reaches it. deck.ts is the notes-free copy for everything else.
 */
import { G2G_LIMITS, parseDeck, withAtlas, type Deck } from './deck'
import { G2G_ATLAS } from './g2g-atlas'
import g2gFullJson from './generated/g2g.deck.json'
import g2gTourNotesJson from './generated/g2g/atlas-presenter.json'
import fullJson from './generated/scholarclone.deck.json'
import tourNotesJson from './generated/atlas-presenter.json'

export const PRESENTER_DECKS: Record<string, Deck> = {
  scholarclone: withAtlas(parseDeck(fullJson)),
  g2g: withAtlas(parseDeck(g2gFullJson, G2G_LIMITS), G2G_ATLAS),
}

/** What to say on each tab of a product tour, by product key then tab (docs/client-presentation/content/atlas/tour-<product>.json, "notes"). */
// Product keys never repeat between decks (core, learn, ccb, insight, compass; capability, sales, talent, people, learning, tasks, reports), so one lookup serves both.
export const PRESENTER_TOUR_NOTES = { ...tourNotesJson, ...g2gTourNotesJson } as Record<string, Record<string, string>>
