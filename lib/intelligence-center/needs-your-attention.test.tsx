import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { ComponentType } from 'react'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit } from '../leads/screen-kit'
import { textOf } from '../fields/dom-helpers'
import { h } from '../scaffolds/h'
import type { Insight, IntelligenceApi, InsightSeverity, InsightsMeta } from '../../services/intelligence/types'
import type { FindingTask, FindingTaskItems, FindingTasksApi } from '../../services/task/finding-tasks'
import type { ComposerProps } from '../../components/domain/intelligence/needs-your-attention'
import { fakeIntelligenceService } from './fake-service'
import { insight, insightsData, META } from './fixtures'
import { TASK_CREATE_ACCESS_LINK, NO_TASK_RIGHT_SENTENCE } from '../task/create-right'

/**
 * "Needs your attention" (30 Dec 2026): the card on the dashboard, in a fake browser with the Intelligence API and the task lookup replaced by fakes, and the Assign Task form replaced by one
 * that records what it was given. The real form, with the real props, is tested in lib/task/create-task-finding.test.tsx.
 */

const open: Array<{ restore: () => void }> = []

afterEach(async () => {
  for (const screen of open.splice(0)) screen.restore()
  await disposeAll()
})

const failWith = (status: number) => async (): Promise<never> => {
  throw Object.assign(new Error(`SQLSTATE secret detail ${status}`), { status })
}

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => { resolve = res })
  return { promise, resolve }
}

/** One finding of one detector, keyed the way the server keys them, with a source, a figure and an evidence record in it (so a test can look for them in a task text). */
function finding(detector: string, severity: InsightSeverity, subject = 'main', over: Partial<Insight> = {}): Insight {
  return insight({
    key: `${detector}:${subject}:t1:organization0::2026-11-21`,
    detector,
    severity,
    title: `Title of ${detector} ${subject}`,
    what_happened: `12 things happened for ${detector} ${subject}.`,
    suggested_action: `Do the thing for ${detector}.`,
    deep_link: '/module/task-management/task-management-dashboard',
    audience: 'organization',
    evidence: [
      { kind: 'metric', label: 'Things', value: 12, unit: 'things', source: 'Tasks' },
      { kind: 'entity', label: 'Task', entity_type: 'task', entity_id: 4721 },
    ],
    ...over,
  })
}

const SEVEN = [
  finding('commercial.deal_health', 'high', 'gtm'),
  finding('hr.task_workflow', 'high', 'overdue'),
  finding('hr.task_workflow', 'high', 'blocked'),
  finding('platform.ai_usage', 'high', 'refused', { evidence: [{ kind: 'metric', label: 'Refused', value: 3, source: 'AI usage' }, { kind: 'metric', label: 'Quota', value: 9, source: 'AI usage quotas' }, { kind: 'metric', label: 'More', value: 2, source: 'Platform events' }] }),
  finding('platform.scheduler_reliability', 'attention', 'silent'),
  finding('commercial.signal_yield', 'attention', 'zero_yield'),
  finding('hr.recruitment_funnel', 'attention', 'stale_review'),
]

/** The sidebar the viewer holds: Task Management with My Tasks and / or the Task Management Dashboard row (with or without Add on it, the way the server sends `can_add`). */
function menuOf(options: { myTasks?: boolean; dashboardAdd?: boolean }) {
  const children: unknown[] = []
  if (options.myTasks) children.push({ id: 211, label: 'My Tasks', icon: null, access_link: '/module/task-management/my-tasks', page_type: 'page', sort_order: 1, parent_id: 210, children: [] })
  if (options.dashboardAdd !== undefined) {
    children.push({
      id: 212, label: 'Task Management Dashboard', icon: null, access_link: TASK_CREATE_ACCESS_LINK, page_type: 'page', sort_order: 2, parent_id: 210,
      can_view: 1, can_add: options.dashboardAdd ? 1 : 0, can_edit: 0, can_delete: 0, children: [],
    })
  }
  return [{ id: 210, label: 'Task Management', icon: null, access_link: '/module/task-management', page_type: null, sort_order: 2, parent_id: null, children }]
}

interface Options {
  insights?: Insight[]
  meta?: Partial<InsightsMeta>
  service?: Partial<IntelligenceApi>
  lookup?: (prints: readonly string[]) => Promise<FindingTaskItems>
  /** The viewer's role as the sign-in knows it. */
  role?: string
  /** The viewer's menu holds My Tasks. */
  myTasks?: boolean
  /** The viewer's menu holds the Task Management Dashboard row, with (true) or without (false) Add on it. Left out: the row is not in their menu at all. */
  dashboardAdd?: boolean
  /** What the server says about the viewer's right to create a task from a finding (`can_create`). Left out: yes. Null: the server did not say (an older one). */
  canCreate?: boolean | null
  /** The grid placement the dashboard gives the card (a column span, say). */
  className?: string
  /** How the form is fetched, given the recording form to hand back. When set, the card is not given a form of its own and has to fetch it, as on the real dashboard. */
  loadComposer?: (recording: ComponentType<ComposerProps>) => Promise<ComponentType<ComposerProps>>
  /** Puts an error boundary above the card, as the route has above the dashboard: what it catches is what would have replaced the whole page. */
  boundary?: boolean
}

/** An error boundary like the route's: when anything below it throws while rendering it draws one line in place of everything, which is what would happen to the dashboard. */
async function errorBoundary(): Promise<unknown> {
  const React = await import('react')
  class Boundary extends React.Component<{ children?: React.ReactNode }, { failed: boolean }> {
    state = { failed: false }
    static getDerivedStateFromError() { return { failed: true } }
    render() { return this.state.failed ? h('p', { 'data-boundary': 'caught' }, 'Something went wrong') : this.props.children }
  }
  return Boundary
}

