/**
 * Master setup: "Won and lost stages" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores two things and nothing else (the server refuses any other key, and both keys are always sent): `won_stage`, the stage of the shared stage list that means a deal was won,
 * and `lost_stage`, the one that means it was lost. Each is the stage's `value` (what a deal stores), chosen among the stages the server lists (`detail.pickers.stages`); the two boxes are
 * drawn from that list and nothing is typed. Until an organisation saves, the stages are `Closed Won` and `Closed Lost`, which is the server's starting value for each box
 * (`settings[].default`) and what everybody already gets.
 *
 * ── NOTHING DECIDES WHAT A STAGE MAY BE HERE ────────────────────────────────────────────────────────────
 *
 * What the server says is wrong with a box (a stage that is not in the list, the same stage twice) comes back as a sentence under `won_stage` or `lost_stage` and is shown under that
 * box. This file never works out whether a stage is won or lost, open or closed, and never counts a deal: the server's one reader answers for the pipeline and for the panel, so the screen and
 * the pipeline can never disagree. A stage the draft holds that the list does not (a stage the shared list has dropped since it was chosen) is kept as it is and drawn under its own words,
 * so a box never shows a stage it does not hold and saving the other box never strands the organisation.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────────────────────────────────
 *
 * Before the first save the boxes hold today's two words, which is what everybody already gets, so a form that has not been touched is "the same" as nothing saved and Save stays off. A draft
 * carries `fromDefaults`: true until the person changes a box or says "Use these values", and it counts as a difference.
 */

