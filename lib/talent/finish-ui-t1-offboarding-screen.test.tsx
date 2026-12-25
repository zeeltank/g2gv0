import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { captureDownloads } from '../signals/screen-harness'
import { failure, myTalentScreen, type Call } from './my-talent-kit'

/**
 * The Offboarding screen after the UI rework of 25 Dec 2026 (track T1): "Export CSV" that exports every page of the current filters as a real, safe file, and the three views of the
 * Exit Cases tab (List, Board, History) as a labelled switch that loads the cases each view shows. The REAL screen, hooks, services and API client; only `fetch` is a stand-in.
 * Round 2 (25 Dec 2026): the status pills are the Status choice of the ONE filter row, and the switch and the export sit at the right end of that row.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
type Downloads = ReturnType<typeof captureDownloads>

let active: Screen | null = null
let downloads: Downloads | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  downloads?.restore()
  downloads = null
  active?.restore()
  active = null
  await disposeAll()
})

const PATH = '/module/talent-management/offboarding'

const FILTERS = { departments: [{ value: '11', label: 'Science' }], employees: [], reasons: [{ value: 'Relocation', label: 'Relocation' }], exit_types: [{ value: 'voluntary', label: 'Voluntary' }], owners: [] }
const OVERVIEW = { kpis: [], totals: { total_exits: 0, resignations: 0, notice_period: 0, clearance_pending: 0, exit_interviews: 0, closed: 0 } }

function exitCase(n: number, over: Record<string, unknown> = {}) {
  return {
    id: String(n), caseId: `EC-2026-${String(n).padStart(5, '0')}`,
    employee: { name: `Person ${n}`, id: `E-${n}`, initials: 'PN', title: 'Teacher', manager: 'N/A', doj: '01 Jan 2020' },
    department: 'Science', location: 'Adajan', exitReason: 'Relocation', exitType: 'voluntary', status: 'Notice Period', withdrawal: null,
    owner: 'HR Specialist', updatedOn: '20 Dec 2026', noticeDate: '2026-12-01', lastWorkingDay: '31 Dec 2026', clearance_tasks: [], ...over,
  }
}

interface Options {
  /** How many cases the filters match in all. */
  total?: number
  /** The rows of one case, by its number (to give one a name with a comma or a formula). */
  rowOf?: (n: number) => Record<string, unknown>
  /** Decides the answer of one `GET /offboarding/cases` before the standard one (a failure, a held answer). */
  cases?: (call: Call) => unknown | Promise<unknown>
  search?: string
}

/** A server of `total` cases that answers the page asked for, `per_page` at a time, the way the Offboarding controller does (clamped to 5..200). */
function backend(options: Options = {}) {
  const total = options.total ?? 3
  const rowOf = options.rowOf ?? ((n: number) => exitCase(n))

  return async (call: Call): Promise<unknown> => {
    if (call.path.endsWith('/offboarding/filters')) return { status: 1, message: 'ok', data: FILTERS }
    if (call.path.endsWith('/offboarding/overview')) return { status: 1, message: 'ok', data: OVERVIEW }
    if (call.method === 'GET' && call.path.endsWith('/offboarding/cases')) {
      const own = options.cases ? await options.cases(call) : undefined
      if (own !== undefined) return own
      const perPage = Math.min(200, Math.max(5, Number(call.query.get('per_page') ?? 25)))
      const page = Math.max(1, Number(call.query.get('page') ?? 1))
      const from = (page - 1) * perPage
      const count = Math.max(0, Math.min(perPage, total - from))
      const data = Array.from({ length: count }, (_, index) => rowOf(from + index + 1))
      return { status: 1, message: 'ok', data, pagination: { page, per_page: perPage, total, last_page: Math.max(1, Math.ceil(total / perPage)) } }
    }
    return undefined
  }
}

async function openOffboarding(options: Options = {}) {
  const screen = await myTalentScreen({ role: 'hr_manager', pathname: PATH, search: options.search, respond: backend(options) })
  active = screen
  downloads = captureDownloads(screen.k)
  const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
  await screen.mount(screen.k.h(OffboardingCenter, null), 150)
  return screen
}

const page = (screen: Screen) => textOf(screen.k.w.document.body)
const button = (screen: Screen, label: string) => screen.k.all('button').find((candidate) => textOf(candidate) === label)
const asked = (screen: Screen) => screen.to('/offboarding/cases', 'GET')
const bigPages = (screen: Screen) => asked(screen).filter((call) => call.query.get('per_page') === '200')
const switchOf = (screen: Screen) => screen.k.one('[role="group"][aria-label="Exit case view"]')