async function mount(options: Options = {}) {
  const screen = await screenKit({ pathname: '/dashboard' })
  open.push(screen)
  if (options.myTasks || options.dashboardAdd !== undefined) screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuOf(options) }))

  const { service, calls } = fakeIntelligenceService({
    insights: async () => ({ status: 1, data: insightsData(options.insights ?? SEVEN, { ...META, ...options.meta }) }),
    ...options.service,
  })
  const lookups: string[][] = []
  const tasks: FindingTasksApi = {
    lookup: async (prints) => {
      lookups.push([...prints])
      return { items: options.lookup ? await options.lookup(prints) : {}, canCreate: options.canCreate === undefined ? true : options.canCreate }
    },
  }
  const forms: ComposerProps[] = []
  const closed: string[] = []
  function FakeComposer(props: ComposerProps) {
    forms.push(props)
    return h(
      'div', { role: 'dialog', 'data-fake-composer': props.initialTitle },
      h('button', { type: 'button', onClick: () => { props.onCreatedTaskId?.('77'); closed.push('made'); props.onClose() } }, 'Make the task'),
      h('button', { type: 'button', onClick: () => { closed.push('cancelled'); props.onClose() } }, 'Cancel'),
    )
  }

  const { NeedsYourAttention } = await import('../../components/domain/intelligence/needs-your-attention')
  // `require`, as the screen kit does: the card must read the very context object this file provides.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const fetchForm = options.loadComposer
  const element = h(NeedsYourAttention, { service, tasks, className: options.className, ...(fetchForm ? { loadComposer: () => fetchForm(FakeComposer) } : { Composer: FakeComposer }), now: () => new Date(2026, 11, 30, 9, 30) })
  const withRole = options.role ? h(AuthContext.Provider, { value: { user: { id: '2', role: options.role } } as never }, element) : element
  const wrapped = options.boundary ? h(await errorBoundary(), null, withRole) : withRole
  await screen.mount(wrapped, 40)

  const { k } = screen
  const text = () => textOf(k.w.document.body)
  const rows = () => k.all('li[data-finding]')
  const createButtons = () => k.all('button[data-action="create-task"]')
  const press = async (el: Element | null | undefined) => { assert.ok(el, 'the control exists'); await k.click(el); await k.tick(20) }
  return { k, screen, service, calls, lookups, forms, closed, text, rows, createButtons, press }
}

const answer = (task: Partial<FindingTask> | null, key = 'finding:aaaaaaaaaaaaaaaaaaaaaaaa:u2:2026-W53'): FindingTaskItems[string] => ({
  key,
  task: task ? { id: '501', title: 'Chase it', status: 'PENDING', due_date: '2027-01-06', ...task } : null,
})

