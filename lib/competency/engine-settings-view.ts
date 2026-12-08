import type { EnginePreview, EnginePreviewScenario, EngineSettings, EngineSwitchKey } from '../../services/competency/engine-settings'

/**
 * WHAT THE ENGINE-SWITCHES PANEL SAYS (FO1d, 7 Dec 2026). Pure, so every sentence is tested without mounting anything.
 *
 * Owner-facing words: sentence case, no exclamation marks, no jargon. The three switches are off until an organisation turns them on, so the first thing the panel says is what
 * that means, and every switch carries - when the back end can say it - how many requirement rows, people and competencies turning it on would change. The numbers come from the server
 * (GET /competency/engine-settings/preview, the same ones `php artisan capability:engine-preview` prints); nothing is counted here.
 */

/** The number the owner named: ratings older than this many days are stale. */
export const SUGGESTED_STALE_DAYS = 180

export const SWITCH_COPY: Record<EngineSwitchKey, { label: string; help: string }> = {
  no_target_is_not_met: {
    label: 'A requirement with no target level is never met',
    help: 'When a role needs a competency but nobody set a level, show "No target" instead of counting every person as meeting it.',
  },
  self_rating_is_unverified: {
    label: 'A rating people give themselves is unverified',
    help: 'When the only rating behind a competency is the person\'s own and it would pass, show "Unverified" until someone else rates it. A self-rating below the level still shows as a gap.',
  },
  stale_after_days: {
    label: 'A rating older than this many days is stale',
    help: 'When the newest rating behind a competency is older than this, show "Stale: re-check first" instead of acting on it. 0 means ratings never go stale.',
  },
}

/** The scenario of the preview that belongs to one switch (the preview names them by the switch's own key). */
export function scenarioFor(preview: EnginePreview | null | undefined, key: EngineSwitchKey): EnginePreviewScenario | null {
  return preview?.scenarios?.[key] ?? null
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** "Turning this on changes 393 requirement rows, 90 people and 13 competencies." / "... changes nothing today." / null when the numbers are not available (an older back end). */
export function previewSentence(scenario: EnginePreviewScenario | null | undefined): string | null {
  if (!scenario || !scenario.changed) return null
  const { rows, people, competencies } = scenario.changed
  if (rows === 0) return 'Turning this on changes nothing today.'
  return `Turning this on changes ${rows} requirement ${plural(rows, 'row', 'rows')}, ${people} ${plural(people, 'person', 'people')} and ${competencies} ${plural(competencies, 'competency', 'competencies')}.`
}

/** The line above the three switches: what "off" means, or how many are on. */
export function summaryLine(settings: EngineSettings): string {
  const on = [settings.no_target_is_not_met, settings.self_rating_is_unverified, settings.stale_after_days > 0].filter(Boolean).length
  if (on === 0) return 'All three are off, so every capability screen says what it has always said.'
  return `${on} of 3 ${on === 1 ? 'is' : 'are'} on for this organisation. Every capability screen follows them.`
}

/** What the confirm step says before a switch is turned on. */
export function confirmCopy(key: EngineSwitchKey, scenario: EnginePreviewScenario | null | undefined, days?: number): { title: string; body: string[] } {
  const title =
    key === 'stale_after_days'
      ? `Mark ratings older than ${days ?? SUGGESTED_STALE_DAYS} days as stale?`
      : `Turn on "${SWITCH_COPY[key].label}"?`

  const body = [
    SWITCH_COPY[key].help,
    previewSentence(scenario) ?? 'The numbers this would change could not be shown.',
    'It changes what every capability screen says for your organisation, and you can turn it off again at any time.',
  ]

  return { title, body }
}

/** A valid window for the number box, or null (empty, not a whole number, below 0 or above ten years). */
export function parseDays(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const n = Number(trimmed)
  return n >= 0 && n <= 3650 ? n : null
}
