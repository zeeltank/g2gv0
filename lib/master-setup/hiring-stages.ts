/**
 * Master setup: "Hiring stages" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores one thing and nothing else (the server refuses any other key): `labels`, the organisation's own word for each of the seven steps of hiring (`applied`, `screened`,
 * `assessment`, `interview`, `offer`, `hired`, `rejected`). The steps, their order and what each one means are fixed: an organisation renames a step, it does not add, remove or
 * reorder one. A step with no word of its own keeps the standard word (Applied, Screened, ...), so a box that is left empty is simply not sent, and a word is "saved for a step" only
 * when the person typed one. What the server says is wrong with a word (too long, a `<` or `>`, the same word as another step) comes back as a sentence for its box and is shown under
 * that box, so nothing here decides what a word may be; the box only stops typing at the server's own length.
 *
 * ── NO SECOND LIST ──────────────────────────────────────────────────────────
 *
 * Which stored status falls in which step belongs to the server, to the one reader the board, the reports and the candidate's own page use. This file only READS what the server
 * sends: the list of the seven steps (`readStageList`, which the Recruitment screens use) and the worked examples of the preview (`readPreview`). The map is only used here to find
 * the step a status is in when the server has said so; every rule the screens already had stays where it is, for a server that does not answer.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save every step has its standard word, so a form that has not been touched is "the same" as nothing saved and Save would stay off. That would leave an
 * organisation unable to keep the standard words as its own choice. So a draft carries `fromDefaults`: true until the person types a word or says "Use these values", and it counts
 * as a difference. Saying so sends no word at all: the standard words are not copied into the rule, they stay the standard.
 */

import type { AreaSetting, HiringStageKey, PolicyPayload, PreviewHiringStageExample, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const HIRING_STAGES_KEY = 'talent.hiring_stages'

/** The seven steps of hiring, in the order they are always read. Fixed. */
export const STAGE_KEYS: readonly HiringStageKey[] = ['applied', 'screened', 'assessment', 'interview', 'offer', 'hired', 'rejected']

/** The words every screen and report uses until an organisation says otherwise: the owner's seven. */
export const DEFAULT_WORDS: Readonly<Record<HiringStageKey, string>> = {
  applied: 'Applied',
  screened: 'Screened',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
}

/** The most characters a word has. The server decides; this is where the box stops typing when it says nothing else. */
export const WORD_MAX = 30

/** The path the server uses for the box of one step (its sentences come back under it), and for the words as a whole. */
export const LABELS_PATH = 'labels'
export const labelPath = (stage: HiringStageKey): string => `${LABELS_PATH}.${stage}`

/** One value for each of the seven steps. */
function eachStage<T>(make: (stage: HiringStageKey) => T): Record<HiringStageKey, T> {
  return {
    applied: make('applied'),
    screened: make('screened'),
    assessment: make('assessment'),
    interview: make('interview'),
    offer: make('offer'),
    hired: make('hired'),
    rejected: make('rejected'),
  }
}

export interface HiringStagesDraft {
  /** What is typed in each step's box, as typed. An empty box keeps the step's standard word and is not sent. */
  labels: Record<HiringStageKey, string>
  /** Nothing is saved yet: the standard words are where the form starts, not a choice. */
  fromDefaults: boolean
  /** The settings the server lists. A box the server does not list is not drawn and not sent. */
  listed: Record<HiringStageKey, boolean>
  /** The standard word of each step: the server's own when it gives one, else the owner's. Shown as the box's hint. Not sent, not compared. */
  defaults: Record<HiringStageKey, string>
  /** The most characters the server says a word has, for the box and the line under the group. Not sent, not compared. */
  max: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A word from what the server sent: a string with something in it, trimmed. Anything else is not a word. */
function wordOf(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const word = value.trim()

  return word === '' ? null : word
}

/** A whole number above 0 from what the server sent (a number or a numeric string), or null. */
function positive(value: unknown): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN

  return Number.isInteger(found) && found > 0 ? found : null
}

function settingOf(settings: readonly AreaSetting[], stage: HiringStageKey): AreaSetting | undefined {
  return settings.find((setting) => setting.key === labelPath(stage))
}

/** Which of the seven boxes the server lists. */
export function listedSettings(settings: readonly AreaSetting[]): HiringStagesDraft['listed'] {
  return eachStage((stage) => settingOf(settings, stage) !== undefined)
}

/** True when the server lists at least one of the seven boxes. */
export function anyListed(listed: HiringStagesDraft['listed']): boolean {
  return STAGE_KEYS.some((stage) => listed[stage])
}

/** The standard word of a step: the server's own default when it gives a word, else the owner's. */
export function defaultWord(settings: readonly AreaSetting[], stage: HiringStageKey): string {
  return wordOf(settingOf(settings, stage)?.default) ?? DEFAULT_WORDS[stage]
}

/** The most characters a word has: the smallest length the server gives for the boxes it lists, else 30. */
export function wordMax(settings: readonly AreaSetting[]): number {
  const given = STAGE_KEYS.map((stage) => positive(settingOf(settings, stage)?.max)).filter((value): value is number => value !== null)

  return given.length > 0 ? Math.min(...given) : WORD_MAX
}

/** The word a saved rule holds for one step, or '' when it holds none: `labels.<step>`, whatever shape surrounds it (a rule with no words may come back as an empty list). */
function savedWord(raw: PolicyPayload, stage: HiringStageKey): string {
  const labels = raw.labels

  return isRecord(labels) ? (wordOf(labels[stage]) ?? '') : ''
}

/** The form's copy of a rule the server sent, or of nothing (the standard words). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): HiringStagesDraft {
  const listed = listedSettings(settings)
  const defaults = eachStage((stage) => defaultWord(settings, stage))
  const max = wordMax(settings)

  if (raw === null) return { labels: eachStage(() => ''), fromDefaults: true, listed, defaults, max }

  return { labels: eachStage((stage) => savedWord(raw, stage)), fromDefaults: false, listed, defaults, max }
}

/** What is sent to the server and compared with what was saved: the words typed for the steps the server lists, trimmed, in the fixed order, and nothing else. */
export function cleanDraft(draft: HiringStagesDraft): PolicyPayload {
  if (!anyListed(draft.listed)) return {}

  const labels: Record<string, string> = {}

  for (const stage of STAGE_KEYS) {
    const word = draft.labels[stage].trim()
    if (draft.listed[stage] && word !== '') labels[stage] = word
  }

  return { labels }
}

/** True when two drafts say the same thing and neither is a starting form the other is not. */
export function sameDraft(a: HiringStagesDraft, b: HiringStagesDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b)) && a.fromDefaults === b.fromDefaults
}