describe('the card: what it asks and what it shows', () => {
  it('asks once for everything at "needs a look" and above, for no surface, and shows five findings with their source, in the server\'s order', async () => {
    const card = await mount()

    assert.deepEqual(card.calls.insights, [{ severity: 'attention', per_page: 50 }], 'once, no surface: task findings carry the surface "tasks"')
    assert.equal(card.k.one('section[data-intelligence-surface="needs_attention"]')?.querySelector('h2')?.textContent, 'Needs your attention')
    assert.equal(card.rows().length, 5)
    // one of each detector first: the second hr.task_workflow is left out, and the five that follow are the next five detectors
    assert.deepEqual(card.rows().map((row) => row.getAttribute('data-finding')), [
      'commercial.deal_health:gtm:t1:organization0:', 'hr.task_workflow:overdue:t1:organization0:', 'platform.ai_usage:refused:t1:organization0:',
      'platform.scheduler_reliability:silent:t1:organization0:', 'commercial.signal_yield:zero_yield:t1:organization0:',
    ])

    const first = textOf(card.rows()[0])
    assert.match(first, /High priority/, 'the severity in words')
    assert.match(first, /Title of commercial\.deal_health gtm/)
    assert.match(first, /12 things happened for commercial\.deal_health gtm\./, 'the server\'s own sentence, with its figure')
    assert.match(first, /Source: Tasks/)
    assert.match(textOf(card.rows()[2]), /Source: AI usage, AI usage quotas/)
    assert.doesNotMatch(textOf(card.rows()[2]), /Platform events/, 'at most two sources')
    assert.match(textOf(card.rows()[4]), /Needs a look/)
    assert.match(card.text(), /Last checked 21 Nov 2026, 09:30 UTC/)
  })

  it('asks the task lookup once, for exactly the five findings on screen, by fingerprint (never a key, never a day)', async () => {
    const card = await mount()

    assert.equal(card.lookups.length, 1)
    assert.deepEqual(card.lookups[0], card.rows().map((row) => row.getAttribute('data-finding')))
    for (const asked of card.lookups[0]) assert.doesNotMatch(asked, /\d{4}-\d{2}-\d{2}|^finding:/)
  })

  it('says "Showing 5 of N" when the server counted more findings than the five shown, with the real numbers, and nothing when it counted no more', async () => {
    const counted = (total: number) => ({ insights: async () => ({ status: 1, data: { ...insightsData(SEVEN), pagination: { page: 1, per_page: 50, total, total_pages: 1 } } }) })

    const more = await mount({ service: counted(12) })
    assert.equal(more.rows().length, 5)
    assert.equal(textOf(more.k.one('[data-more-findings]')), 'Showing 5 of 12 findings that need a look')
    assert.ok(more.k.one('[data-more-findings]')?.className.includes('text-xs'), 'a small, muted line')
    assert.ok(more.k.one('[data-more-findings]')?.className.includes('text-muted-foreground'))
    assert.ok(more.k.withText('Open Intelligence', 'a'), 'beside the link to the whole list')
    await disposeAll()

    const seven = await mount()
    assert.equal(textOf(seven.k.one('[data-more-findings]')), 'Showing 5 of 7 findings that need a look', 'seven came back and five are shown')
    await disposeAll()

    const fits = await mount({ insights: SEVEN.slice(0, 4) })
    assert.equal(fits.rows().length, 4)
    assert.equal(fits.k.one('[data-more-findings]'), null, 'everything is shown: nothing to say')
    await disposeAll()

    const uncounted = await mount({ service: { insights: async () => ({ status: 1, data: { insights: SEVEN, meta: META } }) } })
    assert.equal(uncounted.rows().length, 5)
    assert.equal(uncounted.k.one('[data-more-findings]'), null, 'no count from the server: no figure made up')
  })

  it('has a "Create task" button on every row, named for its finding, in sentence case', async () => {
    const card = await mount()

    assert.equal(card.createButtons().length, 5)
    assert.equal(textOf(card.createButtons()[0]), 'Create task')
    assert.equal(card.createButtons()[0].getAttribute('aria-label'), 'Create task: Title of commercial.deal_health gtm')
    assert.doesNotMatch(card.text(), /\bNew\b/, 'no "New" badge')
  })

  it('shows a loading status while the answer is pending, and says what it is waiting for', async () => {
    const pending = deferred<{ status: number; data: ReturnType<typeof insightsData> }>()
    const card = await mount({ service: { insights: () => pending.promise } })

    const loading = card.k.one('[data-intelligence-state="loading"] [role="status"]')
    assert.ok(loading)
    assert.equal(loading.getAttribute('aria-label'), 'Checking what needs your attention')
    await card.k.act(async () => { pending.resolve({ status: 1, data: insightsData([]) }) })
  })

  it('never shows the loading frame, or an error, to a plain employee (it would flash on every visit and vanish)', async () => {
    const pending = deferred<{ status: number; data: ReturnType<typeof insightsData> }>()
    const loading = await mount({ role: 'employee', service: { insights: () => pending.promise } })
    assert.equal(loading.k.one('section'), null)
    await loading.k.act(async () => { pending.resolve({ status: 1, data: insightsData([]) }) })
    await disposeAll()

    const broken = await mount({ role: 'employee', service: { insights: failWith(500) } })
    assert.equal(broken.k.one('section'), null)
    assert.equal(broken.k.one('[role="alert"]'), null)
  })

  it('keeps its place with ONE calm line when this account may not see Intelligence (401, 403) or it is switched off (503): no error, no retry, no rows, never the server\'s words', async () => {
    const line: Record<number, RegExp> = { 401: /Intelligence is not open to your role/, 403: /Intelligence is not open to your role/, 503: /Intelligence is switched off right now/ }
    for (const status of [401, 403, 503]) {
      const card = await mount({ service: { insights: failWith(status) } })
      const frame = card.k.one('section[data-intelligence-surface="needs_attention"]')
      assert.ok(frame, `HTTP ${status}: the widget keeps its place in the grid`)
      assert.equal(frame.getAttribute('data-intelligence-state'), 'unavailable', `HTTP ${status}`)
      assert.match(card.text(), line[status], `HTTP ${status}`)
      assert.doesNotMatch(card.text(), /SQLSTATE|secret detail/, `HTTP ${status}`)
      assert.ok(card.k.one('[role="alert"]') === null, `HTTP ${status}: not an error on somebody's dashboard`)
      assert.ok(!card.k.withText('Try again'), `HTTP ${status}: nothing to retry`)
      assert.equal(card.rows().length, 0)
      assert.equal(card.lookups.length, 0)
      await disposeAll()
    }
  })

  it('says in plain words that Intelligence is busy when the request limit refused the call (429), keeps "Try again", and asks again when it is pressed', async () => {
    let attempt = 0
    const card = await mount({
      service: {
        insights: async () => {
          attempt += 1
          if (attempt === 1) throw Object.assign(new Error('Too Many Attempts.'), { status: 429 })
          return { status: 1, data: insightsData(SEVEN) }
        },
      },
    })

    const alert = card.k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(textOf(alert), /Intelligence is busy right now\. Try again in a minute\./)
    assert.doesNotMatch(card.text(), /Too many requests|Too Many Attempts/i, 'not the service\'s wording, and never the server\'s')
    assert.ok(card.k.withText('Try again'), 'the button stays: the limit passes')
    assert.equal(card.rows().length, 0)

    await card.press(card.k.withText('Try again'))

    assert.equal(card.calls.insights.length, 2)
    assert.equal(card.rows().length, 5)
    assert.equal(card.k.one('[role="alert"]'), null, 'the line is gone once the answer is there')
  })

  it('shows an error with the next step, never the server\'s text, and asks again when "Try again" is pressed', async () => {
    let attempt = 0
    const card = await mount({
      service: {
        insights: async () => {
          attempt += 1
          if (attempt === 1) throw Object.assign(new Error('SQLSTATE hidden'), { status: 500 })
          return { status: 1, data: insightsData(SEVEN) }
        },
      },
    })

    const alert = card.k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(alert.textContent ?? '', /Intelligence could not be loaded\. Try again\./)
    assert.doesNotMatch(card.text(), /SQLSTATE/)
    assert.equal(card.rows().length, 0)

    await card.press(card.k.withText('Try again'))

    assert.equal(card.calls.insights.length, 2)
    assert.equal(card.rows().length, 5)
    assert.equal(card.lookups.length, 1, 'the lookup is asked once the findings are there')
  })

  it('keeps its place with one calm line when no check ran, and for a person of the self scope who has no management finding (their own finding is in their own widget)', async () => {
    const noCheck = await mount({ meta: { detectors_run: 0 } })
    const frame = noCheck.k.one('section[data-intelligence-surface="needs_attention"]')
    assert.ok(frame, 'the widget keeps its place in the grid')
    assert.equal(frame.getAttribute('data-intelligence-state'), 'hidden')
    assert.match(noCheck.text(), /Nothing to show yet/)
    assert.equal(noCheck.rows().length, 0)
    assert.equal(noCheck.lookups.length, 0)
    await disposeAll()

    const mine = await mount({ insights: [finding('hr.leave_attention', 'attention', 'waiting', { audience: 'self' })], meta: { scope: 'self' } })
    assert.equal(mine.k.one('section[data-intelligence-surface="needs_attention"]')?.getAttribute('data-intelligence-state'), 'hidden')
    assert.match(mine.text(), /Nothing to show yet/)
    assert.doesNotMatch(mine.text(), /hr\.leave_attention/, 'their own finding is not listed here')
    assert.equal(mine.lookups.length, 0, 'nothing on screen, nothing to look up')
  })

  it('shows an employee-scope person ONE row when they hold one organisation-wide finding', async () => {
    const card = await mount({
      insights: [finding('hr.leave_attention', 'attention', 'waiting', { audience: 'self' }), finding('commercial.deal_health', 'high', 'crm')],
      meta: { scope: 'self' },
    })

    assert.equal(card.rows().length, 1)
    assert.match(textOf(card.rows()[0]), /Title of commercial\.deal_health crm/)
    assert.doesNotMatch(card.text(), /hr\.leave_attention/)
  })

  it('says "Nothing needs your attention right now" and when it was last checked, when every check ran and found nothing', async () => {
    const card = await mount({ insights: [], meta: { states: { ok: 14 } } })

    assert.ok(card.k.one('[data-intelligence-state="empty"]'))
    assert.match(card.text(), /Nothing needs your attention right now/)
    assert.match(card.text(), /Last checked 21 Nov 2026, 09:30 UTC/)
    assert.equal(card.lookups.length, 0)
  })

  it('says what was withheld in the same place, and never claims an all-clear then', async () => {
    const card = await mount({ insights: [], meta: { scope: 'team', states: { ok: 14 }, suppressed_count: null, suppression_note: 'Some results are withheld to protect small groups.' } })

    assert.match(card.text(), /Some results are withheld to protect small groups\./)
    assert.doesNotMatch(card.text(), /Nothing needs your attention/)
    assert.match(card.text(), /Last checked/)
  })

  it('does not say "all clear" when some checks lacked the data', async () => {
    const card = await mount({ insights: [], meta: { states: { ok: 11, insufficient_data: 10 } } })

    assert.match(card.text(), /Nothing is flagged right now/)
    assert.match(card.text(), /not a full all-clear/)
    assert.doesNotMatch(card.text(), /Nothing needs your attention/)
  })

  it('also says what was withheld when there are findings to show', async () => {
    const card = await mount({ meta: { scope: 'team', suppressed_count: null, suppression_note: 'Some results are withheld to protect small groups.' } })

    assert.equal(card.rows().length, 5)
    assert.match(card.text(), /Some results are withheld to protect small groups\./)
  })
})

