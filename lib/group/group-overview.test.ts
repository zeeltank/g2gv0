import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { LEFT_OUT_NOTE, NOT_TRACKED, RATE_NOTE, overviewPayload } from './overview-fixture'

/** The overview report rendered for real with a representative answer: what each table and card says, which is the server's words and nothing computed. */

afterEach(disposeAll)

async function render(data = overviewPayload()) {
  const k = await kit()
  const { GroupOverviewReport } = await import('../../components/domain/group/group-overview')
  await k.render(k.h(GroupOverviewReport, { data }))
  await k.tick(10)

  const section = (moduleKey: string) => k.one(`[data-module="${moduleKey}"]`)!
  const rows = (moduleKey: string) => Array.from(section(moduleKey).querySelectorAll('tbody tr')) as HTMLElement[]
  /** The figure cells of a row, left to right: the first cell is the institute's name (or 'Group total'), which the tests read separately. */
  const cells = (row: Element) => Array.from(row.querySelectorAll('td')).slice(1).map((td) => td.textContent?.replace(/\s+/g, ' ').trim() ?? '')
  const footer = (moduleKey: string) => section(moduleKey).querySelector('tfoot tr') as HTMLElement

  return { k, section, rows, cells, footer }
}

describe('GroupOverviewReport', () => {
  it('draws one table per module, headed by the module\'s name, each ending in a Group total row', async () => {
    const t = await render()
    const headings = t.k.all('[data-module] h2').map((h) => h.textContent)
    assert.deepEqual(headings, ['People', 'Tasks', 'Learning', 'newthing'])
    assert.equal(t.k.all('tfoot tr').length, 4)
    assert.deepEqual(t.k.all('tfoot tr').map((r) => r.firstElementChild!.textContent), ['Group total', 'Group total', 'Group total', 'Group total'])
  })

  it('puts the headquarters first and labels it Group HQ, in every table', async () => {
    const t = await render()
    for (const moduleKey of ['workforce', 'tasks', 'learning', 'newthing']) {
      const first = t.rows(moduleKey)[0]
      assert.match(first.firstElementChild!.textContent ?? '', /Parent Group/, `${moduleKey}: the parent is the first row`)
      assert.match(first.firstElementChild!.textContent ?? '', /Group HQ/)
      assert.doesNotMatch(t.rows(moduleKey)[1].firstElementChild!.textContent ?? '', /Group HQ/)
    }
  })

  it('marks a branch whose term has ended, and only that one', async () => {
    const t = await render()
    const rows = t.rows('workforce')
    assert.match(rows[2].firstElementChild!.textContent ?? '', /Branch B.*term ended/)
    assert.doesNotMatch(rows[0].firstElementChild!.textContent ?? '', /term ended/)
    assert.doesNotMatch(rows[1].firstElementChild!.textContent ?? '', /term ended/)
  })

  it('shows an em dash, with the reason on it, where a figure could not be measured - and a real 0 as 0', async () => {
    const t = await render()

    const parentTasks = t.cells(t.rows('tasks')[0])
    assert.match(parentTasks[0], /^—/)
    const dash = t.section('tasks').querySelector(`[title="${NOT_TRACKED}"]`)
    assert.equal(dash?.textContent, '—', 'the hover text is the server\'s empty_reason')
    assert.match(t.section('tasks').textContent ?? '', new RegExp(NOT_TRACKED.replace('.', '\\.')), 'and it is there for a screen reader too')

    const branchBTasks = t.cells(t.rows('tasks')[2])
    assert.equal(branchBTasks[0], '0', 'a measured zero is not a dash')
    assert.equal(t.cells(t.rows('workforce')[2])[0], '0')
  })

  it('shows a ratio with its value and unit and its parts as 5 / 7', async () => {
    const t = await render()
    const parentPeople = t.cells(t.rows('workforce')[0])
    assert.equal(parentPeople[2], '71.4%5 / 7')
  })

  it('a rate\'s group total is a dash with the server\'s note beside it, never a number worked out here', async () => {
    const t = await render()
    const total = t.cells(t.footer('workforce'))
    assert.equal(total[0], '42')
    assert.equal(total[1], `—${RATE_NOTE}`)
    assert.equal(total[2], `66.7%20 / 30${LEFT_OUT_NOTE}`, 'a total\'s own note is a small caption on it')
  })

  it('the totals row shows what the server totalled, not a sum of the rows above it', async () => {
    const t = await render()
    assert.equal(t.cells(t.footer('tasks'))[0], '4')
    assert.equal(t.cells(t.footer('newthing'))[0], '99', 'the rows say 7, 9 and 5; the total the server sent is what is shown')
  })

  it('draws the headline totals as cards above the tables, skipping one the server did not send', async () => {
    const t = await render()
    const cards = t.k.all('section[aria-label="Group totals"] > div').map((c) => c.textContent?.replace(/\s+/g, ' ').trim())
    assert.equal(cards.length, 4, 'no pending_approvals total was sent, so no card')
    assert.match(cards[0]!, /Total employees.*42/)
    assert.match(cards[1]!, /Attendance today.*66\.7%.*20 \/ 30.*left out/)
    assert.match(cards[2]!, /Overdue tasks.*4/)
    assert.match(cards[3]!, /Course completion.*50%/)
  })

  it('scrolls each table sideways inside its own container, so a phone\'s page never does', async () => {
    const t = await render()
    const tables = t.k.all('table')
    assert.equal(tables.length, 4)
    for (const table of tables) assert.ok(table.closest('.overflow-x-auto'), 'every table sits in an overflow-x-auto container')
  })

  it('says so, instead of drawing empty tables, when there is nothing to compare', async () => {
    const t = await render({ ...overviewPayload(), entities: [], totals: {} })
    assert.match(t.k.bodyText(), /Nothing to show yet/)
    assert.equal(t.k.all('table').length, 0)
  })
})