/** A word changed. Whatever is typed is a choice, so the draft is no longer where the form started. */
export function withLabel(draft: HiringStagesDraft, stage: HiringStageKey, text: string): HiringStagesDraft {
  return { ...draft, labels: { ...draft.labels, [stage]: text }, fromDefaults: false }
}

/** "Use these values": the standard words stay the rule, as they are. */
export function acceptDefaults(draft: HiringStagesDraft): HiringStagesDraft {
  return { ...draft, fromDefaults: false }
}

// ── What the server's preview says ─────────────────────────────────────────

/** One thing the preview says about a step: where a stored status falls ("Shortlisted" is in Screened), or a sentence the server wrote whole. */
export type HiringExample = { status: string; word: string } | { sentence: string }

export interface HiringStagesExamples {
  /** The word each step has under the rule on screen, in the fixed order: only the steps the server gave a word for. */
  words: Array<{ stage: HiringStageKey; word: string }>
  /** The examples the server sent, in its order, only those that could be read. */
  examples: HiringExample[]
}

function stageOf(value: unknown): HiringStageKey | null {
  const key = typeof value === 'string' ? value.trim().toLowerCase() : ''

  return STAGE_KEYS.find((stage) => stage === key) ?? null
}

/**
 * The words and examples of a preview, read defensively: a member the server did not send, or sent in a shape that is not a word, is simply not shown. The words are the preview's
 * `labels` (by step), or, when it sends none, the examples that name a step and its word; they are always listed in the fixed order of the steps, whatever order they arrive in. An
 * example is either a stored `status` with the word of the step it falls in (the word is the example's own `label`, or the word of its `stage`), or a `sentence` written whole.
 */