describe('the card: "Task created"', () => {
  it('shows "Task created" and no button on a finding whose task exists, "Task completed" on a finished one, and the button on the rest', async () => {
    const card = await mount({
      lookup: async (prints) => ({
        [prints[0]]: answer({ id: '501', status: 'IN-PROGRESS' }),
        [prints[1]]: answer({ id: '502', status: 'COMPLETED' }),
        [prints[2]]: answer(null),
      }),
    })

    assert.match(textOf(card.rows()[0]), /Task created/)
    assert.equal(card.rows()[0].querySelector('button[data-action="create-task"]'), null)
    assert.match(textOf(card.rows()[1]), /Task completed/)
    assert.doesNotMatch(textOf(card.rows()[1]), /Task created/)
    assert.equal(card.rows()[1].querySelector('button[data-action="create-task"]'), null)
    assert.ok(card.rows()[2].querySelector('button[data-action="create-task"]'))
    assert.ok(card.rows()[3].querySelector('button[data-action="create-task"]'), 'a finding the lookup did not mention keeps its button')
    assert.equal(card.createButtons().length, 3)
  })

  it('links "Open task" to the task in My Tasks when the person has My Tasks, and has no link when they do not', async () => {
    const lookup = async (prints: readonly string[]): Promise<FindingTaskItems> => ({ [prints[0]]: answer({ id: '501' }) })

    const withMenu = await mount({ lookup, myTasks: true })
    const link = withMenu.rows()[0].querySelector('a')
    assert.ok(link)
    assert.equal(link.textContent?.trim(), 'Open task')
    assert.equal(link.getAttribute('href'), '/module/task-management/my-tasks?task=501')
    await disposeAll()

    const without = await mount({ lookup })
    assert.match(textOf(without.rows()[0]), /Task created/)
    assert.equal(without.rows()[0].querySelector('a'), null, 'no page to open: no link, not a dead one')
  })

  it('does not offer "Create task" until the lookup has answered, so a task that exists is never made twice', async () => {
    const pending = deferred<FindingTaskItems>()
    const card = await mount({ role: 'administrator', lookup: () => pending.promise })

    assert.equal(card.createButtons().length, 5)
    for (const button of card.createButtons()) assert.equal((button as HTMLButtonElement).disabled, true)

    await card.k.act(async () => { pending.resolve({}) })
    await card.k.tick(20)

    for (const button of card.createButtons()) assert.equal((button as HTMLButtonElement).disabled, false)
  })

  it('still offers "Create task" to an administrator when the lookup fails, with no key, and says it could not check', async () => {
    const card = await mount({ role: 'administrator', lookup: async () => { throw new Error('The server is busy.') } })

    assert.equal(card.createButtons().length, 5)
    for (const button of card.createButtons()) assert.equal((button as HTMLButtonElement).disabled, false)
    assert.match(card.text(), /We could not check which of these already have a task/)
    assert.doesNotMatch(card.text(), /busy/)

    await card.press(card.createButtons()[0])
    assert.equal(card.forms.at(-1)?.idempotencyKey, undefined, 'no key from the server: the form makes its own')
  })

  it('shows nothing of another person\'s task: what the lookup answers for this person is all the card knows', async () => {
    // The server answers by the token's owner; a lookup that says "no task" for the person leaves the buttons, whatever anybody else has made.
    const card = await mount({ lookup: async (prints) => Object.fromEntries(prints.map((print) => [print, answer(null)])) })

    assert.equal(card.createButtons().length, 5)
    assert.doesNotMatch(card.text(), /Task created/)
  })
})

