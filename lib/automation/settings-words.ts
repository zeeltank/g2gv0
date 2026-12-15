/**
 * The settings of a workflow said as sentences: what it does when the last run is still going, when a time was missed, when a step fails, and when it keeps failing.
 *
 * A person looking at a workflow wants to know what will HAPPEN, not what a field is called, so there is no "overlap: skip" here, only "the next one is skipped". The words
 * follow what the engine really does (CONTRACT.md section 5 and 7): a slot at most five minutes late is on time; a late one is handled by this setting.
 *
 * Pure. Tested in lib/automation/settings-words.test.ts.
 */

import type { AutomationScheduleState, AutomationTriggerKind, MisfirePolicy, OverlapPolicy, SettingsDoc } from '@/lib/platform/automations'
import { countOf } from './words'

export interface SettingLine {
  label: string
  text: string
}

/** 30 -> "30 minutes", 60 -> "1 hour", 90 -> "1 hour 30 minutes", 1440 -> "24 hours". */
export function minutesWords(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return countOf(total, 'minute')
  const hours = Math.floor(total / 60)
  const rest = total % 60

  return rest === 0 ? countOf(hours, 'hour') : `${countOf(hours, 'hour')} ${countOf(rest, 'minute')}`
}

const OVERLAP: Record<OverlapPolicy, string> = {
  skip: 'If the last run is still going when the next one is due, the next one is skipped.',
  queue_one: 'If the last run is still going when the next one is due, the next one waits its turn. Only one waits.',
  allow: 'The next run starts even if the last one is still going.',
}

function misfireWords(policy: MisfirePolicy, graceMinutes: number): string {
  if (policy === 'skip') return 'If the clock was off when it was due, it is noted as missed and not run late.'
  if (policy === 'catch_up') return 'If the clock was off when it was due, the runs it missed are made up one by one, up to 24 of them.'

  return graceMinutes <= 0
    ? 'If the clock was off when it was due, it is noted as missed and not run late.'
    : `If the clock was off when it was due, it runs once when the clock is back, as long as that is within ${minutesWords(graceMinutes)}. After that it is noted as missed.`
}

/**
 * The settings as labelled sentences. A schedule's own state wins over the definition for the overlap and missed-run rules, because the clock reads the schedule. Those two
 * only matter to a workflow that starts on a schedule, so they are left out for the others instead of describing a rule that never applies.
 */
export function settingsLines(settings: SettingsDoc | undefined, schedule: AutomationScheduleState | null, trigger: AutomationTriggerKind): SettingLine[] {
  const lines: SettingLine[] = []

  if (trigger === 'schedule') {
    const overlap = (schedule?.overlap ?? settings?.overlap) as OverlapPolicy | undefined
    const misfire = (schedule?.misfire ?? settings?.misfire) as MisfirePolicy | undefined
    const grace = schedule?.misfire_grace_min ?? settings?.misfire_grace_min ?? 0
    if (overlap && OVERLAP[overlap]) lines.push({ label: 'If the last run is still going', text: OVERLAP[overlap] })
    if (misfire) lines.push({ label: 'If a time was missed', text: misfireWords(misfire, grace) })
  }

  if (settings) {
    lines.push({
      label: 'If a step fails',
      text: settings.retries <= 0
        ? 'A step that fails is not tried again.'
        : `A step that fails for a reason that may pass is tried again, up to ${countOf(settings.retries, 'more time')}.`,
    })
    lines.push({
      label: 'If it keeps failing',
      text: settings.pause_after_failures <= 0
        ? 'It never pauses itself.'
        : `It pauses itself after ${countOf(settings.pause_after_failures, 'failed run')} in a row.`,
    })
  }

  return lines
}
