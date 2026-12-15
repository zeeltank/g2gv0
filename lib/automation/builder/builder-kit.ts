/**
 * Support for the builder's screen tests: the REAL builder, drawer, pickers and typed client in a fake browser, with the server replaced by a fake that records every request it is
 * asked and answers from a table. It has no tests of its own and never touches a network.
 *
 * What is faked is the server (`fetch`), nothing above it: the builder is not stubbed, no component is replaced, and the calls the screen makes go through `lib/platform/automations`
 * exactly as they do in the browser, so a request the screen gets wrong (a missing field, the wrong verb, the wrong order) shows up here as the request it really is.
 *
 * The default answers are the kind the real server gives: the registry of `registryFixture`, a preview with a sentence, the next five times for a schedule and a count for every step,
 * a create that returns an id and no problems, an activate that says "active". A test overrides only what it is about.
 */
import assert from 'node:assert/strict'
import type {
  AutomationDetail, AutomationPreview, AutomationRegistry, AutomationSaved,
} from '@/lib/platform/automations'
import { kit } from '../../scaffolds/dom-test-kit'
import type { AutomationBuilderProps } from '../../../components/domain/automation/builder/AutomationBuilder'
import type { Timers } from './preview'
import { registryFixture } from './test-fixtures'

export type Kit = Awaited<ReturnType<typeof kit>>

export interface Call {
  method: string
  /** The path after `/api`, such as `/platform/automations/preview`. */
  path: string
  query: URLSearchParams
  body: any
}

/** A refusal: `__status` is the HTTP status, `errors` the sentences per field. */
export interface Failure {
  __status: number
  message: string
  errors?: Record<string, unknown>
}

export type Answer<T> = T | Failure | ((call: Call, n: number) => T | Failure | Promise<T | Failure>)

export interface World {
  registry?: Answer<AutomationRegistry>
  detail?: Answer<AutomationDetail>
  preview?: Answer<AutomationPreview>
  create?: Answer<AutomationSaved>
  update?: Answer<AutomationSaved>
  activate?: Answer<{ id: number; status: string }>
  /** What the Employee Directory's reference data says. */
  reference?: Answer<Record<string, unknown>>
  /** The Learning catalogue: the rows of a page, by search word. */
  courses?: Array<{ id: number; display_name: string | null }>
  coursesFail?: boolean
  props?: Partial<AutomationBuilderProps>
}

export const PEOPLE = [
  { id: 11, first_name: 'Asha', last_name: 'Rao', employee_no: 'E-101' },
  { id: 12, first_name: 'Meera', last_name: 'Shah', employee_no: 'E-102' },
  { id: 13, first_name: 'Dev', last_name: 'Patel', employee_no: null },
]

export const REFERENCE = {
  departments: [{ id: 3, name: 'Finance', parent_id: null }, { id: 1, name: 'Admissions', parent_id: null }],
  user_profiles: [{ id: 9, name: 'HR Manager' }, { id: 8, name: 'Employee' }],
  managers: PEOPLE,
  shifts: [], locations: [], job_roles: [], levels_of_responsibility: [], centers_required: false, next_employee_no: 'E-200', default_schedule: [],
}

export const COURSES = [
  { id: 34, display_name: 'Fire safety basics' },
  { id: 35, display_name: 'Data protection' },
  { id: 36, display_name: 'First aid' },
]

const isFailure = (value: unknown): value is Failure => typeof value === 'object' && value !== null && '__status' in value

/**
 * What the real server answers a preview with, worked out from what was asked: the sentences of DefinitionValidator for the things that are always missing from a form that was
 * only just started (how it starts, an event, a step, a required detail, a wait with no amount), and none for a form that is whole. A friendlier answer (nothing ever missing)
 * would hide what the screen does when something is; a test that needs another answer gives it.
 */
