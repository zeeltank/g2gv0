/**
 * Shapes for the builder's tests.
 *
 * ── THE CATALOGUE IS THE SERVER'S, NOT AN INVENTED ONE ──────────────────────
 *
 * `registryFixture()` is the answer the REAL engine gave to `GET /api/platform/automations/registry` on 15 Dec 2026 (`real-registry.fixture.json`, captured by the lead): the
 * four module providers' events, the core steps and the lms step, the five scopes with the `to` words TargetResolver gives them, the six ready-made workflows, the limits and
 * the roles. Every event, fact, step and template a test names (`days_remaining`, `percent`, `expiry_date`, `due_date`, `email`, "A new person joins") is one the server sends.
 * An earlier version of this file invented its catalogue (`days_left`, `department`, `grade`, six templates the server does not have) and so hid what the real one lacks.
 *
 * ── WHAT IS NOT THE SERVER'S, AND SAYS SO ──────────────────────────────────
 *
 * The contract (lib/platform/automations.ts) allows shapes the real catalogue has no example of yet: a yes/no fact, a fact with a fixed set of values, a step that changes
 * shared records, an `id` whose `pick` this screen has no list for, a parameter with help text. A test of what the screen does for such a shape needs one, so the
 * `SYNTHETIC_*` pieces below are added ON TOP of the real catalogue, by name, and only by the tests that are about them (`withSynthetic()`). Nothing else in this file is made up.
 *
 * Not a test itself and never imported by the screen.
 */
import type {
  AutomationDetail, AutomationRegistry, AutomationScopeType, DefinitionDoc, RegistryAction, RegistryScope, RegistryTemplate, RegistryTrigger,
} from '@/lib/platform/automations'
import realCapture from './real-registry.fixture.json'

const REAL = (realCapture as unknown as { data: AutomationRegistry }).data

const action = (key: string): RegistryAction => {
  const found = REAL.actions.find((a) => a.key === key)
  if (!found) throw new Error(`the real registry has no step "${key}"`)

  return found
}

const trigger = (type: string): RegistryTrigger => {
  const found = REAL.triggers.find((t) => t.type === type)
  if (!found) throw new Error(`the real registry has no event "${type}"`)

  return found
}

// ─── the server's steps ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export const NOTIFY: RegistryAction = action('notify')
export const CREATE_TASK: RegistryAction = action('create_task')
export const WAIT: RegistryAction = action('wait')
export const ENROL: RegistryAction = action('lms.enrol')

// ─── the server's events ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** About a person; carries `email`. */
export const HIRED: RegistryTrigger = trigger('employee.hired')
/** Not about one person; carries `competency_name`, `required_proficiency`, `affected_count`. */
export const GAP_FLAGGED: RegistryTrigger = trigger('capability.course_gap_flagged')
/** About a person; carries `certification_name`, `expiry_date`, `days_remaining`. */
export const CERT_EXPIRING: RegistryTrigger = trigger('certification.expiring')
/** About a person; carries `course_name`, `due_date`, `days_remaining`. */
export const DUE_SOON: RegistryTrigger = trigger('learning.assignment_due_soon')
/** About a person; carries `competency_name`, `percent`. */
export const ASSESSED: RegistryTrigger = trigger('assessment.completed')

// ─── NOT the server's: shapes the contract allows and the catalogue has no example of ─────────────────────────────────────────────

/** SYNTHETIC. A step that changes shared records: the server has none yet. */
export const SYNTHETIC_CLOSE_LEADS: RegistryAction = {
  key: 'crm.close_stale_leads', label: 'Close stale leads', module: 'crm', affects: 'records', description: 'Closes every lead nobody has touched for 90 days.',
  params: [{ key: 'days', label: 'Untouched for (days)', type: 'number', required: true, options: [], min: 30, max: 365, default: null, help: '', pick: '' }],
}

/** SYNTHETIC. A step whose `id` parameter picks something this screen has no list for. */
export const SYNTHETIC_PICK_STRANGE: RegistryAction = {
  key: 'lms.strange', label: 'Do something with a thing', module: 'lms', affects: 'targets', description: '',
  params: [
    { key: 'to', label: 'Who', type: 'target', required: true, options: [], min: null, max: null, default: null, help: '', pick: '' },
    { key: 'thing_id', label: 'Thing', type: 'id', required: true, options: [], min: null, max: null, default: null, help: '', pick: 'lms.thing' },
  ],
}