describe('the card: a widget of the dashboard, not a page-wide banner (30 Dec 2026)', () => {
  const frameOf = (card: Awaited<ReturnType<typeof mount>>) => card.k.one('section[data-intelligence-surface="needs_attention"]') as HTMLElement

  it('has the surface of the widgets beside it and the same small title', async () => {
    const ready = await mount()

    for (const word of ['h-full', 'rounded-xl', 'border', 'bg-card', 'shadow-card']) assert.ok(frameOf(ready).className.split(/\s+/).includes(word), `ready: ${word}`)
    assert.ok(ready.k.one('h2')?.className.includes('text-sm'), 'the same small title as a Widget')
    assert.equal(textOf(ready.k.one('h2')), 'Needs your attention', 'the title is the title, nothing else inside it')
  })

  it('is as tall as its row while it loads', async () => {
    const pending = deferred<{ status: number; data: ReturnType<typeof insightsData> }>()
    const loading = await mount({ service: { insights: () => pending.promise } })

    try {
      assert.ok(frameOf(loading).className.includes('h-full'))
    } finally {
      await loading.k.act(async () => { pending.resolve({ status: 1, data: insightsData([]) }) })
    }
  })

  it('is as tall as its row when nothing needs attention', async () => {
    const empty = await mount({ insights: [], meta: { states: { ok: 14 } } })

    assert.ok(frameOf(empty).className.includes('h-full'))
  })

  it('is as tall as its row when Intelligence is not open to the role', async () => {
    const refused = await mount({ service: { insights: failWith(403) } })

    assert.ok(frameOf(refused).className.includes('h-full'))
  })

  it('takes the grid placement the dashboard gives it and keeps its own look', async () => {
    const card = await mount({ className: 'lg:col-span-3 xl:col-span-1' })

    assert.ok(frameOf(card).className.includes('lg:col-span-3'))
    assert.ok(frameOf(card).className.includes('xl:col-span-1'))
    assert.ok(frameOf(card).className.includes('h-full'))
  })

  it('says in a small count beside the title how many findings need a look: the server\'s count, or the rows when it gave none, and nothing when there are none', async () => {
    const counted = await mount()
    assert.equal(textOf(counted.k.one('[data-count]')), '7', 'seven came back and five are shown')
    await disposeAll()

    const uncounted = await mount({ service: { insights: async () => ({ status: 1, data: { insights: SEVEN, meta: META } }) } })
    assert.equal(textOf(uncounted.k.one('[data-count]')), '5', 'no count from the server: the rows on screen, no figure made up')
    await disposeAll()

    const none = await mount({ insights: [], meta: { states: { ok: 14 } } })
    assert.ok(none.k.one('[data-count]') === null, 'no findings: no count')
  })

  it('draws each finding as its title (two lines at most) and one line of the server\'s sentence, and a press on the title opens that one finding in place', async () => {
    const card = await mount()
    const toggle = (index: number) => card.rows()[index].querySelector('h3 button') as HTMLElement
    const sentence = (index: number) => card.rows()[index].querySelector('p') as HTMLElement
    const title = (index: number) => toggle(index).querySelector('span') as HTMLElement

    assert.equal(toggle(0).getAttribute('aria-expanded'), 'false')
    assert.ok(title(0).className.includes('line-clamp-2'))
    assert.ok(sentence(0).className.includes('line-clamp-1'))
    assert.match(textOf(sentence(0)), /12 things happened for commercial\.deal_health gtm\./, 'the whole sentence is in the page; only the look is shortened')

    await card.press(toggle(0))

    assert.equal(toggle(0).getAttribute('aria-expanded'), 'true')
    assert.ok(!title(0).className.includes('line-clamp-2'))
    assert.ok(!sentence(0).className.includes('line-clamp-1'))
    assert.equal(toggle(1).getAttribute('aria-expanded'), 'false', 'only the finding that was pressed')
    assert.ok(title(1).className.includes('line-clamp-2'))
    assert.equal(card.lookups.length, 1, 'opening a finding asks the server nothing')
    assert.equal(card.k.all('[data-fake-composer]').length, 0, 'and creates nothing')

    await card.press(toggle(0))

    assert.equal(toggle(0).getAttribute('aria-expanded'), 'false', 'a second press closes it')
    assert.ok(title(0).className.includes('line-clamp-2'))
  })

  it('puts the severity word on every finding and a coloured edge beside it as a hint only', async () => {
    const card = await mount()

    assert.ok(card.rows()[0].className.includes('border-l-orange-500'), 'high')
    assert.match(textOf(card.rows()[0].querySelector('[data-chip="severity"]')), /High priority/)
    assert.ok(card.rows()[4].className.includes('border-l-amber-500'), 'needs a look')
    assert.match(textOf(card.rows()[4].querySelector('[data-chip="severity"]')), /Needs a look/)
  })

  it('ends with the provisional-thresholds note and the way into Intelligence, and the "Showing 5 of N" line under them', async () => {
    const card = await mount()

    assert.match(card.text(), /Provisional thresholds/)
    const link = card.k.withText('Open Intelligence', 'a')
    assert.ok(link)
    assert.equal(link.getAttribute('href'), '/intelligence')
    assert.equal(textOf(card.k.one('[data-more-findings]')), 'Showing 5 of 7 findings that need a look')
  })
})