export function readPreview(result: PreviewResult): HiringStagesExamples {
  const source = result.person
  const list: unknown = source.examples
  const entries: unknown[] = Array.isArray(list) ? list : []
  const given: unknown = source.labels
  const byStage = new Map<HiringStageKey, string>()

  if (isRecord(given)) {
    for (const stage of STAGE_KEYS) {
      const word = wordOf(given[stage])
      if (word !== null) byStage.set(stage, word)
    }
  } else {
    for (const entry of entries) {
      if (!isRecord(entry) || wordOf(entry.status) !== null) continue

      const stage = stageOf(entry.stage)
      const word = wordOf(entry.label)
      if (stage !== null && word !== null && !byStage.has(stage)) byStage.set(stage, word)
    }
  }

  const examples: HiringExample[] = []

  for (const entry of entries) {
    if (typeof entry === 'string') {
      const sentence = wordOf(entry)
      if (sentence !== null) examples.push({ sentence })
      continue
    }

    if (!isRecord(entry)) continue

    const example = entry as PreviewHiringStageExample
    const status = wordOf(example.status)

    if (status !== null) {
      const stage = stageOf(example.stage)
      const word = wordOf(example.label) ?? (stage === null ? null : (byStage.get(stage) ?? null))
      if (word !== null) examples.push({ status, word })
      continue
    }

    const sentence = wordOf(example.sentence)
    if (sentence !== null) examples.push({ sentence })
  }

  return { words: STAGE_KEYS.filter((stage) => byStage.has(stage)).map((stage) => ({ stage, word: byStage.get(stage) ?? '' })), examples }
}

// ── What the server's list of the steps says (the Recruitment screens) ─────

/** One step as the Recruitment screens read it from `GET /api/talent/hiring-stages`. */
export interface HiringStageEntry {
  key: HiringStageKey
  /** The organisation's word for the step now. */
  label: string
  /** The standard word. */
  defaultLabel: string
  /** The stored statuses that fall in this step. */
  statuses: string[]
  /** The status a move into this step writes, or null when the server did not say. */
  moveStatus: string | null
}

/** The list of steps inside what the server sent: the whole answer `{status, data: {stages}}`, its `data`, or the list itself. */
function listOf(value: unknown): unknown {
  if (Array.isArray(value)) return value
  if (!isRecord(value)) return null

  const data = value.data

  if (Array.isArray(data)) return data

  return isRecord(data) ? data.stages : value.stages
}

/**
 * The seven steps from what the server sent (the whole answer `{status, data: {stages}}`, its `data`, or the list itself), in the fixed order of the steps, or null when it holds none
 * that can be read: the screens then keep their own rules and words, so a server that does not answer, or answers in another shape, changes nothing. A step the server lists twice
 * keeps its first entry; a member that is not there is the standard (a word) or nothing (statuses).
 */
export function readStageList(value: unknown): HiringStageEntry[] | null {
  const list = listOf(value)

  if (!Array.isArray(list)) return null

  const found = new Map<HiringStageKey, HiringStageEntry>()

  for (const entry of list) {
    if (!isRecord(entry)) continue

    const key = stageOf(entry.key)
    if (key === null || found.has(key)) continue

    const defaultLabel = wordOf(entry.default_label) ?? DEFAULT_WORDS[key]
    const statuses = Array.isArray(entry.statuses) ? entry.statuses.map(wordOf).filter((status): status is string => status !== null) : []

    found.set(key, { key, label: wordOf(entry.label) ?? defaultLabel, defaultLabel, statuses, moveStatus: wordOf(entry.move_status) })
  }

  const entries = STAGE_KEYS.map((stage) => found.get(stage)).filter((entry): entry is HiringStageEntry => entry !== undefined)

  return entries.length > 0 ? entries : null
}

/** The step the server puts a stored status in (ignoring capitals and spaces at the ends), or null when the server has not listed it: the caller's own rules then decide. */
export function stageOfStatus(entries: readonly HiringStageEntry[] | null | undefined, status: string): HiringStageKey | null {
  const wanted = (status ?? '').trim().toLowerCase()

  if (!entries || wanted === '') return null

  return entries.find((entry) => entry.statuses.some((listed) => listed.toLowerCase() === wanted))?.key ?? null
}