import type { AreaPickers, AreaSetting, PolicyPayload, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const DEAL_OUTCOMES_KEY = 'crm.deal_outcomes'

/** The paths the server uses for the two settings (its sentences come back under them). */
export const WON_PATH = 'won_stage'
export const LOST_PATH = 'lost_stage'

/** The stages everybody has until an organisation chooses: used only when the server does not give a starting value of its own. */
export const STANDARD_WON = 'Closed Won'
export const STANDARD_LOST = 'Closed Lost'

/** One stage a box offers: what a deal stores, and the words people read for it. */
export interface StageChoice {
  value: string
  label: string
}

export interface DealOutcomesDraft {
  /** The stage that means a deal was won: its value. */
  won_stage: string
  /** The stage that means a deal was lost: its value. */
  lost_stage: string
  /** Nothing is saved yet: today's two words are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: { won: boolean; lost: boolean }
  /** The stages the server lists to choose from, in its order. Not sent, not compared. */
  stages: StageChoice[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A stage from what the server sent: a string with something in it. Anything else is not a stage. */
function stageOf(value: unknown): string | null {
  if (typeof value !== 'string') return null

  return value.trim() === '' ? null : value
}

function settingOf(settings: readonly AreaSetting[], key: string): AreaSetting | undefined {
  return settings.find((setting) => setting.key === key)
}

/** Which of the two settings the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): DealOutcomesDraft['listed'] {
  return { won: settingOf(settings, WON_PATH) !== undefined, lost: settingOf(settings, LOST_PATH) !== undefined }
}

/** True when the server lists at least one setting the form can draw. */
export function anyListed(listed: DealOutcomesDraft['listed']): boolean {
  return listed.won || listed.lost
}

/** The stages of the server's list, as choices: a member that is not `{value, label}` is left out, a repeated value is kept once, and a label that is missing is the value. */
export function stageChoices(pickers: Pick<AreaPickers, 'stages'> | undefined): StageChoice[] {
  const list: unknown = pickers?.stages
  if (!Array.isArray(list)) return []

  const seen = new Set<string>()
  const out: StageChoice[] = []

  for (const entry of list) {
    if (!isRecord(entry)) continue

    const value = stageOf(entry.value)
    if (value === null || seen.has(value)) continue

    seen.add(value)
    out.push({ value, label: stageOf(entry.label) ?? value })
  }

  return out
}

/** The stage the server starts a box with (`settings[].default`), else today's word for it. */
function startingStage(settings: readonly AreaSetting[], key: string, fallback: string): string {
  return stageOf(settingOf(settings, key)?.default) ?? fallback
}

/** The form's copy of a rule the server sent, or of nothing (today's two words). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[], pickers?: Pick<AreaPickers, 'stages'>): DealOutcomesDraft {
  const common = { listed: listedSettings(settings), stages: stageChoices(pickers) }
  const won = startingStage(settings, WON_PATH, STANDARD_WON)
  const lost = startingStage(settings, LOST_PATH, STANDARD_LOST)

  if (raw === null) return { won_stage: won, lost_stage: lost, fromDefaults: true, ...common }

  return { won_stage: stageOf(raw[WON_PATH]) ?? won, lost_stage: stageOf(raw[LOST_PATH]) ?? lost, fromDefaults: false, ...common }
}

/** What is sent to the server and compared with what was saved: both stages, for what the server lists. */
export function cleanDraft(draft: DealOutcomesDraft): PolicyPayload {
  return {
    ...(draft.listed.won ? { [WON_PATH]: draft.won_stage } : {}),
    ...(draft.listed.lost ? { [LOST_PATH]: draft.lost_stage } : {}),
  }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: DealOutcomesDraft, b: DealOutcomesDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

// ── Changing the boxes ─────────────────────────────────────────────────────

/** The won stage changed. Whatever is chosen is a choice, so the draft is no longer where the form started. */
export function withWon(draft: DealOutcomesDraft, stage: string): DealOutcomesDraft {
  return { ...draft, won_stage: stage, fromDefaults: false }
}

/** The lost stage changed. */
export function withLost(draft: DealOutcomesDraft, stage: string): DealOutcomesDraft {
  return { ...draft, lost_stage: stage, fromDefaults: false }
}

/** "Use these values": today's two words stay the rule, as they are. */
export function acceptDefaults(draft: DealOutcomesDraft): DealOutcomesDraft {
  return { ...draft, fromDefaults: false }
}

/**
 * What one box offers: every stage the server lists, in its order, and, when the box holds a stage the list does not (one the list has dropped since it was chosen), that stage after them under
 * its own words, so the box always shows what it holds. Nothing is added when the box's stage is in the list.
 */
export function choicesFor(draft: DealOutcomesDraft, stage: string): StageChoice[] {
  return draft.stages.some((choice) => choice.value === stage) ? draft.stages : [...draft.stages, { value: stage, label: stage }]
}

/** The words people read for a stage the draft holds: the list's label, else the stage itself. */
export function labelOf(draft: DealOutcomesDraft, stage: string): string {
  return draft.stages.find((choice) => choice.value === stage)?.label ?? stage
}

// ── What the server's preview says ─────────────────────────────────────────

export interface OutcomeCounts {
  /** Deals that are not counted as won now and would be. */
  toWon: number
  /** Deals that are not counted as lost now and would be. */
  toLost: number
  /** Deals that count as won or lost now and would count as open. */
  toOpen: number
}

export interface DealOutcomesPreview {
  /** How many deals would count differently, or null when the server did not say. */
  counts: OutcomeCounts | null
  /** The server's plain sentences about what would change (none when nothing would). */
  notes: string[]
}

/** A count from what the server sent (a number or a numeric string), or null. */
function count(value: unknown): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN

  return Number.isInteger(found) && found >= 0 ? found : null
}

/** The three counts and the sentences of a preview, read defensively: a member the server did not send, or sent in a shape that is not a count or a sentence, is simply not shown. */
export function readPreview(result: PreviewResult): DealOutcomesPreview {
  const source = result.person
  const changes: unknown = source.changes
  const list: unknown = source.notes

  const toWon = isRecord(changes) ? count(changes.to_won) : null
  const toLost = isRecord(changes) ? count(changes.to_lost) : null
  const toOpen = isRecord(changes) ? count(changes.to_open) : null

  return {
    counts: toWon !== null && toLost !== null && toOpen !== null ? { toWon, toLost, toOpen } : null,
    notes: Array.isArray(list) ? list.filter((note): note is string => typeof note === 'string' && note.trim() !== '') : [],
  }
}
