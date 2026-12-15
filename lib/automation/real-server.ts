/**
 * Test support for the Workflows list, Run history and the run drawer: the answers of the REAL server, as the server writes them, on top of the fake browser of screen-kit.
 *
 * It exists because the older fake of screen-kit.ts answers in a friendlier shape than the server does, and a screen tested against a friendly shape passes while it is wrong:
 *   - the real list and the real runs page carry `now` (the server's own clock) and the runs page carries `zone`; the old fake sent neither, so no test could tell a screen that
 *     measured against the visitor's computer from one that measured against the server;
 *   - the real runs page filters by the workflow's `module`; the old fake ignored it, which is how a screen could keep its own client-side filter and look right;
 *   - the real list is ordered by status and then newest first (on, paused, draft), so pausing a workflow MOVES it; the old fake kept the order it was given;
 *   - a real Run now with a key the server has already seen is the same run and `created: false`; the old fake always answered `created: true`;
 *   - a real refusal is a plain sentence under 403, 404 or 409 depending on what the workflow is now, not whatever a test wrote;
 *   - the real `can` of a row follows the row's state (a paused workflow cannot be run), and `can_cancel` / `can_retry` follow the run's.
 *
 * `realServer(world)` fills `world.answers` (a test's own answers still win), keeps the world it was given as the one source of truth (an action changes the rows in it, so the
 * next read says what the server would say), and refuses at once, with a sentence, a fixture the server could not send. It has no tests of its own and is imported only by tests.
 *
 * The sentences it refuses with are the server's, read in app/Domain/Automation/Service/AutomationService.php.
 */
import type { AutomationRow, AutomationRun } from '../platform/automations'
import { at, automationRun, clockHealth } from './fixtures'
import { failure, type Call, type World } from './screen-kit'

export interface RealServerOptions {
  /** The server's clock in milliseconds. Left out, it is the clock of the machine (which a test may have fixed). */
  clock?: () => number
  /** The organisation's own zone, written on every page of runs. `null` leaves it out, as a server that did not know it would. */
  zone?: string | null
}

const OPEN = ['queued', 'running', 'waiting']

/** The refusal of a fixture the real server could not send. Thrown when the server is made, so a test fails where the mistake is. */
function impossible(what: string): never {
  throw new Error(`The fixture is not a shape the real server sends: ${what}`)
}

export function assertRealRow(row: AutomationRow): void {
  const name = `workflow ${row.id} "${row.name}"`
  if (row.can.run && !(row.status === 'active' && row.trigger_kind !== 'event')) impossible(`${name} can be run by hand, but it is ${row.status} and starts by ${row.trigger_kind} (only an active manual or scheduled workflow can)`)
  if (row.can.pause && row.status !== 'active' && row.status !== 'paused') impossible(`${name} can be paused or started again, but it is ${row.status}`)
  if (row.status === 'paused' && !row.needs_attention) impossible(`${name} is paused, so the server says it needs attention`)
  if (row.next_run_at !== null && !(row.status === 'active' && row.trigger_kind === 'schedule')) impossible(`${name} has a next run, but it is ${row.status} and starts by ${row.trigger_kind} (only an active scheduled workflow has one)`)
  if (typeof row.scope_ref !== 'number') impossible(`${name} has no scope_ref`)
}

export function assertRealRun(run: AutomationRun): void {
  const name = `run ${run.id}`
  if (run.can_cancel && !OPEN.includes(run.status)) impossible(`${name} can be cancelled, but it is ${run.status} (only queued, running or waiting)`)
  if (run.can_retry && run.status !== 'failed') impossible(`${name} can be tried again, but it is ${run.status} (only failed)`)
  if (OPEN.includes(run.status) && run.finished_at !== null) impossible(`${name} is ${run.status} and has a finish time`)
}

const GROUP: Record<string, number> = { active: 0, paused: 1, draft: 2 }