export function defaultPreview(body: { definition?: { trigger?: { kind?: string; event?: string }; steps?: Array<{ key: string; type: string; params?: Record<string, unknown> }> } }): AutomationPreview {
  const definition = body.definition ?? {}
  const steps = definition.steps ?? []
  const times = definition.trigger?.kind === 'schedule'
    ? [21, 28, 4, 11, 18].map((day, i) => {
      const month = i < 2 ? 'Dec 2026' : 'Jan 2027'

      return { utc: `2026-12-${String(day).padStart(2, '0')}T04:30:00Z`, local: `2026-12-${String(day).padStart(2, '0')}T10:00:00+05:30`, label: `Mon ${day} ${month}, 10:00 AM (Asia/Kolkata)` }
    })
    : []

  const problems: Record<string, string> = {}
  const kind = definition.trigger?.kind ?? ''
  if (!['manual', 'event', 'schedule'].includes(kind)) problems['trigger.kind'] = 'Choose how this workflow starts: by hand, when something happens, or on a schedule.'
  else if (kind === 'event' && !definition.trigger?.event) problems['trigger.event'] = 'Choose what has to happen for this workflow to start.'
  if (steps.length === 0) problems.steps = 'Add at least one step: what should happen?'
  steps.forEach((step, i) => {
    const params = step.params ?? {}
    if (step.type === 'wait') {
      const amount = Number(params.amount)
      if (params.amount === undefined || params.amount === '' || !Number.isFinite(amount) || Math.trunc(amount) < 1) problems[`steps.${i}.params.amount`] = 'Enter how long to wait, as a whole number of 1 or more.'

      return
    }
    for (const def of registryFixture().actions.find((a) => a.key === step.type)?.params ?? []) {
      const given = params[def.key]
      if (def.required && (given === undefined || given === null || (typeof given === 'string' && given.trim() === ''))) problems[`steps.${i}.params.${def.key}`] = `${def.label} is needed.`
    }
  })

  return {
    problems,
    sentence: 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.',
    next_runs: times,
    steps: steps.map((s) => ({ key: s.key, type: s.type, sentence: `step ${s.key}`, reaches: 3, note: null })),
    modules: [],
  }
}

/**
 * An answer the test holds back until it says so. A test about "while the answer is on its way" must not race a real timer: on a busy machine the timer can run out before the
 * test has looked. `release` hands the answer over.
 */
export function held<T>() {
  let release: (value: T) => void = () => undefined
  const promise = new Promise<T>((resolve) => { release = resolve })

  return { promise, release: (value: T) => release(value) }
}

/**
 * A pause that a test lets pass by hand. "Try it" asks the server a moment after the last change; with the real clock that moment races the test's own typing, and a loaded
 * machine can let it pass between two keystrokes. This clock never moves on its own: `pass` runs what is waiting, and `waiting` says what is.
 */
export function manualTimers() {
  let next = 1
  const waiting = new Map<number, { callback: () => void; ms: number }>()
  const timers: Timers = {
    set(callback, ms) {
      const handle = next++
      waiting.set(handle, { callback, ms })

      return handle
    },
    clear(handle) {
      waiting.delete(handle as number)
    },
  }

  return {
    timers,
    /** How many pauses are waiting to pass. */
    waiting: () => waiting.size,
    /** How long each waiting pause is, in milliseconds. */
    lengths: () => [...waiting.values()].map((w) => w.ms),
    /** Lets every waiting pause pass, and waits for the answers to arrive. */
    async pass(m: { k: { act: (fn: () => Promise<void>) => Promise<void> }; settle: () => Promise<void> }) {
      const due = [...waiting.entries()]
      waiting.clear()
      await m.k.act(async () => { for (const [, w] of due) w.callback() })
      await m.settle()
    },
  }
}