// ---------------------------------------------------------------------------------------------------------------------------- the screen's states

async function screen(reply: { status?: number; body: unknown; hang?: boolean }, settle = 40) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the screen loads these through the same loader, and a dynamic import would give this file a second copy of each module.
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { GroupOverviewScreen } = require('../../components/domain/group/group-overview') as typeof import('../../components/domain/group/group-overview')
  /* eslint-enable @typescript-eslint/no-require-imports */

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 10, user_id: 1 }))
  // next/link reads `self` while it renders; the fake browser does not define it.
  Object.defineProperty(globalThis, 'self', { value: k.w, configurable: true, writable: true })

  let requests = 0
  const original = globalThis.fetch
  globalThis.fetch = (async () => {
    requests += 1
    if (reply.hang) return new Promise<Response>(() => undefined)
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  // gcTime 0: React Query otherwise keeps a five-minute timer per cached query, and a test process does not end while a timer is pending.
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })
  cleanups.push(() => { globalThis.fetch = original; client.clear() })

  await k.render(k.h(QueryClientProvider, { client }, k.h(AuthContext.Provider, { value: { user: null } as never }, k.h(GroupOverviewScreen))))
  await k.tick(settle)

  return { k, requests: () => requests }
}

const cleanups: Array<() => void> = []
afterEach(() => { for (const fn of cleanups.splice(0)) fn() })

describe('GroupOverviewScreen', () => {
  it('shows a loading skeleton first', async () => {
    const t = await screen({ body: null, hang: true })
    assert.ok(t.k.one('[role="status"][aria-label="Loading the group overview"]'))
    assert.match(t.k.one('h1')!.textContent ?? '', /Group overview/)
  })

  it('shows the report and the as-of date once it has loaded', async () => {
    const t = await screen({ body: { status: 1, data: overviewPayload() } })
    assert.equal(t.k.one('[role="status"][aria-label="Loading the group overview"]'), null)
    assert.match(t.k.bodyText(), /Figures as of 2026-11-30/)
    assert.equal(t.k.all('table').length, 4)
  })

  it('a 404 says the page is for group administrators, with a way back to the dashboard, and asks only once', async () => {
    const t = await screen({ status: 404, body: { status: 0, message: 'Not found.' } })
    assert.match(t.k.bodyText(), /This page is for group administrators\./)
    assert.equal(t.k.one('a[href="/dashboard"]')?.textContent, 'Back to the dashboard')
    assert.equal(t.k.withText('Retry'), null)
    assert.equal(t.requests(), 1, 'a 404 is the answer, not a hiccup: no retry')
  })

  it('any other failure shows the server\'s sentence inline, with a Retry that asks again', async () => {
    const t = await screen({ status: 500, body: { status: 0, message: 'The overview is down.' } }, 1300)
    assert.match(t.k.bodyText(), /The group overview could not be loaded/)
    assert.match(t.k.bodyText(), /The overview is down\./)
    const before = t.requests()

    await t.k.click(t.k.withText('Retry')!)
    await t.k.tick(40)
    assert.ok(t.requests() > before, 'Retry fetched again')
  })
})