describe('the card: who is offered "Create task" (Role and Permissions)', () => {
  const notes = (card: Awaited<ReturnType<typeof mount>>) => card.k.all('[data-no-task-right]')

  it('offers it, and says nothing about rights, to a person the server says may', async () => {
    const card = await mount({ role: 'hr_manager', canCreate: true })

    assert.equal(card.createButtons().length, 5)
    assert.equal(notes(card).length, 0)
  })

  it('offers no button to a person the server says may not, keeps every finding and the rest of the card, and says once what to ask for', async () => {
    const card = await mount({ role: 'hr_manager', canCreate: false })

    assert.equal(card.rows().length, 5, 'they still read every finding')
    assert.equal(card.createButtons().length, 0)
    assert.equal(notes(card).length, 1, 'one line for the card, not one under each finding')
    assert.equal(textOf(notes(card)[0]), NO_TASK_RIGHT_SENTENCE)
    assert.ok(card.k.withText('Open Intelligence', 'a'), 'the rest of the card is as it was')
    assert.match(card.text(), /Last checked/)
  })

  it('still shows, with its link, a task the person already made, when they no longer hold the right', async () => {
    const card = await mount({ role: 'hr_manager', canCreate: false, myTasks: true, lookup: async (prints) => ({ [prints[0]]: answer({ id: '501' }) }) })

    assert.match(textOf(card.rows()[0]), /Task created/)
    assert.equal(card.rows()[0].querySelector('a')?.getAttribute('href'), '/module/task-management/my-tasks?task=501')
    assert.equal(card.createButtons().length, 0)
    assert.equal(notes(card).length, 1)
  })

  it('follows the server over the sidebar when it says yes: a Department Head has no Task Management module in the menu and is offered it when Add is ticked for them', async () => {
    const card = await mount({ role: 'department_head', canCreate: true })

    assert.equal(card.createButtons().length, 5)
    assert.equal(notes(card).length, 0)
  })

  it('follows the server over the sidebar when it says no: Add in a menu that is out of date is not enough', async () => {
    const card = await mount({ role: 'hr_manager', canCreate: false, dashboardAdd: true })

    assert.equal(card.createButtons().length, 0)
    assert.equal(notes(card).length, 1)
  })

  it('follows the server when it says no to an administrator too (its administrator bypass is switched off)', async () => {
    const card = await mount({ role: 'administrator', canCreate: false })

    assert.equal(card.createButtons().length, 0)
    assert.equal(notes(card).length, 1)
  })

  it('says nothing of rights until the server has answered: a person the menu does not clear sees no button and no line while the lookup is out, and the buttons come when it says yes', async () => {
    const pending = deferred<FindingTaskItems>()
    const card = await mount({ role: 'hr_manager', lookup: () => pending.promise })

    assert.equal(card.rows().length, 5, 'the findings are on screen')
    assert.equal(card.createButtons().length, 0)
    assert.equal(notes(card).length, 0, 'not told "you cannot" before anybody has asked')

    await card.k.act(async () => { pending.resolve({}) })
    await card.k.tick(20)

    assert.equal(card.createButtons().length, 5)
    assert.equal(notes(card).length, 0)
  })

  it('while the lookup is out, an administrator, and a role whose menu holds Add on the dashboard row, already have the buttons (waiting, so not yet pressable)', async () => {
    const pending = deferred<FindingTaskItems>()
    const admin = await mount({ role: 'administrator', lookup: () => pending.promise })
    assert.equal(admin.createButtons().length, 5)
    for (const button of admin.createButtons()) assert.equal((button as HTMLButtonElement).disabled, true)
    await admin.k.act(async () => { pending.resolve({}) })
    await disposeAll()

    const later = deferred<FindingTaskItems>()
    const holder = await mount({ role: 'hr_manager', dashboardAdd: true, lookup: () => later.promise })
    assert.equal(holder.createButtons().length, 5)
    for (const button of holder.createButtons()) assert.equal((button as HTMLButtonElement).disabled, true)
    await holder.k.act(async () => { later.resolve({}) })
  })

  it('removes the buttons, and tells the person, when the server says no to someone the menu had guessed would be offered it', async () => {
    const pending = deferred<FindingTaskItems>()
    const card = await mount({ role: 'hr_manager', dashboardAdd: true, canCreate: false, lookup: () => pending.promise })
    assert.equal(card.createButtons().length, 5, 'the guess, while waiting')

    await card.k.act(async () => { pending.resolve({}) })
    await card.k.tick(20)

    assert.equal(card.createButtons().length, 0)
    assert.equal(notes(card).length, 1)
  })

  it('when the server did not say (an older server), offers it to an administrator and to a role whose menu holds Add on the row, and to nobody else, who is told', async () => {
    const admin = await mount({ role: 'administrator', canCreate: null })
    assert.equal(admin.createButtons().length, 5)
    assert.equal(notes(admin).length, 0)
    await disposeAll()

    const holder = await mount({ role: 'hr_manager', canCreate: null, dashboardAdd: true })
    assert.equal(holder.createButtons().length, 5)
    await disposeAll()

    const noAdd = await mount({ role: 'hr_manager', canCreate: null, dashboardAdd: false })
    assert.equal(noAdd.createButtons().length, 0, 'the row is in their menu, without Add')
    assert.equal(notes(noAdd).length, 1)
    await disposeAll()

    const noRow = await mount({ role: 'hr_manager', canCreate: null })
    assert.equal(noRow.createButtons().length, 0, 'the row is not in their menu at all')
    assert.equal(notes(noRow).length, 1)
  })

  it('when the question fails, decides the same way from the menu, and still says it could not check', async () => {
    const admin = await mount({ role: 'administrator', lookup: async () => { throw new Error('The server is busy.') } })
    assert.equal(admin.createButtons().length, 5)
    assert.match(admin.text(), /We could not check which of these already have a task/)
    assert.equal(notes(admin).length, 0)
    await disposeAll()

    const other = await mount({ role: 'hr_manager', lookup: async () => { throw new Error('The server is busy.') } })
    assert.equal(other.createButtons().length, 0)
    assert.match(other.text(), /We could not check which of these already have a task/)
    assert.equal(notes(other).length, 1)
    assert.doesNotMatch(other.text(), /busy/, 'never the server\'s words')
  })

  it('costs no request of its own: the right comes with the one lookup the card already makes', async () => {
    const card = await mount({ role: 'hr_manager', canCreate: false })

    assert.equal(card.lookups.length, 1)
    assert.equal(card.calls.insights.length, 1)
  })

  it('never shows the right\'s sentence for a finding it cannot offer a button on because a task exists, nor when nothing is on the card', async () => {
    const empty = await mount({ role: 'hr_manager', canCreate: false, insights: [], meta: { states: { ok: 14 } } })
    assert.equal(notes(empty).length, 0, 'no findings: the empty card says its own thing')
    assert.match(empty.text(), /Nothing needs your attention right now/)
  })
})