export async function mountBuilder(world: World = {}) {
  const k = await kit()
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 1, user_id: 2 }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })

  const calls: Call[] = []
  const counts: Record<string, number> = {}
  const original = globalThis.fetch

  const answerOf = async <T>(name: string, answer: Answer<T> | undefined, call: Call, fallback: () => T): Promise<T | Failure> => {
    counts[name] = (counts[name] ?? 0) + 1
    if (answer === undefined) return fallback()

    return typeof answer === 'function' ? (answer as (c: Call, n: number) => T | Failure | Promise<T | Failure>)(call, counts[name]) : answer
  }

  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: string }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Call = { method: init?.method ?? 'GET', path: url.pathname.replace(/^\/api/, ''), query: url.searchParams, body: init?.body ? JSON.parse(init.body) : undefined }
    calls.push(call)
    const route = `${call.method} ${call.path}`

    const platform = (data: unknown) => {
      if (isFailure(data)) {
        return new Response(JSON.stringify({ success: false, message: data.message, data: null, errors: data.errors ?? {} }), { status: data.__status, headers: { 'Content-Type': 'application/json' } })
      }

      return new Response(JSON.stringify({ success: true, message: 'ok', data }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    const legacy = (data: unknown) => {
      if (isFailure(data)) return new Response(JSON.stringify({ message: data.message }), { status: data.__status, headers: { 'Content-Type': 'application/json' } })

      return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }

    if (route === 'GET /platform/automations/registry') return platform(await answerOf('registry', world.registry, call, () => registryFixture()))
    if (route === 'POST /platform/automations/preview') return platform(await answerOf('preview', world.preview, call, () => defaultPreview(call.body)))
    if (route === 'POST /platform/automations') return platform(await answerOf('create', world.create, call, () => ({ id: 55, problems: {} })))
    if (/^GET \/platform\/automations\/\d+$/.test(route)) return platform(await answerOf('detail', world.detail, call, () => { throw new Error('this test did not give a workflow to load') }))
    if (/^PUT \/platform\/automations\/\d+$/.test(route)) {
      const id = Number(call.path.split('/').pop())

      return platform(await answerOf('update', world.update, call, () => ({ id, problems: {}, version: 2 })))
    }
    if (/^POST \/platform\/automations\/\d+\/activate$/.test(route)) {
      const id = Number(call.path.split('/').at(-2))

      return platform(await answerOf('activate', world.activate, call, () => ({ id, status: 'active' })))
    }
    if (route === 'GET /employees-management/reference-data') {
      const data = await answerOf('reference', world.reference, call, () => REFERENCE)

      return legacy(isFailure(data) ? data : { status: 1, message: 'Success', data })
    }
    if (route === 'GET /lms/courses') {
      counts.courses = (counts.courses ?? 0) + 1
      if (world.coursesFail) return legacy({ __status: 500, message: 'The catalogue is down.' })
      const word = (call.query.get('search') ?? '').toLowerCase()
      const rows = (world.courses ?? COURSES).filter((c) => (c.display_name ?? '').toLowerCase().includes(word))

      return legacy({ status: true, data: rows, meta: { page: 1, per_page: 30, total: rows.length, last_page: 1 } })
    }
    if (/^GET \/lms\/courses\/\d+$/.test(route)) {
      const id = Number(call.path.split('/').pop())
      // One course by its number is found among every course there is, not only the page the list happens to show.
      const found = [...(world.courses ?? []), ...COURSES].find((c) => c.id === id)

      return found ? legacy({ status: true, data: found }) : legacy({ __status: 404, message: 'Not found' })
    }

    return new Response(JSON.stringify({ message: `The test server has no answer for ${route}` }), { status: 500, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const { AutomationBuilder } = await import('../../../components/domain/automation/builder/AutomationBuilder')
  const saved: Array<{ id: number; activated: boolean }> = []
  const closed = { n: 0 }
  const props: AutomationBuilderProps = {
    open: true,
    onClose: () => { closed.n += 1 },
    automationId: null,
    onSaved: (result) => { saved.push(result) },
    previewDelayMs: 5,
    ...world.props,
  }
  await k.render(k.h(AutomationBuilder, props))
  await k.tick(40)

  // ─── looking ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const byId = (id: string) => k.w.document.getElementById(id) as HTMLElement | null
  const need = (id: string) => {
    const found = byId(id)
    assert.ok(found, `there is an element #${id}`)

    return found as HTMLElement
  }
  const text = () => k.bodyText()
  const dialog = () => k.one('[role="dialog"]')
  const alertDialog = () => k.one('[role="alertdialog"]')
  /** A button by its visible text, or by the name a screen reader gives it. */
  const button = (name: string) => k.all('button').find((b) => (b.textContent ?? '').trim() === name || b.getAttribute('aria-label') === name) as HTMLButtonElement | undefined
  const callsTo = (method: string, pathPattern: RegExp | string) => calls.filter((c) => c.method === method && (typeof pathPattern === 'string' ? c.path === pathPattern : pathPattern.test(c.path)))
  const previews = () => callsTo('POST', '/platform/automations/preview')
  const lastPreview = () => previews().at(-1)?.body
  const optionsOf = (select: HTMLElement) => Array.from(select.querySelectorAll('option')).map((o) => (o.textContent ?? '').trim())
  const valueOf = (id: string) => (need(id) as HTMLInputElement).value

  // ─── doing ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  const settle = async (ms = 40) => { await k.tick(ms) }

  /** Waits for something to be true, however long a busy machine takes (up to `limitMs`), and says what it was waiting for if it never is. A fixed wait is a guess; this is not. */
  const until = async (check: () => boolean, what: string, limitMs = 10000) => {
    const started = Date.now()
    while (!check()) {
      if (Date.now() - started > limitMs) assert.fail(`still waiting after ${limitMs} ms for: ${what}`)
      await settle(20)
    }
  }

  /** Types into a box, or chooses in a native list, the way the browser reports it. */
  const fill = async (el: HTMLElement, value: string) => {
    const proto = el.tagName === 'SELECT' ? 'HTMLSelectElement' : el.tagName === 'TEXTAREA' ? 'HTMLTextAreaElement' : 'HTMLInputElement'
    const setter = Object.getOwnPropertyDescriptor((k.w as unknown as Record<string, { prototype: object }>)[proto].prototype, 'value')!.set!
    await k.act(async () => {
      setter.call(el, value)
      el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    })
    await settle()
  }
  const fillId = async (id: string, value: string) => fill(need(id), value)

  const press = async (target: HTMLElement | string | undefined, ms = 40) => {
    const el = typeof target === 'string' ? button(target) : target
    assert.ok(el, `there is something to press${typeof target === 'string' ? `: "${target}"` : ''}`)
    await k.click(el as HTMLElement)
    await settle(ms)
  }

  /** Opens the picker whose button has this id, optionally types a search, and chooses the option whose text starts with `option`. */
  const pick = async (triggerId: string, option: string, search?: string) => {
    await press(need(triggerId))
    if (search !== undefined) {
      const box = k.one('input[role="combobox"]')
      assert.ok(box, 'the list has a search box')
      await fill(box as HTMLElement, search)
    }
    const choice = k.all('[role="option"]').find((o) => (o.textContent ?? '').trim().startsWith(option))
    assert.ok(choice, `there is an option "${option}" (options: ${k.all('[role="option"]').map((o) => (o.textContent ?? '').trim().slice(0, 30)).join(' | ')})`)
    await press(choice)
  }

  const search = async (value: string) => fill(k.one('input[role="combobox"]')!, value)

  const restore = () => { globalThis.fetch = original }

  return {
    k, calls, counts, saved, closed, byId, need, text, dialog, alertDialog, button, callsTo, previews, lastPreview, optionsOf, valueOf, settle, until, fill, fillId, press, pick, search, restore,
  }
}

export type Mounted = Awaited<ReturnType<typeof mountBuilder>>

// ─── steps most tests take ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A new workflow from scratch. */
export async function startScratch(m: Mounted) {
  await m.press('Start from scratch')

  return m
}

/** Chooses how it starts: `manual`, `event` or `schedule`. */
export async function chooseKind(m: Mounted, kind: 'manual' | 'event' | 'schedule') {
  await m.press(m.k.one(`input[name="trigger-kind"][value="${kind}"]`) as HTMLElement)
}

/** Chooses who the workflow is for. */
export async function chooseScope(m: Mounted, scope: string) {
  await m.fillId('wfb-scope', scope)
}

/** Adds a step by the name it has in the list. */
export async function addStep(m: Mounted, label: string) {
  await m.press('Add a step')
  const option = m.k.all('[role="option"]').find((o) => (o.textContent ?? '').trim().startsWith(label))
  assert.ok(option, `there is a step "${label}" to add (steps: ${m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim().slice(0, 24)).join(' | ')})`)
  await m.press(option)
}

/** The words of a native list, in order. */
export const wordsOf = (m: Mounted, id: string) => m.optionsOf(m.need(id))