function paged<T>(rows: T[], query: URLSearchParams) {
  const limit = Math.max(1, Math.min(100, Number(query.get('limit') ?? 25)))
  const number = Math.max(1, Number(query.get('page') ?? 1))

  return { rows: rows.slice((number - 1) * limit, number * limit), total: rows.length, page: number, per_page: limit, has_more: number * limit < rows.length }
}

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')

const made = new WeakSet<World>()

/** Makes the answers of the real server for `world`, in place, and returns it. Asking twice for the same world changes nothing the second time. */
export function realServer(world: World, options: RealServerOptions = {}): World {
  if (made.has(world)) return world
  made.add(world)
  const clock = options.clock ?? (() => Date.now())
  const zone = options.zone === undefined ? 'Asia/Kolkata' : options.zone
  const now = () => iso(clock())
  const seenKeys = new Map<string, number>()
  let nextRunId = 900

  for (const row of world.automations ?? []) assertRealRow(row)
  for (const run of world.runs ?? []) assertRealRun(run)

  const rows = () => (world.automations ??= [])
  const find = (id: number) => rows().find((row) => row.id === id)
  const change = (id: number, patch: Partial<AutomationRow>) => {
    const index = rows().findIndex((row) => row.id === id)
    rows()[index] = { ...rows()[index], ...patch }
  }
  const missing = () => failure(404, 'There is no such workflow.')
  const idOf = (call: Call, pattern: RegExp) => Number(pattern.exec(call.path)?.[1])

  const list = (call: Call) => {
    const q = call.query.get('q')?.toLowerCase()
    const mine = call.query.get('mine')
    const picked = rows().filter((row) => {
      if (call.query.get('module') && row.module !== call.query.get('module')) return false
      if (call.query.get('status') && row.status !== call.query.get('status')) return false
      if (call.query.get('scope') && row.scope_type !== call.query.get('scope')) return false
      if (call.query.get('trigger') && row.trigger_kind !== call.query.get('trigger')) return false
      if (mine && mine !== '0' && row.owner.id !== (world.me ?? 5)) return false

      return !q || row.name.toLowerCase().includes(q)
    })
    picked.sort((a, b) => (GROUP[a.status] ?? 3) - (GROUP[b.status] ?? 3) || b.id - a.id)

    return { ...paged(picked, call.query), now: now() }
  }

  const runs = (call: Call) => {
    for (const run of world.runs ?? []) assertRealRun(run)
    const picked = (world.runs ?? []).filter((run) => {
      if (call.query.get('automation_id') && String(run.automation?.id) !== call.query.get('automation_id')) return false
      // The workflow's own module, as the server filters on `a.module`.
      if (call.query.get('module') && run.automation?.module !== call.query.get('module')) return false
      if (call.query.get('status') && run.status !== call.query.get('status')) return false
      const from = call.query.get('from')
      if (from && run.created_at && Date.parse(run.created_at.utc) < Date.parse(from)) return false
      const to = call.query.get('to')
      if (to && run.created_at && Date.parse(run.created_at.utc) > Date.parse(to)) return false

      return true
    }).sort((a, b) => b.id - a.id)

    return { ...paged(picked, call.query), ...(zone === null ? {} : { zone }), now: now() }
  }

  const runNow = (call: Call) => {
    const id = idOf(call, /\/automations\/(\d+)\/run$/)
    const row = find(id)
    if (!row) return missing()
    if (!row.can.run && row.status === 'active' && row.trigger_kind !== 'event') return failure(403, 'You may look at this workflow but not run it.')
    if (row.status !== 'active') return failure(409, 'Switch the workflow on before running it.')
    if (row.trigger_kind === 'event') return failure(409, 'A workflow that starts when something happens cannot be run by hand. Use "Try it" to see what it would do.')

    const key = String(call.body?.idempotency_key ?? '')
    const known = key === '' ? undefined : seenKeys.get(`${id}:${key}`)
    if (known !== undefined) return { run_id: known, created: false, status: 'queued' }

    nextRunId += 1
    if (key !== '') seenKeys.set(`${id}:${key}`, nextRunId)
    const created = at(now(), zone ?? 'Asia/Kolkata')
    world.runs = [...(world.runs ?? []), automationRun({
      id: nextRunId, automation: { id, name: row.name, module: row.module }, status: 'queued', status_label: 'Waiting to start', trigger_kind: 'manual',
      why: 'Asha Rao pressed Run.', created_at: created, scheduled_for: null, started_at: null, finished_at: null, duration_seconds: null, summary: null, reason: null,
      records_affected: 0, next: 'It will start within a minute.', can_cancel: true, can_retry: false,
    })]
    change(id, { last_run: { id: nextRunId, status: 'queued', status_label: 'Waiting to start', at: created.utc } })

    return { run_id: nextRunId, created: true, status: 'queued' }
  }

  const pause = (call: Call) => {
    const id = idOf(call, /\/automations\/(\d+)\/pause$/)
    const row = find(id)
    if (!row) return missing()
    if (row.status !== 'active') return failure(409, 'Only a workflow that is on can be paused.')
    change(id, { status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, can: { ...row.can, run: false } })

    return { id, status: 'paused' }
  }

  const resume = (call: Call) => {
    const id = idOf(call, /\/automations\/(\d+)\/resume$/)
    const row = find(id)
    if (!row) return missing()
    if (row.status !== 'paused') return failure(409, 'Only a paused workflow can be started again.')
    const next = row.trigger_kind === 'schedule' ? iso(clock() + 24 * 3_600_000) : null
    change(id, { status: 'active', needs_attention: row.last_run?.status === 'failed', paused_reason: null, next_run_at: next, can: { ...row.can, run: row.trigger_kind !== 'event' } })

    return { id, status: 'active' }
  }

  const archive = (call: Call) => {
    const id = idOf(call, /\/automations\/(\d+)$/)
    if (!find(id)) return missing()
    world.automations = rows().filter((row) => row.id !== id)

    return { id }
  }

  const runAction = (call: Call) => {
    const id = idOf(call, /\/runs\/(\d+)\//)
    const index = (world.runs ?? []).findIndex((run) => run.id === id)
    if (index < 0) return failure(404, 'There is no such run.')
    const run = world.runs![index]
    if (call.path.endsWith('/cancel')) {
      if (!OPEN.includes(run.status)) return failure(409, 'This run has already finished.')
      world.runs![index] = { ...run, status: 'cancelled', status_label: 'Cancelled', reason: 'Cancelled by hand.', next: null, can_cancel: false, can_retry: false }

      return { run_id: id, status: 'cancelled' }
    }
    if (run.status !== 'failed') return failure(409, 'Only a run that failed can be tried again.')
    world.runs![index] = { ...run, status: 'queued', status_label: 'Waiting to start', reason: null, finished_at: null, next: 'It will start within a minute.', can_cancel: true, can_retry: false }

    return { run_id: id, status: 'queued' }
  }

  const health = () => (world.health && '__status' in world.health ? world.health : { ...(world.health ?? clockHealth()), now: now() })

  // The fake's router looks an answer up by the exact text "METHOD /path", and a workflow or a run made by hand has an id nobody knew when the world was written, so the
  // answers are a table of patterns behind a Proxy. What a test wrote itself in `answers` is found first and wins.
  const custom = { ...(world.answers ?? {}) }
  const table: Array<[RegExp, (call: Call) => unknown]> = [
    [/^GET \/automations$/, list],
    [/^GET \/automations\/runs$/, runs],
    [/^GET \/automations\/health$/, health],
    [/^POST \/automations\/\d+\/run$/, runNow],
    [/^POST \/automations\/\d+\/pause$/, pause],
    [/^POST \/automations\/\d+\/resume$/, resume],
    [/^DELETE \/automations\/\d+$/, archive],
    [/^POST \/automations\/runs\/\d+\/(cancel|retry)$/, runAction],
  ]
  world.answers = new Proxy(custom, {
    get: (target, key) => {
      if (typeof key !== 'string') return undefined
      if (key in target) return target[key]

      return table.find(([pattern]) => pattern.test(key))?.[1]
    },
  })

  return world
}