describe('the card: "Create task"', () => {
  it('opens the Assign Task form for the finding: its title, the action and where it came from, the viewer, a week from today, and the server\'s key', async () => {
    const key = 'finding:0123456789abcdef01234567:u2:2026-W53'
    const card = await mount({ lookup: async (prints) => Object.fromEntries(prints.map((print) => [print, answer(null, key)])) })

    await card.press(card.createButtons()[1])

    const form = card.forms.at(-1)
    assert.ok(form, 'the form opened')
    assert.equal(form.isOpen, true)
    assert.equal(form.initialTitle, 'Title of hr.task_workflow overdue')
    assert.equal(form.initialAssigneeId, '2', 'the viewer: the person signed in')
    assert.equal(form.initialDueDate, '2027-01-06', '30 Dec 2026 and a week')
    assert.equal(form.idempotencyKey, key)
    assert.equal(form.initialDescription, 'Do the thing for hr.task_workflow.\n\nFrom Needs your attention: /module/task-management/task-management-dashboard')
  })

  it('puts no evidence id, no figure of the finding and no coverage number into the task text', async () => {
    const card = await mount()
    await card.press(card.createButtons()[0])

    const form = card.forms.at(-1)
    assert.ok(form)
    const text = `${form.initialTitle}\n${form.initialDescription}`
    for (const leak of ['4721', '12', '15', '80%', 'Based on', 'Tasks']) assert.ok(!text.includes(leak), `the task text must not hold "${leak}"`)
    assert.doesNotMatch(text, /\b\d{3,}\b/, 'no record number at all')
  })

  it('opens one form at a time, for the row that was pressed, and a closed form leaves the button where it was', async () => {
    const card = await mount()

    await card.press(card.createButtons()[2])
    assert.equal(card.k.all('[data-fake-composer]').length, 1)
    assert.equal(card.forms.at(-1)?.initialTitle, 'Title of platform.ai_usage refused')

    await card.press(card.k.withText('Cancel'))
    assert.equal(card.k.all('[data-fake-composer]').length, 0)
    assert.equal(card.createButtons().length, 5, 'nothing was made: every row still has its button')
    assert.doesNotMatch(card.text(), /Task created/)

    await card.press(card.createButtons()[3])
    assert.equal(card.forms.at(-1)?.initialTitle, 'Title of platform.scheduler_reliability silent', 'a fresh form for the next press')
  })

  it('flips the row to "Task created" at once when the form says which task it made, and does not ask the server again', async () => {
    const card = await mount()
    assert.equal(card.lookups.length, 1)

    await card.press(card.createButtons()[0])
    await card.press(card.k.withText('Make the task'))

    assert.match(textOf(card.rows()[0]), /Task created/)
    assert.equal(card.rows()[0].querySelector('button[data-action="create-task"]'), null)
    assert.equal(card.createButtons().length, 4)
    assert.equal(card.k.all('[data-fake-composer]').length, 0, 'the form closed')
    assert.equal(card.lookups.length, 1, 'no second question')
    assert.equal(card.calls.insights.length, 1, 'and no second load of the findings')
  })

  it('gives the keyboard focus back to the row when the form closes: the button when it is still there, the "Task created" line when it is not', async () => {
    const card = await mount()
    const document = card.k.w.document

    const cancelled = card.createButtons()[1]
    await card.press(cancelled)
    await card.press(card.k.withText('Cancel'))
    await card.k.tick(20)
    assert.equal(document.activeElement, cancelled, 'back on the button that opened it')

    await card.press(card.createButtons()[0])
    await card.press(card.k.withText('Make the task'))
    await card.k.tick(20)
    const line = card.rows()[0].querySelector('[data-finding-status]')
    assert.ok(line)
    assert.equal(document.activeElement, line, 'the button is gone, so the line that replaced it')
  })
})

