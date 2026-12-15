/**
 * "More options": what to do when the last run is still going, what to do about a run the clock missed, how many times to try again, and when to stop.
 *
 * The defaults are the server's (DefinitionValidator::settings): three tries again, skip a run while the last one is still going, run a missed one once if it is not more than
 * an hour late, pause after five failed runs in a row. Every choice has a sentence in plain words, because the words the server uses (overlap, misfire, grace) mean nothing to
 * the person.
 *
 * `overlap`, `misfire` and the grace period are decided by the SCHEDULE half of the engine only (ScheduleMaterializer): a workflow started by hand or by an event never reads
 * them. So they are drawn, and sent, only for a workflow on a schedule; offering them anywhere else would be a control that does nothing.
 *
 * Pure, no React. Tested in settings.test.ts.
 */
import type { AutomationTriggerKind, MisfirePolicy, OverlapPolicy, SettingsDoc } from '@/lib/platform/automations'
import { countOf, minutesInWords } from './labels'

export interface SettingsDraft {
  retries: string
  overlap: OverlapPolicy
  misfire: MisfirePolicy
  graceMin: string
  pauseAfter: string
}

export const DEFAULT_SETTINGS: Readonly<SettingsDraft> = { retries: '3', overlap: 'skip', misfire: 'fire_once', graceMin: '60', pauseAfter: '5' }

export const OVERLAP_CHOICES: ReadonlyArray<{ value: OverlapPolicy; label: string; help: string }> = [
  { value: 'skip', label: 'Skip the new run', help: 'The new run is not started and is noted as skipped.' },
  { value: 'queue_one', label: 'Start it when the last one is done', help: 'One new run waits behind the last one. Any more are skipped.' },
  { value: 'allow', label: 'Run both at the same time', help: 'The new run starts straight away, even though the last one is still going.' },
]

export const MISFIRE_CHOICES: ReadonlyArray<{ value: MisfirePolicy; label: string; help: string }> = [
  { value: 'fire_once', label: 'Run it once, if it is not too late', help: 'One run is made for the latest missed time, as long as it is not later than the limit below.' },
  { value: 'skip', label: 'Skip it', help: 'A missed run is noted as missed and is never started late.' },
  { value: 'catch_up', label: 'Run every one that was missed', help: 'One run is made for each missed time, up to 5 at a time.' },
]

export const RETRY_CHOICES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '0', label: 'Do not try again' },
  { value: '1', label: 'Try again once' },
  { value: '2', label: 'Try again up to 2 times' },
  { value: '3', label: 'Try again up to 3 times' },
]

/** A stored settings document as choices. Anything missing takes the server's default. */
export function settingsFromDoc(doc: Partial<SettingsDoc> | null | undefined): SettingsDraft {
  const d = doc ?? {}
  const text = (v: unknown, fallback: string) => (v === null || v === undefined || v === '' ? fallback : String(v))

  return {
    retries: text(d.retries, DEFAULT_SETTINGS.retries),
    overlap: (d.overlap ?? DEFAULT_SETTINGS.overlap) as OverlapPolicy,
    misfire: (d.misfire ?? DEFAULT_SETTINGS.misfire) as MisfirePolicy,
    graceMin: text(d.misfire_grace_min, DEFAULT_SETTINGS.graceMin),
    pauseAfter: text(d.pause_after_failures, DEFAULT_SETTINGS.pauseAfter),
  }
}

const num = (text: string, fallback: number): number | string => {
  const t = text.trim()

  return t === '' ? fallback : Number.isFinite(Number(t)) ? Number(t) : t
}

/**
 * What the server is sent. The schedule-only settings go only with a schedule; for anything else the server fills in its own defaults, which are never read.
 * A box that was left empty is sent as the default, and one that holds something that is not a number is sent as typed so the server explains it.
 */
export function settingsToDoc(s: SettingsDraft, kind: AutomationTriggerKind | ''): Partial<SettingsDoc> {
  const doc: Partial<SettingsDoc> = {
    retries: num(s.retries, 3) as number,
    pause_after_failures: num(s.pauseAfter, 5) as number,
  }
  if (kind === 'schedule') {
    doc.overlap = s.overlap
    doc.misfire = s.misfire
    // The box for the grace period is drawn only for "run it once". The server checks the number whatever the clock is told to do with a missed run, so a mistake left in a box
    // that is no longer on the page would be refused with a sentence nobody can act on: a number that is wrong goes as the usual one when nobody can see it.
    doc.misfire_grace_min = (s.misfire === 'fire_once' || usableGrace(s.graceMin) ? num(s.graceMin, 60) : 60) as number
  }

  return doc
}

/** A grace period the server accepts: a whole number of minutes from 0 to 1440. */
function usableGrace(text: string): boolean {
  const t = text.trim()

  return /^\d+$/.test(t) && Number(t) <= 1440
}

/**
 * The one combination the server refuses that the form can see for itself: catching up on missed runs starts every one of them in a burst, and "skip while the last one is
 * still going" would then drop all but the first. Worded exactly as the server words it, and filed under the same key, so the sentence is the same whichever says it first.
 */
export function settingsProblems(s: SettingsDraft, kind: AutomationTriggerKind | ''): Record<string, string> {
  if (kind === 'schedule' && s.misfire === 'catch_up' && s.overlap === 'skip') {
    return { 'settings.overlap': 'To catch up on missed runs, let runs overlap or wait behind the last one. "Skip" would drop all but the first.' }
  }

  return {}
}

/** "A run up to 1 hour late still starts." */
export function graceWords(graceMin: string): string {
  const n = Number(graceMin)
  if (graceMin.trim() === '' || !Number.isFinite(n) || n < 0) return ''
  if (n === 0) return 'A run that is even a minute late is skipped.'

  return `A run up to ${minutesInWords(n)} late still starts.`
}

/** "After 5 failed runs in a row it pauses itself and tells you.", or that it never does. */
export function pauseWords(pauseAfter: string): string {
  const n = Number(pauseAfter)
  if (pauseAfter.trim() === '' || !Number.isFinite(n) || n < 0) return ''
  if (n === 0) return 'It never pauses itself, however many runs fail.'

  return `After ${countOf(n, 'failed run')} in a row it pauses itself and tells its owner.`
}
