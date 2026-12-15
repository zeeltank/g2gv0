/**
 * Test support for the Workflows screens: what the server sends, as plain objects with sensible defaults. It has no tests of its own and is imported only by tests.
 *
 * The times are built here with `Intl` directly and NOT with lib/automation/time.ts, so a fixture can never agree with the code under test by sharing its mistakes.
 */
import type {
  AutomationDetail, AutomationRow, AutomationRun, AutomationRunDetail, AutomationRunStep, AutomationTime, ClockHealth,
} from '../platform/automations'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A run time as the server writes it: `{ utc, local, label }`, with `local` in the zone and `label` in the server's own style ("Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata)"). */
export function at(utc: string, zone = 'Asia/Kolkata'): AutomationTime {
  const date = new Date(utc)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  ) as Record<string, string>
  const offsetText = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(date).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  const offset = offsetText === 'GMT' ? '+00:00' : offsetText.replace('GMT', '')
  const two = (value: string) => value.padStart(2, '0')
  const hour = Number(parts.hour) % 24

  return {
    utc: utc.replace(/\.\d+Z$/, 'Z'),
    local: `${parts.year}-${two(parts.month)}-${two(parts.day)}T${two(String(hour))}:${two(parts.minute)}:${two(parts.second)}${offset}`,
    label: `${parts.weekday} ${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]} ${parts.year}, ${hour % 12 || 12}:${two(parts.minute)} ${hour < 12 ? 'AM' : 'PM'} (${zone})`,
  }
}

export function automationRow(over: Partial<AutomationRow> = {}): AutomationRow {
  return {
    id: 1,
    name: 'Weekly team review',
    description: null,
    module: 'hrms',
    modules: ['hrms'],
    scope_type: 'department',
    scope_ref: 3,
    scope_label: 'Department: Finance',
    owner: { id: 5, name: 'Asha Rao' },
    status: 'active',
    trigger_kind: 'schedule',
    sentence: 'Every week on Monday at 9:00 AM (Asia/Kolkata), give each person in the department a task.',
    last_run: { id: 40, status: 'succeeded', status_label: 'Done', at: '2026-12-18T08:30:00Z' },
    next_run_at: '2026-12-21T03:30:00Z',
    runs_7d: { done: 5, failed: 1, other: 0 },
    needs_attention: false,
    paused_reason: null,
    can: { edit: true, run: true, pause: true, archive: true },
    zone: 'Asia/Kolkata',
    ...over,
  }
}

export function automationDetail(over: Partial<AutomationDetail> = {}): AutomationDetail {
  return {
    ...automationRow(),
    definition: {
      trigger: { kind: 'schedule' },
      conditions: [],
      steps: [{ key: 's1', type: 'create_task', when: [], params: { to: 'department_head', title: 'Team review' } }],
      settings: { retries: 2, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60, pause_after_failures: 5 },
    },
    is_draft: false,
    timezone: 'Asia/Kolkata',
    schedule: { next_fire_at: '2026-12-21T03:30:00Z', last_fire_at: '2026-12-14T03:30:00Z', fired_count: 12, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60, finished: false },
    next_runs: [
      { utc: '2026-12-21T03:30:00Z', label: 'Mon 21 Dec 2026, 9:00 AM (Asia/Kolkata)' },
      { utc: '2026-12-28T03:30:00Z', label: 'Mon 28 Dec 2026, 9:00 AM (Asia/Kolkata)' },
      { utc: '2027-01-04T03:30:00Z', label: 'Mon 4 Jan 2027, 9:00 AM (Asia/Kolkata)' },
      { utc: '2027-01-11T03:30:00Z', label: 'Mon 11 Jan 2027, 9:00 AM (Asia/Kolkata)' },
      { utc: '2027-01-18T03:30:00Z', label: 'Mon 18 Jan 2027, 9:00 AM (Asia/Kolkata)' },
    ],
    versions: [
      { version: 2, summary: 'Every week on Monday at 9:00 AM, give each person in the department a task.', by: 'Asha Rao', at: '2026-12-10T05:00:00Z' },
      { version: 1, summary: 'Every week on Monday at 10:00 AM, give each person in the department a task.', by: 'Meera Shah', at: '2026-12-01T05:00:00Z' },
    ],
    problems: {},
    ...over,
  }
}

export function automationRun(over: Partial<AutomationRun> = {}): AutomationRun {
  return {
    id: 100,
    automation: { id: 1, name: 'Weekly team review', module: 'hrms' },
    status: 'succeeded',
    status_label: 'Done',
    trigger_kind: 'schedule',
    why: 'It was due at Mon 14 Dec 2026, 9:00 AM (Asia/Kolkata).',
    subject: null,
    created_at: at('2026-12-14T03:30:00Z'),
    scheduled_for: at('2026-12-14T03:30:00Z'),
    started_at: at('2026-12-14T03:30:02Z'),
    finished_at: at('2026-12-14T03:30:05Z'),
    duration_seconds: 3,
    summary: 'Gave 4 people a task',
    reason: null,
    records_affected: 4,
    next: null,
    can_cancel: false,
    can_retry: false,
    ...over,
  }
}

export function runStep(over: Partial<AutomationRunStep> = {}): AutomationRunStep {
  return {
    key: 's1',
    sentence: 'Give each person in the department a task',
    status: 'succeeded',
    status_label: 'Done',
    result: 'Created 4 tasks.',
    error: null,
    records_affected: 4,
    next_attempt_at: null,
    started_at: at('2026-12-14T03:30:02Z'),
    finished_at: at('2026-12-14T03:30:05Z'),
    ...over,
  }
}

export function runDetail(over: Partial<AutomationRunDetail> = {}): AutomationRunDetail {
  return { ...automationRun(), steps: [runStep()], ...over }
}

/**
 * The clock's health as `AutomationQuery::health()` sends it. `now` is the server's own clock when it answered, as `Y-m-d\TH:i:s\Z`; by default it is this machine's, so a
 * test that does not care about the difference gets none, and a test that does passes `now` itself. `host` is a host name as an administrator reads it; a person who is not
 * one is sent `Server 1` and, for a failed pass, `It reported a problem.` instead of the exception text (build that case in the test). `zone` is the organisation's own zone,
 * which the server sends with the clock so that the Details can name a day on the organisation's calendar.
 */
export function clockHealth(over: Partial<ClockHealth> = {}): ClockHealth {
  return {
    status: 'running',
    message: 'The clock is running.',
    last_tick_at: '2026-12-18T10:29:48Z',
    seconds_since: 12,
    hosts: [{ host: 'g2g-app-01', last_tick_at: '2026-12-18T10:29:48Z', last_ok_at: '2026-12-18T10:29:48Z', ticks: 1204, last_duration_ms: 412, last_error: null }],
    due_now: 0,
    stuck_runs: 0,
    now: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    zone: 'Asia/Kolkata',
    ...over,
  }
}
