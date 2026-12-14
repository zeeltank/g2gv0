/**
 * The permissions matrix: what the search box shows and counts, what stays true of the numbers and the column checkboxes while it is on, how the
 * modules open and close, and what read-only mode disables.
 *
 * Elements are compared with assert.ok(a === b), never assert.equal(a, b): a failing equal on two jsdom nodes tries to print both object graphs and
 * runs the whole test process out of memory instead of reporting the failure.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { applyAction } from '../role-permissions'
import { absent, treeFixture, typeInto } from './fixtures'

afterEach(disposeAll)

async function mount(props: Record<string, unknown> = {}) {
  const k = await kit()
  const { RolePermissionsMatrix } = await import('../../components/domain/organization/role-permissions-matrix')
  const spies = { toggleAction: mock.fn(), toggleNodeAll: mock.fn(), toggleModuleColumn: mock.fn() }
  const element = (extra: Record<string, unknown> = {}) =>
    k.h(RolePermissionsMatrix, {
      modules: treeFixture(),
      animateKey: 0,
      onToggleAction: spies.toggleAction,
      onToggleNodeAll: spies.toggleNodeAll,
      onToggleModuleColumn: spies.toggleModuleColumn,
      ...props,
      ...extra,
    })
  await k.render(element())

  const trigger = (label: string) => k.all('button').find((button) => button.querySelector('h3')?.textContent === label)!
  const box = (label: string) => k.one(`input[aria-label="${label}"]`) as HTMLInputElement | null
  const search = () => k.one('input[aria-label="Search screens"]') as HTMLInputElement
  const moduleNames = () => k.all('h3').map((heading) => heading.textContent)
  const checkboxes = () => k.all('input[type="checkbox"]') as HTMLInputElement[]
  const rowLabels = () => k.all('tbody tr').map((row) => row.querySelector('td')?.textContent?.replace(/[├└]|Module/g, '').trim())
  const quickSelects = () => k.all('button').filter((button) => /^(Select|Deselect) All$/.test(button.textContent ?? ''))
  return { k, spies, element, trigger, box, search, moduleNames, checkboxes, rowLabels, quickSelects }
}

describe('the modules', () => {
  it('start closed, as they always have, each saying how much of it is granted', async () => {
    const { k, moduleNames, checkboxes } = await mount()
    assert.deepEqual(moduleNames(), ['People', 'Sales', 'Attendance Analytics', 'Signals'])
    assert.equal(checkboxes().length, 0, 'nothing is drawn inside a closed module')
    assert.match(k.bodyText(), /3 of 6 screens granted/)
    assert.match(k.bodyText(), /0 of 2 screens granted/)
    assert.match(k.bodyText(), /0 of 1 screens granted/)
    assert.match(k.bodyText(), /0 of 6 screens granted/, 'Signals: the menu, the screen under it and the four under that')
  })

  it('open on a click, with every row and the same labels on every checkbox as before', async () => {
    const { k, trigger, box, checkboxes, rowLabels } = await mount()
    await k.click(trigger('People'))

    assert.deepEqual(rowLabels(), ['People', 'Attendance', 'Daily register', 'Monthly report', 'Leave', 'Apply for leave', 'Approve leave'])
    assert.equal(checkboxes().length, 7 * 6 + 6, 'six actions on seven rows, and a column checkbox for each action')
    assert.equal(box('View on Attendance')?.checked, true)
    assert.equal(box('View on Leave')?.checked, false)
    assert.ok(box('Add on Daily register'))
    assert.ok(box('Dashboard on People'))
    assert.ok(box('Mobile on Approve leave'))
    assert.ok(box('View for every screen in People'))
    assert.ok(box('Delete for every screen in People'))
  })

  it('stay open when the tree is replaced by an edit or a save, because the open ones are kept outside it', async () => {
    const { k, trigger, element, box } = await mount()
    await k.click(trigger('People'))
    assert.equal(box('View on Leave')?.checked, false)

    await k.render(element({ modules: applyAction(treeFixture(), '5', 'view', true), animateKey: 1 }))
    assert.equal(box('View on Leave')?.checked, true, 'the new tree is shown')
    assert.ok(box('View on Attendance'), 'and People is still open')
  })

  it('close on a second click', async () => {
    const { k, trigger, checkboxes } = await mount()
    await k.click(trigger('Sales'))
    assert.ok(checkboxes().length > 0)
    await k.click(trigger('Sales'))
    assert.equal(checkboxes().length, 0)
  })

  it('says so when the organisation has no menus, and offers no search', async () => {
    const { k, search } = await mount({ modules: [] })
    assert.match(k.bodyText(), /No menus are configured for this organization\./)
    absent(search())
  })
})

describe('the toggles', () => {
  it('report what was ticked, on which row, to whoever owns the tree', async () => {
    const { k, spies, trigger, box, quickSelects } = await mount()
    await k.click(trigger('People'))

    await k.click(box('View on Leave')!)
    assert.deepEqual(spies.toggleAction.mock.calls.map((call) => call.arguments), [['5', 'view', true]])

    await k.click(box('Edit on Attendance')!)
    assert.deepEqual(spies.toggleAction.mock.calls.at(-1)?.arguments, ['2', 'edit', true])

    await k.click(box('View for every screen in People')!)
    assert.deepEqual(spies.toggleModuleColumn.mock.calls.map((call) => call.arguments), [['1', 'view', true]])

    await k.click(quickSelects()[0])
    assert.deepEqual(spies.toggleNodeAll.mock.calls.map((call) => call.arguments), [['1', true]], 'the People row, which is not fully selected')
  })
})

describe('the search box', () => {
  it('filters rows by label whatever the case, opens what it finds, and hides the rest', async () => {
    const { k, search, moduleNames, rowLabels, box } = await mount()
    await typeInto(k, search(), 'DAILY')

    assert.deepEqual(moduleNames(), ['People'], 'Sales and Attendance Analytics have nothing that matches')
    assert.deepEqual(rowLabels(), ['People', 'Attendance', 'Daily register'], 'the match, and the menu and module it sits in')
    assert.ok(box('View on Daily register'), 'opened without a click')
    absent(box('View on Monthly report'))
    absent(box('View on Leave'))
  })

  it('says how many screens match, in the singular too', async () => {
    const { k, search } = await mount()
    assert.doesNotMatch(k.bodyText(), /match/, 'nothing is said before anything is typed')

    await typeInto(k, search(), 'daily')
    assert.match(k.bodyText(), /2 screens match/, 'Attendance and Daily register')

    await typeInto(k, search(), 'heatmap')
    assert.match(k.bodyText(), /1 screen matches/)
    assert.doesNotMatch(k.bodyText(), /1 screens match/)
  })

  it('shows a module whose own label matches, with all of its screens', async () => {
    const { k, search, moduleNames, rowLabels } = await mount()
    await typeInto(k, search(), 'attendance')

    assert.deepEqual(moduleNames(), ['People', 'Attendance Analytics'])
    assert.deepEqual(rowLabels(), ['People', 'Attendance', 'Daily register', 'Monthly report', 'Attendance Analytics', 'Heatmap'])
    assert.match(k.bodyText(), /4 screens match/, 'Attendance, its two screens, and Heatmap')
  })

  it('keeps every module\'s own count and its column checkboxes for the whole module, however little of it the search shows', async () => {
    const { k, search, trigger, box } = await mount()
    await typeInto(k, search(), 'attendance')

    assert.match(trigger('People').textContent ?? '', /3 of 6 screens granted/, 'not "3 of 3": Leave is still part of People')

    await typeInto(k, search(), 'daily')
    assert.match(trigger('People').textContent ?? '', /3 of 6 screens granted/, 'with only Attendance and Daily register left on show, which hold 2 of the 3: still the whole module')
    assert.equal(
      box('View for every screen in People')?.checked,
      false,
      'every row on screen has View, but the column speaks for the module, and Leave has none',
    )
  })

  it('says "No screen matches" when nothing does, and goes back to the list when cleared', async () => {
    const { k, search, moduleNames, checkboxes } = await mount()
    await typeInto(k, search(), 'payroll')

    assert.match(k.bodyText(), /No screen matches/)
    assert.deepEqual(moduleNames(), [])
    assert.equal(checkboxes().length, 0)

    await k.click(k.withText('Clear search')!)
    assert.equal(search().value, '')
    assert.deepEqual(moduleNames(), ['People', 'Sales', 'Attendance Analytics', 'Signals'])
    assert.doesNotMatch(k.bodyText(), /No screen matches/)
  })

  it('ignores a query of only spaces', async () => {
    const { k, search, moduleNames } = await mount()
    await typeInto(k, search(), '   ')
    assert.deepEqual(moduleNames(), ['People', 'Sales', 'Attendance Analytics', 'Signals'])
    assert.doesNotMatch(k.bodyText(), /match/)
  })

  it('puts the modules back as they were when it is cleared', async () => {
    const { k, search, trigger, box } = await mount()
    await k.click(trigger('Sales'))
    assert.ok(box('View on Lead inbox'))

    await typeInto(k, search(), 'daily')
    assert.ok(box('View on Daily register'), 'the search is showing People')
    absent(box('View on Lead inbox'), 'and has put Sales away')

    await typeInto(k, search(), '')
    assert.ok(box('View on Lead inbox'), 'Sales is open again, as it was before the search')
    absent(box('View on Daily register'), 'and People is closed again, as it was')
  })

  it('lets a found module be closed, until the words change', async () => {
    const { k, search, trigger, box } = await mount()
    await typeInto(k, search(), 'attend')
    assert.ok(box('View on Daily register') && box('View on Heatmap'))

    await k.click(trigger('People'))
    absent(box('View on Daily register'), 'People was closed by hand')
    assert.ok(box('View on Heatmap'), 'the other one was not')

    await typeInto(k, search(), 'attendance')
    assert.ok(box('View on Daily register'), 'a new search opens what it finds')
  })

  it('does not change the tree when it filters it', async () => {
    const modules = treeFixture()
    const snapshot = JSON.stringify(modules)
    const { k, search } = await mount({ modules })
    await typeInto(k, search(), 'daily')
    assert.equal(JSON.stringify(modules), snapshot)
  })
})

describe('read-only mode', () => {
  it('disables every checkbox and every quick-select button, but not opening or searching', async () => {
    const { k, spies, trigger, search, checkboxes, quickSelects } = await mount({ readOnly: true })
    await k.click(trigger('People'))

    assert.ok(checkboxes().length > 0)
    assert.ok(checkboxes().every((input) => input.disabled), 'every checkbox, the column ones too')
    assert.ok(quickSelects().length > 0)
    assert.ok(quickSelects().every((button) => (button as HTMLButtonElement).disabled))
    assert.equal((trigger('People') as HTMLButtonElement).disabled, false, 'a module can still be opened to be read')
    assert.equal(search().disabled, false, 'and searched')

    // jsdom hands a synthetic click to a disabled checkbox, which a browser does not, so for the checkboxes it is the `disabled` attribute above that is
    // asserted; React itself drops a click on a disabled button, so for those the click is.
    await k.click(quickSelects()[0])
    assert.equal(spies.toggleNodeAll.mock.callCount(), 0)
  })

  it('is off by default: nothing is disabled', async () => {
    const { k, trigger, checkboxes, quickSelects } = await mount()
    await k.click(trigger('People'))
    assert.ok(checkboxes().every((input) => !input.disabled))
    assert.ok(quickSelects().every((button) => !(button as HTMLButtonElement).disabled))
  })

  it('still disables the rows a search is showing', async () => {
    const { k, search, checkboxes } = await mount({ readOnly: true })
    await typeInto(k, search(), 'daily')
    assert.ok(checkboxes().length > 0 && checkboxes().every((input) => input.disabled))
  })
})

describe('rows below the third level', () => {
  const labelOf = (row: Element) => row.querySelector('td > div') as HTMLElement
  const textOf = (row: Element, text: string) => Array.from(row.querySelectorAll('span')).find((span) => span.textContent === text) as HTMLElement

  it('draws a four-level branch, each level indented one step further than the last, with the same connector below the first', async () => {
    const { k, trigger, rowLabels, checkboxes } = await mount()
    await k.click(trigger('Signals'))

    assert.deepEqual(rowLabels(), ['Signals', 'Market intelligence', 'Signal engine', 'Signal inbox', 'Ingestion engine', 'Product portfolio', 'Sales kit'])
    const rows = k.all('tbody tr')
    assert.deepEqual(rows.map((row) => labelOf(row).style.paddingLeft), ['0px', '20px', '40px', '60px', '60px', '60px', '60px'])
    assert.deepEqual(
      rows.map((row) => labelOf(row).querySelector('[aria-hidden]')?.textContent ?? ''),
      ['', '├', '└', '└', '└', '└', '└'],
      'the connector of a screen is the same however deep it is',
    )
    assert.equal(checkboxes().length, 7 * 6 + 6, 'a row of checkboxes for each, and the column ones')
  })

  it('styles a screen four levels down like the one above it, not like a module or a menu', async () => {
    const { k, trigger } = await mount()
    await k.click(trigger('Signals'))
    const rows = k.all('tbody tr')
    const classOf = (index: number, text: string) => textOf(rows[index], text).className

    assert.match(classOf(1, 'Market intelligence'), /text-foreground/, 'a menu')
    assert.match(classOf(2, 'Signal engine'), /text-muted-foreground/, 'a screen')
    assert.match(classOf(6, 'Sales kit'), /text-muted-foreground/, 'a screen four levels down, as the one above')
    assert.doesNotMatch(classOf(6, 'Sales kit'), /\btext-foreground\b/)
  })

  it('counts them in the module\'s own header', async () => {
    const asIs = await mount()
    assert.match(asIs.trigger('Signals').textContent ?? '', /0 of 6 screens granted/)
    await disposeAll()

    const granted = await mount({ modules: applyAction(treeFixture(), '33', 'view', true) })
    assert.match(granted.trigger('Signals').textContent ?? '', /3 of 6 screens granted/, 'the menu, the screen, and the one ticked')
  })

  it('reports a tick, a column tick and a quick-select on a deep row by that row\'s own id', async () => {
    const { k, spies, trigger, box, rowLabels, quickSelects } = await mount()
    await k.click(trigger('Signals'))

    await k.click(box('View on Sales kit')!)
    await k.click(box('Edit on Signal inbox')!)
    assert.deepEqual(spies.toggleAction.mock.calls.map((call) => call.arguments), [['36', 'view', true], ['33', 'edit', true]])

    await k.click(box('View for every screen in Signals')!)
    assert.deepEqual(spies.toggleModuleColumn.mock.calls.map((call) => call.arguments), [['30', 'view', true]])

    const salesKit = rowLabels().indexOf('Sales kit')
    await k.click(quickSelects()[salesKit])
    assert.deepEqual(spies.toggleNodeAll.mock.calls.map((call) => call.arguments), [['36', true]])
  })

  it('finds a label on the fourth level, opens its module, and shows only the way down to it', async () => {
    const { k, search, moduleNames, rowLabels, box } = await mount()
    await typeInto(k, search(), 'sales kit')

    assert.deepEqual(moduleNames(), ['Signals'])
    assert.deepEqual(rowLabels(), ['Signals', 'Market intelligence', 'Signal engine', 'Sales kit'])
    assert.ok(box('View on Sales kit'), 'opened without a click')
    absent(box('View on Signal inbox'))
    assert.match(k.bodyText(), /3 screens match/, 'the menu, the screen, and the match')
  })
})