/** Picks `text` in one of the filter row's dropdowns (the list answers a pointer-down, as in the other screen tests). */
async function choose(screen: Screen, label: string, text: string) {
  const trigger = screen.k.one(`button[role="combobox"][aria-label="${label}"]`)
  assert.ok(trigger, `the ${label} filter is in the row`)
  await screen.k.click(trigger)
  await screen.k.tick(10)
  const option = screen.k.all('[role="option"]').find((candidate) => textOf(candidate) === text)
  assert.ok(option, `${text} is offered by ${label}`)
  await screen.k.act(async () => { option.dispatchEvent(new screen.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
}

async function pressExport(screen: Screen) {
  const exportButton = screen.k.all('button').find((candidate) => /Export CSV|Preparing export/.test(textOf(candidate)))
  assert.ok(exportButton, 'the Export CSV button is drawn')
  await screen.k.click(exportButton)
  await screen.k.tick(150)
}

describe('Export CSV', () => {
  it('is enabled when the filters match cases', async () => {
    const screen = await openOffboarding({ total: 3 })

    assert.equal((button(screen, 'Export CSV') as HTMLButtonElement).disabled, false)
  })

  it('is switched off when they match none', async () => {
    const screen = await openOffboarding({ total: 0 })

    assert.equal((button(screen, 'Export CSV') as HTMLButtonElement).disabled, true)
    await screen.k.click(button(screen, 'Export CSV')!)
    await screen.k.tick(60)
    assert.equal(downloads!.downloads.length, 0, 'and a click makes no file')
  })

  it('exports EVERY page of the current filters at 200 a page, not just the ten on screen', async () => {
    const screen = await openOffboarding({ total: 450 })
    const before = bigPages(screen).length

    await pressExport(screen)

    const pages = bigPages(screen).slice(before)
    assert.deepEqual(pages.map((call) => call.query.get('page')), ['1', '2', '3'], '450 cases is three pages of 200')
    assert.equal(downloads!.downloads.length, 1, 'one file')
    const lines = (await downloads!.lastText()).split('\n')
    assert.equal(lines.length, 451, 'a header and 450 cases')
    assert.match(lines[0], /^Case ID,Employee Name,Employee ID,Department,Last Working Day,Exit Reason,Exit Type,Status,Owner,Updated On,Notice Date,Location$/)
    assert.match(lines[450], /^EC-2026-00450,Person 450,/)
  })

  it('names the file by the day and says what it did', async () => {
    const screen = await openOffboarding({ total: 12 })

    await pressExport(screen)

    assert.match(downloads!.downloads[0].name, /^exit_cases_\d{4}-\d{2}-\d{2}\.csv$/)
    assert.match(page(screen), /Exported 12 exit cases/)
  })

  it('asks for the cases the filters on screen show, in the same order', async () => {
    const screen = await openOffboarding({ total: 30 })
    await choose(screen, 'Status', 'Clearance')
    await screen.k.tick(80)
    const before = asked(screen).length

    await pressExport(screen)

    const exportCall = asked(screen).slice(before).find((call) => call.query.get('per_page') === '200')!
    assert.equal(exportCall.query.get('status'), 'Clearance', 'the status chosen above the list')
    assert.equal(exportCall.query.get('sort_by'), 'last_working_day')
    assert.equal(exportCall.query.get('sort_dir'), 'desc')
  })

  it('shows "Preparing export" and is switched off while it works, so a second click cannot start a second file', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    releases.push(release)
    const screen = await openOffboarding({
      total: 450,
      cases: async (call) => {
        if (call.query.get('per_page') === '200' && call.query.get('page') === '2') await held
        return undefined
      },
    })

    await pressExport(screen)
    const working = screen.k.all('button').find((candidate) => /Preparing export/.test(textOf(candidate))) as HTMLButtonElement | undefined
    assert.ok(working, 'the button says what it is doing')
    assert.equal(working.disabled, true)
    assert.equal(working.getAttribute('aria-busy'), 'true')
    await screen.k.click(working)
    assert.equal(bigPages(screen).filter((call) => call.query.get('page') === '1').length, 1, 'no second export started')

    release()
    await screen.k.tick(150)
    assert.equal(downloads!.downloads.length, 1)
    assert.ok(button(screen, 'Export CSV'), 'and the button is back')
    assert.match(page(screen), /Exported 450 exit cases/)
  })

  it('says it could not, and downloads nothing, when a page fails', async () => {
    const screen = await openOffboarding({
      total: 450,
      cases: (call) => (call.query.get('per_page') === '200' && call.query.get('page') === '2' ? failure(500, 'The server is down.') : undefined),
    })

    await pressExport(screen)

    assert.equal(downloads!.downloads.length, 0, 'no half-made file')
    assert.match(page(screen), /The export could not be completed\. Try again\./)
    assert.ok(button(screen, 'Export CSV'), 'and the button is back')
  })

  it('writes a name with a "#", a comma or a quote safely, and a cell that starts like a formula as plain text', async () => {
    const screen = await openOffboarding({
      total: 3,
      rowOf: (n) => exitCase(n, n === 1
        ? { employee: { name: 'Asha #2, "Patel"', id: 'E-1', initials: 'AP', title: 'T', manager: 'N/A', doj: '01 Jan 2020' } }
        : n === 2 ? { exitReason: '=HYPERLINK("http://x.invalid","click")' } : {}),
    })

    await pressExport(screen)

    const text = await downloads!.lastText()
    assert.ok(text.includes('"Asha #2, ""Patel"""'), text)
    assert.ok(text.includes(`"'=HYPERLINK(""http://x.invalid"",""click"")"`), 'the formula is shown, not run')
    assert.doesNotMatch(text, /(^|,)=/m)
  })
})

describe('the three views of the Exit Cases tab', () => {
  it('are a labelled switch (List, Board, History) with the pressed one said in words, not three icons', async () => {
    const screen = await openOffboarding()
    const group = switchOf(screen)

    assert.ok(group, 'the switch is labelled "Exit case view"')
    const buttons = Array.from(group.querySelectorAll('button'))
    assert.deepEqual(buttons.map((b) => textOf(b)), ['List', 'Board', 'History'])
    assert.deepEqual(buttons.map((b) => b.getAttribute('aria-pressed')), ['true', 'false', 'false'])

    await screen.k.click(buttons[1])
    await screen.k.tick(80)
    assert.deepEqual(Array.from(switchOf(screen)!.querySelectorAll('button')).map((b) => b.getAttribute('aria-pressed')), ['false', 'true', 'false'])
  })

  it('are drawn only under the Exit Cases tab', async () => {
    const screen = await openOffboarding()
    assert.ok(switchOf(screen))

    await screen.k.click(button(screen, 'Reports')!)
    await screen.k.tick(40)
    assert.equal(switchOf(screen), null, 'no switch where it changes nothing')

    await screen.k.click(button(screen, 'Exit Cases')!)
    await screen.k.tick(40)
    assert.ok(switchOf(screen), 'and it is back')
  })

  it('draw the list as before: ten to a page, with its own pagination', async () => {
    const screen = await openOffboarding({ total: 45 })

    assert.match(page(screen), /Showing 1 to 10 of 45 entries/)
    assert.equal(bigPages(screen).length, 0, 'the list never asks for 200')
    assert.equal(screen.k.all('tbody tr').length, 10)
  })

  it('load up to 200 cases for the Board, say how many of the matching ones they hold, and have no pagination', async () => {
    const screen = await openOffboarding({ total: 340 })

    await screen.k.click(button(screen, 'Board')!)
    await screen.k.tick(120)

    const call = bigPages(screen)[0]
    assert.equal(call.query.get('page'), '1')
    assert.equal(call.query.get('per_page'), '200')
    assert.equal(textOf(screen.k.one('[data-testid="exit-view-showing"]')), 'Showing 200 of 340 exit cases. Narrow the filters to see the rest.')
    assert.doesNotMatch(page(screen), /Showing 1 to \d+ of/, 'pagination is the list\'s only')
    assert.equal(screen.k.all('[draggable], tbody tr').length, 0)
    assert.match(page(screen), /Notice Period/, 'the board has its columns')
  })

  it('load the same cases for History, grouped by month, and say "Showing N of M" when all of them are in', async () => {
    const screen = await openOffboarding({ total: 3, rowOf: (n) => exitCase(n, { updatedOn: n === 1 ? '05 Nov 2026' : '20 Dec 2026' }) })

    await screen.k.click(button(screen, 'History')!)
    await screen.k.tick(120)

    assert.equal(bigPages(screen).length, 1)
    const text = page(screen)
    assert.match(text, /December 2026/)
    assert.match(text, /November 2026/)
    assert.match(text, /Person 2/)
    assert.equal(textOf(screen.k.one('[data-testid="exit-view-showing"]')), 'Showing 3 of 3 exit cases')
  })

  it('ask again with the filters, so the Board never shows a case the filters leave out', async () => {
    const screen = await openOffboarding({ total: 3 })
    await screen.k.click(button(screen, 'Board')!)
    await screen.k.tick(100)
    const before = bigPages(screen).length

    await choose(screen, 'Status', 'Closed')
    await screen.k.tick(150)

    const next = bigPages(screen).slice(before)
    assert.ok(next.length >= 1, 'asked again')
    assert.equal(next[next.length - 1].query.get('status'), 'Closed')
  })

  it('say they are loading while their cases come, not an empty board', async () => {
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    releases.push(release)
    const screen = await openOffboarding({ cases: async (call) => { if (call.query.get('per_page') === '200') await held; return undefined } })

    await screen.k.click(button(screen, 'Board')!)
    await screen.k.tick(60)

    const loading = screen.k.one('[role="status"]')
    assert.ok(loading && /Loading exit cases/.test(textOf(loading)))
    assert.equal(screen.k.one('[data-testid="exit-view-showing"]'), null, 'no count before the cases are in')
    assert.doesNotMatch(page(screen), /No cases/, 'and no empty columns')
    release()
    await screen.k.tick(120)
    assert.ok(screen.k.one('[data-testid="exit-view-showing"]'))
  })

  it('say what went wrong, with a way to try again, when their cases could not be loaded', async () => {
    let fails = true
    const screen = await openOffboarding({ cases: (call) => (call.query.get('per_page') === '200' && fails ? failure(500, 'The exit cases service is down.') : undefined) })

    await screen.k.click(button(screen, 'History')!)
    await screen.k.tick(120)

    const alert = screen.k.all('[role="alert"]').find((node) => textOf(node).includes('The exit cases service is down.'))
    assert.ok(alert, 'the failure is told')
    assert.equal(screen.k.one('[data-testid="exit-view-showing"]'), null)

    fails = false
    const retry = Array.from(alert.querySelectorAll('button'))[0]
    assert.ok(retry, 'with a way to try again')
    await screen.k.click(retry)
    await screen.k.tick(150)
    assert.ok(screen.k.one('[data-testid="exit-view-showing"]'), 'and the cases come')
  })

  it('say there is nothing, in words, when no case matches', async () => {
    const screen = await openOffboarding({ total: 0 })

    await screen.k.click(button(screen, 'History')!)
    await screen.k.tick(120)

    assert.match(page(screen), /No exit cases yet, so there is no history to show\./)
    assert.equal(textOf(screen.k.one('[data-testid="exit-view-showing"]')), 'Showing 0 of 0 exit cases')
  })
})

describe('?action=create-case (the dashboard\'s "Record an exit")', () => {
  it('opens the create form once and takes the key out of the address', async () => {
    const screen = await openOffboarding({ search: 'action=create-case' })
    await screen.k.tick(100)

    const dialog = screen.k.all('[role="dialog"]').find((node) => textOf(node).includes('Register an exit case'))
    assert.ok(dialog, 'the create form is open')
    assert.equal(screen.router.written.at(-1), PATH, 'the key is gone from the address')
    assert.equal(screen.router.written.filter((url) => url.includes('action=')).length, 0)
  })

  it('closes with Cancel and stays closed: the key is not read again', async () => {
    const screen = await openOffboarding({ search: 'action=create-case' })
    await screen.k.tick(100)
    const cancel = screen.k.all('[role="dialog"] button').find((b) => textOf(b) === 'Cancel')
    assert.ok(cancel, 'the form has a Cancel')
    await screen.k.click(cancel)
    await screen.k.tick(150)
    assert.equal(screen.k.all('[role="dialog"]').some((node) => textOf(node).includes('Register an exit case')), false, 'closed')
  })

  it('ignores a key it does not know: nothing opens and the address is left alone', async () => {
    const screen = await openOffboarding({ search: 'action=something-else' })
    await screen.k.tick(100)

    assert.equal(screen.k.all('[role="dialog"]').some((node) => textOf(node).includes('Register an exit case')), false)
    assert.deepEqual(screen.router.written, [])
  })

  it('opens nothing without a key', async () => {
    const screen = await openOffboarding()

    assert.equal(screen.k.all('[role="dialog"]').length, 0)
    assert.deepEqual(screen.router.written, [])
  })
})
