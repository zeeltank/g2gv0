/**
 * The Assign Task form in a fake browser, for the tests of what it SENDS (Chain C2: Repeat and templates).
 *
 * The real `CreateTaskModal`, the real task service client and the real product controls; only the network is replaced. Unlike lib/leads/screen-kit.ts (whose fetch reads every body as
 * JSON), this records the create call too, which is a form post: its fields are read back by name. The directory of departments and people is small and fixed:
 *
 *   Operations (department 5): job role Store keeper (11); people Ann Assignee (2), Bob Colleague (3)
 *   Finance    (department 6): job role Accountant (21);   people Dan Giver (9)
 *
 * Import after `../scaffolds/dom-test-kit`, and from inside the test: it needs the fake DOM.
 */

import { textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

export interface Recorded extends Call {
  /** The fields of a form post, by name. Files are left out. */
  form?: Record<string, string>
}

export type Answer = (call: Recorded) => unknown | Promise<unknown>

export const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

/** `YYYY-MM-DD` on the browser's calendar, `days` after today: what the form's own date helpers print. */
export function dayFromToday(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export const PRIORITIES = [
  { id: null, name: 'Urgent', sort_order: 5, sla_hours: null, color: null, is_system: true, active: true, label: 'P1' },
  { id: null, name: 'High', sort_order: 10, sla_hours: null, color: null, is_system: true, active: true, label: 'High' },
  { id: null, name: 'Medium', sort_order: 20, sla_hours: null, color: null, is_system: true, active: true, label: 'Medium' },
  { id: null, name: 'Low', sort_order: 30, sla_hours: null, color: null, is_system: true, active: true, label: 'Low' },
]

/** What the form reads when it opens. A test's own answer is asked first; what it leaves out is answered here. */
function base(call: Recorded): unknown {
  if (call.path.endsWith('/api/jobroles-by-department')) {
    return {
      data: {
        Operations: [{ id: 11, jobrole: 'Store keeper', department_id: 5 }],
        Finance: [{ id: 21, jobrole: 'Accountant', department_id: 6 }],
      },
    }
  }
  if (call.path.endsWith('/table_data')) {
    return [
      { id: 2, first_name: 'Ann', last_name: 'Assignee', department_id: 5, jobtitle_id: 11 },
      { id: 3, first_name: 'Bob', last_name: 'Colleague', department_id: 5, jobtitle_id: 11 },
      { id: 9, first_name: 'Dan', last_name: 'Giver', department_id: 6, jobtitle_id: 21 },
    ]
  }
  if (call.path.endsWith('/getSupervisor')) return { status_code: 1, message: 'ok', data: { id: 9, name: 'Dan Giver' } }
  if (call.path.endsWith('/search_data')) return { searchData: [] }
  if (call.path.endsWith('/task-management/priorities')) return { status: 1, message: 'ok', data: { priorities: PRIORITIES } }
  if (call.path.endsWith('/task-management/templates') && call.method === 'GET') return { status: 1, message: 'ok', data: { templates: [], can_delete: false } }
  if (call.path.endsWith('/task-management/calendar/reminders/due')) return { status: 1, message: 'ok', data: { reminders: [] } }
  if (call.path.endsWith('/task-management/projects')) return { status: 1, message: 'ok', data: { projects: [], pagination: {} } }
  if (call.path.endsWith('/task-management/sla-default')) return { status: 1, message: 'ok', data: { enabled: false } }

  return undefined
}

export async function openCreateTask(answer: Answer = () => undefined, props: Record<string, unknown> = {}) {
  const screen = await screenKit({ pathname: '/module/task-management' })
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const calls: Recorded[] = []

  const kitFetch = globalThis.fetch
  globalThis.fetch = (async (input: unknown, init?: { method?: string; body?: unknown }) => {
    const url = new URL(String(input), 'http://test.local')
    const call: Recorded = { method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, body: undefined }
    const body = init?.body
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      call.form = {}
      for (const [key, value] of body.entries()) if (typeof value === 'string') call.form[key] = value
    } else if (typeof body === 'string' && body) {
      call.body = JSON.parse(body)
    }
    calls.push(call)
    let reply: unknown
    try {
      reply = (await answer(call)) ?? base(call) ?? { status: 1, message: 'ok', data: [] }
    } catch (cause) {
      reply = { __status: 500, status: 0, message: cause instanceof Error ? cause.message : 'failed' }
    }
    const status = (reply as { __status?: number }).__status ?? 200
    return new Response(JSON.stringify(reply), { status, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const loaded = await import('../../components/domain/task/create-task-modal')
  const closed: string[] = []
  const created: Array<{ message: string; outcome?: unknown }> = []
  await screen.mount(screen.k.h(loaded.CreateTaskModal as never, {
    isOpen: true,
    onClose: () => { closed.push('closed') },
    onCreated: (message: string, outcome?: unknown) => { created.push({ message, outcome }) },
    ...props,
  } as never), 160)

  const { k } = screen
  const body = () => k.w.document.body

  /** The field of the form with this label: its `<label>` element. */
  const field = (label: string): HTMLElement => {
    const found = k.all('label').find((element) => textOf(element.querySelector('span')) === label)
    if (!found) throw new Error(`no field labelled "${label}"; the form has: ${k.all('label > span').map((span) => textOf(span)).join(' | ')}`)
    return found
  }

  const harness = {
    ...screen,
    calls,
    closed,
    created,
    field,
    /** Calls to one endpoint, by the end of its path (and method, when given). */
    sent: (suffix: string, method?: string) => calls.filter((call) => call.path.endsWith(suffix) && (!method || call.method === method)),
    text: () => textOf(body()),
    restore: () => { globalThis.fetch = kitFetch; screen.restore() },

    /** The select box of a field by its label, or one that has no field around it by its own name (`aria-label`). */
    trigger(label: string): HTMLElement {
      const labelled = k.all('label').find((element) => textOf(element.querySelector('span')) === label)
      const found = (labelled?.querySelector('[role="combobox"]') ?? k.one(`[role="combobox"][aria-label="${label}"]`)) as HTMLElement | null
      if (!found) throw new Error(`no select box "${label}"`)
      return found
    },

    /** Chooses an option of one of the form's select boxes, by its field's label and the option's words. */
    async choose(label: string, option: string): Promise<void> {
      const trigger = harness.trigger(label)
      await k.click(trigger)
      await k.tick(20)
      // A searchable select prints a second line (a code, a manager) after the name: the option is the one that starts with the words asked for.
      const row = k.all('[role="option"]').find((candidate) => textOf(candidate) === option || textOf(candidate).startsWith(`${option} `))
      if (!row) throw new Error(`"${label}" has no option "${option}"; it has: ${k.all('[role="option"]').map((candidate) => textOf(candidate)).join(' | ')}`)
      // The product's select commits on pointer down; a searchable select commits on click. Both are sent, so either control takes it.
      await k.act(async () => { row.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
      await k.click(row)
      await k.tick(40)
    },

    /** The words a select box shows now. */
    shown(label: string): string {
      return textOf(harness.trigger(label))
    },

    /** What a text box of a field holds now. */
    valueOf(label: string, selector = 'input, textarea'): string {
      return ((field(label).querySelector(selector) as HTMLInputElement | null)?.value) ?? ''
    },

    /** The words of the priority button that is pressed. */
    priority(): string {
      return textOf(k.all('[role="group"][aria-label="Task priority"] button').find((button) => button.getAttribute('aria-pressed') === 'true'))
    },

    /** Types into the text box of a field. */
    async type(label: string, text: string, selector = 'input, textarea'): Promise<void> {
      const box = field(label).querySelector(selector) as HTMLInputElement | null
      if (!box) throw new Error(`"${label}" has no text box`)
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')?.set
      await k.act(async () => {
        setter?.call(box, text)
        box.dispatchEvent(new k.w.Event('input', { bubbles: true }))
      })
    },

    /** Ticks a person in the Assign To list. */
    async tick(person: string): Promise<void> {
      const row = k.all('label').find((candidate) => candidate.querySelector('input[type="checkbox"]') && textOf(candidate) === person)
      if (!row) throw new Error(`no person "${person}" in the list`)
      await k.click(row.querySelector('input[type="checkbox"]') as Element)
      await k.tick(60)
    },

    /** Department, the people, the observer, the title and the dates: what a task cannot be saved without. */
    async fill(opts: { department?: string; people?: string[]; observer?: string; title?: string; due?: string; start?: string } = {}): Promise<void> {
      await harness.choose('Department *', opts.department ?? 'Operations')
      for (const person of opts.people ?? ['Ann Assignee']) await harness.tick(person)
      await k.tick(60)
      await harness.choose('Observer *', opts.observer ?? 'Dan Giver')
      const custom = k.withText('Custom task')
      if (!custom) throw new Error('no Custom task switch')
      await k.click(custom)
      await harness.type('Task Title *', opts.title ?? 'Water the plants', 'input[placeholder="Describe the task to be done"]')
      if (opts.start) await harness.type('Start date *', opts.start)
      await harness.type(harness.dueLabel(), opts.due ?? dayFromToday(10))
    },

    /** The label of the due date box now: "Due date *", or "Repeat until *" while the task repeats. */
    dueLabel(): string {
      return k.all('label > span').map((span) => textOf(span)).find((label) => label === 'Due date *' || label === 'Repeat until *') ?? ''
    },

    /** Presses the form's save button. */
    async save(): Promise<void> {
      const button = k.all('button').find((candidate) => /^Assign task/.test(textOf(candidate)))
      if (!button) throw new Error('no Assign task button')
      await k.click(button)
      await k.tick(160)
    },
  }

  return harness
}

export type CreateTaskHarness = Awaited<ReturnType<typeof openCreateTask>>