describe('the card: the Assign Task form is fetched when it is first needed, and never takes the dashboard with it', () => {
  it('answers the first press at once with a status line, and draws the form with the same props the card always gave it when the fetch is done', async () => {
    const key = 'finding:0123456789abcdef01234567:u2:2026-W53'
    let arrive!: () => void
    const card = await mount({
      lookup: async (prints) => Object.fromEntries(prints.map((print) => [print, answer(null, key)])),
      loadComposer: (recording) => new Promise((resolve) => { arrive = () => resolve(recording) }),
    })

    await card.press(card.createButtons()[1])

    const opening = card.k.one('[data-form-state="opening"]')
    assert.ok(opening, 'the press is answered while the form is on its way')
    assert.equal(opening.getAttribute('role'), 'status')
    assert.equal(textOf(opening), 'Opening the form…')
    assert.equal(card.forms.length, 0, 'no form yet')
    assert.equal(card.rows().length, 5, 'the card is where it was')

    await card.k.act(async () => { arrive() })
    await card.k.tick(20)

    assert.equal(card.k.one('[data-form-state]'), null, 'the line is gone once the form is there')
    const form = card.forms.at(-1)
    assert.ok(form, 'the form is drawn')
    assert.equal(form.isOpen, true)
    assert.equal(form.initialTitle, 'Title of hr.task_workflow overdue')
    assert.equal(form.initialAssigneeId, '2')
    assert.equal(form.initialDueDate, '2027-01-06')
    assert.equal(form.idempotencyKey, key)
    assert.equal(form.initialDescription, 'Do the thing for hr.task_workflow.\n\nFrom Needs your attention: /module/task-management/task-management-dashboard')

    await card.press(card.k.withText('Make the task'))
    assert.match(textOf(card.rows()[1]), /Task created/, 'and what the form reports still reaches the row')
  })

  it('when the form cannot be fetched, says so beside the button and leaves the card and the whole page where they are', async () => {
    const card = await mount({ boundary: true, loadComposer: async () => { throw new Error('Loading chunk 7 failed.') } })
    const opener = card.createButtons()[1]

    await card.press(opener)

    const failed = card.k.one('[data-form-state="failed"]')
    assert.ok(failed)
    assert.equal(failed.getAttribute('role'), 'alert')
    assert.match(textOf(failed), /^The form could not be opened\. Check your connection and try again\.\s*Close$/)
    assert.doesNotMatch(card.text(), /Loading chunk/, 'never the loader\'s own words')
    assert.equal(card.k.one('[data-boundary="caught"]'), null, 'nothing reached the error boundary above the card: the dashboard stays')
    assert.equal(card.rows().length, 5, 'every finding is still there')
    assert.equal(card.createButtons().length, 5)
    assert.equal(card.k.all('[data-fake-composer]').length, 0)

    const close = card.k.withText('Close')
    assert.ok(close)
    assert.equal(card.k.w.document.activeElement, close, 'the keyboard is taken to the button that deals with it')

    await card.press(close)
    await card.k.tick(20)

    assert.equal(card.k.one('[data-form-state]'), null, 'closed')
    assert.equal(card.k.w.document.activeElement, opener, 'and the keyboard is back on the button that was pressed')
  })

  it('tries again when "Create task" is pressed once more while the line is showing', async () => {
    let attempts = 0
    const card = await mount({
      loadComposer: async (recording) => {
        attempts += 1
        if (attempts === 1) throw new Error('offline')
        return recording
      },
    })

    await card.press(card.createButtons()[0])
    assert.ok(card.k.one('[data-form-state="failed"]'))

    await card.press(card.createButtons()[0])

    assert.equal(attempts, 2, 'a second fetch was made')
    assert.equal(card.k.one('[data-form-state]'), null)
    assert.equal(card.k.all('[data-fake-composer]').length, 1, 'and the form opened')
  })

  it('draws a form that was handed in at once, with no status line and no fetch', async () => {
    const card = await mount()

    await card.press(card.createButtons()[0])

    assert.equal(card.k.all('[data-fake-composer]').length, 1)
    assert.equal(card.k.one('[data-form-state]'), null)
  })

  it('drops the answer of a fetch the person has moved on from: a slow fetch for one finding never opens the form for another', async () => {
    const arrivals: Array<() => void> = []
    const card = await mount({ loadComposer: (recording) => new Promise((resolve) => { arrivals.push(() => resolve(recording)) }) })

    await card.press(card.createButtons()[0])
    await card.press(card.createButtons()[2])
    assert.equal(arrivals.length, 2, 'one fetch for each press')

    await card.k.act(async () => { arrivals[0]() })
    await card.k.tick(20)
    assert.equal(card.k.all('[data-fake-composer]').length, 0, 'the first press was left behind: its form does not open')

    await card.k.act(async () => { arrivals[1]() })
    await card.k.tick(20)
    assert.equal(card.k.all('[data-fake-composer]').length, 1)
    assert.equal(card.forms.at(-1)?.initialTitle, 'Title of platform.ai_usage refused', 'the form of the finding pressed last')
  })
})