/** SYNTHETIC. A step with a yes/no detail and a number that has help text as well as a range: the real steps have neither. */
export const SYNTHETIC_FLAG: RegistryAction = {
  key: 'flagged', label: 'Flag it', module: 'platform', affects: 'targets', description: 'Marks it.',
  params: [
    { key: 'to', label: 'Who to tell', type: 'target', required: true, options: [], min: null, max: null, default: null, help: '', pick: '' },
    { key: 'urgent', label: 'Urgent', type: 'bool', required: false, options: [], min: null, max: null, default: null, help: '', pick: '' },
    { key: 'days', label: 'Within (days)', type: 'number', required: false, options: [], min: 1, max: 30, default: null, help: 'How long it may wait before someone looks.', pick: '' },
  ],
}

/** SYNTHETIC. An event that carries a yes/no fact and a fact with a fixed set of values: every real fact is text or a number. About a person. */
export const SYNTHETIC_CHECKED: RegistryTrigger = {
  type: 'synthetic.checked', label: 'A check is finished', module: 'hrms', description: 'A check on a person is finished.', has_subject: true,
  fields: [
    { key: 'passed', label: 'Passed', type: 'bool', options: [] },
    { key: 'result', label: 'Result', type: 'enum', options: ['clear', 'review'] },
    { key: 'score', label: 'Score', type: 'number', options: [] },
  ],
}

/** The real catalogue with the synthetic pieces added. Only for a test that is about one of them. */
export function withSynthetic(over: Partial<AutomationRegistry> = {}): AutomationRegistry {
  return registryFixture({
    triggers: [...REAL.triggers, SYNTHETIC_CHECKED],
    actions: [...REAL.actions, SYNTHETIC_CLOSE_LEADS, SYNTHETIC_PICK_STRANGE, SYNTHETIC_FLAG],
    ...over,
  })
}

// ─── the catalogue ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const ZONES: string[] = REAL.zones

const SCOPES: RegistryScope[] = REAL.scopes

/** The six ready-made workflows the server sends. Do not change them: they are shared with `registryFixture()`. */
export function templatesFixture(): RegistryTemplate[] {
  return REAL.templates
}

/** The server's registry, whole. A test overrides only what it is about. The objects are shared between calls, so a test must not change them. */
export function registryFixture(over: Partial<AutomationRegistry> = {}): AutomationRegistry {
  return { ...REAL, scopes: SCOPES, ...over }
}

// ─── a stored workflow ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The rule as the server stores it: every field there, as `ScheduleRule::toArray()` writes it. */
export const DEFAULT_RULE = { freq: 'weekly', interval: 1, byweekday: ['MO'], bymonthday: [], bysetpos: null, month: null, time: '10:00', tz: 'Asia/Kolkata', start: '2026-12-14', until: null, count: null }

export const SETTINGS = { retries: 3, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60, pause_after_failures: 5 } as const

/**
 * A stored workflow as `GET /automations/{id}` sends it: every field of the row (with `scope_ref`, which the server sends since 15 Dec: the department or role id, the
 * manager's or the person's user id, 0 for the whole organisation) and of the detail. The definition carries the `meta` the server writes when a version is published.
 */
export function detailFixture(over: Partial<AutomationDetail> = {}): AutomationDetail {
  const definition = {
    trigger: { kind: 'schedule', rule: DEFAULT_RULE },
    conditions: [],
    steps: [{ key: 's1', type: 'notify', when: [], params: { to: 'owner', title: 'Weekly review', body: 'Time for the review.' } }],
    settings: SETTINGS,
    meta: { modules: ['platform'], summary: 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.' },
  } as unknown as DefinitionDoc

  return {
    id: 7, name: 'Weekly review', description: null, module: 'platform', modules: [], scope_type: 'personal' as AutomationScopeType, scope_ref: 2, scope_label: 'Just the owner',
    owner: { id: 2, name: 'Asha Rao' }, status: 'active', trigger_kind: 'schedule', sentence: 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.',
    last_run: null, next_run_at: '2026-12-21T04:30:00Z', runs_7d: { done: 0, failed: 0, other: 0 }, needs_attention: false, paused_reason: null,
    can: { edit: true, run: true, pause: true, archive: true }, zone: 'Asia/Kolkata',
    definition, is_draft: false, timezone: 'Asia/Kolkata', schedule: null,
    next_runs: [{ utc: '2026-12-21T04:30:00Z', label: 'Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)' }], versions: [], problems: {},
    ...over,
  }
}
