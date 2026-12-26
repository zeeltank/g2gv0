import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { moreFilterActive, moreFilterCount, type MoreFilterField } from '../../components/shared/dashboard/dashboard-filters'

/**
 * THE FILTER ROW (round 2, 25 Dec 2026): `DashboardFilters` grew a search box, one "More filters (n)" button and a trailing slot, so every Talent screen can use one design.
 * What it did before (a label above each dropdown, Clear only while filtered) is pinned in dashboard-kit.test.tsx and is not repeated here.
 */

afterEach(disposeAll)

const noop = () => undefined

const MORE: MoreFilterField[] = [
  { type: 'select', key: 'grade', label: 'Grade', value: 'all', options: [{ label: 'G2', value: 'G2' }], onChange: noop },
  { type: 'date', key: 'from', label: 'Due from', value: '', onChange: noop },
  { type: 'number', key: 'min', label: 'Rating from', value: '', onChange: noop },
  { type: 'toggle', key: 'overdue', label: 'Overdue only', value: false, onChange: noop },
]

describe('filter row - the rule for "this field is on"', () => {
  it('a dropdown is on when it is not "all", a date or number when it is filled, a switch when it is true', () => {
    assert.equal(moreFilterCount(MORE), 0)
    const on: MoreFilterField[] = [
      { ...MORE[0], value: 'G2' } as MoreFilterField,
      { ...MORE[1], value: '2026-12-01' } as MoreFilterField,
      { ...MORE[2], value: '  ' } as MoreFilterField,
      { ...MORE[3], value: true } as MoreFilterField,
    ]
    assert.deepEqual(on.map(moreFilterActive), [true, true, false, true])
    assert.equal(moreFilterCount(on), 3)
  })
})

describe('filter row - search, dropdowns, more filters, clear, trailing', () => {
  it('draws the search box first, then the labelled dropdowns, and sends the search once typing pauses', async () => {
    const k = await kit()
    const { DashboardFilters } = await import('../../components/shared/dashboard')
    const sent: string[] = []
    await k.render(k.h(DashboardFilters, {
      fields: [{ key: 'dept', label: 'Department', value: 'all', options: [{ label: 'Sales', value: 'Sales' }], onChange: noop }],
      onReset: noop,
      canReset: false,
      search: { value: '', onSearch: (q: string) => { sent.push(q) }, placeholder: 'Search candidates', label: 'Search candidates', delay: 30 },
    }))
    const input = k.one('input[type="search"]') as HTMLInputElement
    assert.equal(input.getAttribute('aria-label'), 'Search candidates')
    assert.equal(input.getAttribute('placeholder'), 'Search candidates')
    assert.ok(k.one('button[aria-label="Department"]'))
    const group = k.one('[role="group"][aria-label="Filters"]')!
    const kids = Array.from(group.querySelectorAll('input[type="search"], button[aria-label="Department"]'))
    assert.equal(kids[0], input, 'the search box comes before the dropdowns')

    await k.act(async () => {
      Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!.call(input, 'asha')
      input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
    await k.tick(200)
    assert.deepEqual(sent, ['asha'])
  })

  it('draws no "More filters" button when there are no extra fields, and Clear only while something is filtered', async () => {
    const k = await kit()
    const { DashboardFilters } = await import('../../components/shared/dashboard')
    await k.render(k.h(DashboardFilters, { fields: [], onReset: noop, canReset: false }))
    assert.equal(k.withText('More filters'), null)
    assert.equal(k.withText('Clear filters'), null)

    await k.render(k.h(DashboardFilters, { fields: [], onReset: noop, canReset: false, more: [] }))
    assert.equal(k.withText('More filters'), null, 'an empty list of extra fields draws no button')
  })

  it('the More filters button says how many of its fields are on, in words a screen reader reads', async () => {
    const k = await kit()
    const { DashboardFilters } = await import('../../components/shared/dashboard')
    await k.render(k.h(DashboardFilters, { fields: [], onReset: noop, canReset: false, more: MORE }))
    assert.ok(k.one('button[aria-label="More filters"]'), 'none on: just "More filters"')
    assert.equal(k.one('button[aria-label="More filters"]')?.textContent?.trim(), 'More filters')

    const on = MORE.map((field) => (field.type === 'toggle' ? { ...field, value: true } : field.type === 'date' ? { ...field, value: '2026-12-01' } : field)) as MoreFilterField[]
    await k.render(k.h(DashboardFilters, { fields: [], onReset: noop, canReset: true, more: on }))
    const button = k.one('button[aria-label="More filters, 2 applied"]')
    assert.ok(button, 'two of the four fields are on')
    assert.match(button!.textContent ?? '', /More filters\s*2/)
  })

  it('opens the popover with every extra field named, and each change reaches the screen', async () => {
    const k = await kit()
    const { DashboardFilters } = await import('../../components/shared/dashboard')
    const got: Record<string, unknown> = {}
    const more: MoreFilterField[] = [
      { type: 'select', key: 'grade', label: 'Grade', value: 'all', options: [{ label: 'G2', value: 'G2' }], onChange: (v) => { got.grade = v } },
      { type: 'date', key: 'from', label: 'Due from', value: '', onChange: (v) => { got.from = v } },
      { type: 'number', key: 'min', label: 'Rating from', value: '', onChange: (v) => { got.min = v } },
      { type: 'toggle', key: 'overdue', label: 'Overdue only', value: false, onChange: (v) => { got.overdue = v } },
    ]
    await k.render(k.h(DashboardFilters, { fields: [], onReset: noop, canReset: false, more }))
    await k.click(k.one('button[aria-label="More filters"]')!)
    await k.tick(20)

    const dialog = k.one('[aria-label="More filters"][role="dialog"]')
    assert.ok(dialog, 'the popover is open')
    for (const name of ['Grade', 'Due from', 'Rating from', 'Overdue only']) assert.ok(k.withText(name, 'label'), `${name} has a visible label`)

    const setValue = (el: HTMLInputElement | HTMLSelectElement, value: string, proto: unknown) => k.act(async () => {
      Object.getOwnPropertyDescriptor(proto as object, 'value')!.set!.call(el, value)
      el.dispatchEvent(new k.w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    })
    const select = dialog!.querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(select.options).map((o) => o.textContent), ['All', 'G2'])
    await setValue(select, 'G2', k.w.HTMLSelectElement.prototype)
    await setValue(dialog!.querySelector('input[type="date"]') as HTMLInputElement, '2026-12-05', k.w.HTMLInputElement.prototype)
    await setValue(dialog!.querySelector('input[type="number"]') as HTMLInputElement, '3.5', k.w.HTMLInputElement.prototype)
    await k.click(dialog!.querySelector('input[type="checkbox"]')!)
    assert.deepEqual(got, { grade: 'G2', from: '2026-12-05', min: '3.5', overdue: true })
  })

  it('shows Clear filters when asked, calls onReset, and puts the trailing slot at the right end', async () => {
    const k = await kit()
    const { DashboardFilters } = await import('../../components/shared/dashboard')
    let cleared = 0
    await k.render(k.h(DashboardFilters, {
      fields: [], onReset: () => { cleared += 1 }, canReset: true,
      trailing: k.h('button', { type: 'button', 'data-testid': 'view' }, 'Board'),
    }))
    await k.click(k.withText('Clear filters')!)
    assert.equal(cleared, 1)
    const group = k.one('[role="group"][aria-label="Filters"]')!
    const last = group.lastElementChild as HTMLElement
    assert.ok(last.querySelector('[data-testid="view"]'), 'the trailing slot is the last thing in the row')
    assert.match(last.className, /ml-auto/)
  })
})
