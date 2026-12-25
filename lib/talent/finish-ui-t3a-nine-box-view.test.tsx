/**
 * THE 9-BOX SCREEN (25 Dec 2026, Talent UI rework, track T3a): the real grid mounted in the fake browser, only `fetch` replaced.
 *
 * Pinned: the sentence above the matrix; a card for each of the nine boxes (a section named by its box, a count, up to six people as buttons that say who, both numbers and the box, then
 * "+N more"); the legend; the people who cannot be placed in two groups by reason; a real table of the nine counts for assistive technology; the Department / Center / Role filters (the
 * center by its id, from the organisation's centers); "Rating from: Selected cycle" asking the server for that cycle; and the sheet that opens only on a click - a box (its people, a CSV)
 * and a person (the rule that put them there) - and closes with Escape.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>

let active: { restore: () => void } | null = null
let restoreDownload: (() => void) | null = null

afterEach(async () => {
  restoreDownload?.()
  restoreDownload = null
  active?.restore()
  active = null
  await disposeAll()
})

const BANDS = { performance: { low: 2.5, medium: 3.5 }, capability: { low: 2.5, medium: 3.5 } }

let id = 100
const placed = (name: string, box: string, performance: number, capability: number, extra: Record<string, unknown> = {}) => ({
  user_id: id++, name, performance, capability, box, competencies_required: 4,
  department_id: null, department: null, jobrole: null, center_id: null, center: null, ...extra,
})
const unplaced = (name: string, competencies_required: number, performance = 4) => ({
  user_id: id++, name, performance, capability: null, box: null, competencies_required,
  department_id: null, department: null, jobrole: null, center_id: null, center: null,
})

const CENTERS = [{ id: 7, name: 'Adajan', status: 1 }, { id: 8, name: 'Bopal', status: 1 }]

async function openGrid(employees: Array<Record<string, unknown>>, props: Record<string, unknown> = {}, opts: { centers?: unknown[]; note?: string } = {}) {
  const asked: Array<string | null> = []
  const screen = await screenKit({
    pathname: '/module/talent-management/performance-reviews-and-appraisals',
    respond: (call: Call) => {
      if (call.path.endsWith('/competency/nine-box')) {
        asked.push(call.query.get('cycle_id'))
        return {
          status: 1,
          data: {
            employees, grid: {}, unplaced: employees.filter((e) => e.box === null).length, placed: employees.filter((e) => e.box !== null).length, bands: BANDS,
            ...(opts.note ? { note: opts.note } : {}),
          },
        }
      }
      if (call.path.endsWith('/org-locations')) return { status: 1, data: opts.centers ?? CENTERS }
      return undefined
    },
  })
  active = screen
  const { NineBoxGrid } = await import('../../components/domain/talent/performance/nine-box-grid')
  await screen.mount(screen.k.h(NineBoxGrid, props as never), 60)
  await settle(screen.k, 6)
  return { screen, k: screen.k, asked }
}

const section = (k: Kit, box: string) => k.one(`section[data-box="${box}"]`) as HTMLElement
const buttonNamed = (k: Kit, scope: ParentNode, name: string | RegExp) =>
  Array.from(scope.querySelectorAll('button')).find((candidate) => {
    const label = candidate.getAttribute('aria-label') ?? textOf(candidate)
    return typeof name === 'string' ? label === name : name.test(label)
  }) as HTMLElement | undefined

/** Chooses an option of one of the product's selects. */
async function choose(k: Kit, label: string, option: string) {
  const trigger = k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === label)
  assert.ok(trigger, `the "${label}" filter is drawn`)
  await k.click(trigger)
  await settle(k, 4)
  const found = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
  assert.ok(found, `${option} is offered: ${k.all('[role="option"]').map((candidate) => textOf(candidate)).join(' | ')}`)
  await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await settle(k, 8, 30)
}

describe('the matrix', () => {
  const crowd = [
    ...Array.from({ length: 8 }, (_, index) => placed(`Star ${index + 1}`, 'high:high', 4.2, 3.8)),
    placed('Core Carl', 'medium:medium', 3, 3),
    placed('Low Lena', 'low:low', 2, 1.5),
    unplaced('Meera Shah', 0),
    unplaced('Ravi Iyer', 0),
    unplaced('Dev Patel', 3),
  ]

  it('opens with the sentence first: how many are placed, how many are Stars, who needs attention, and why some cannot be placed', async () => {
    const { k } = await openGrid(crowd)
    assert.equal(
      textOf(k.one('[data-testid="nine-box-summary"]')),
      '10 of 13 rated people are placed; 8 are Stars; 1 needs attention; 3 cannot be placed yet because 2 have no competencies set for their role and 1 has none assessed.',
    )
  })

  it('draws nine boxes, each a section named by its box, with plain-word axes in the server\'s bands', async () => {
    const { k } = await openGrid(crowd)
    assert.equal(k.all('section[data-box]').length, 9)
    for (const section of k.all('section[data-box]')) {
      const labelId = section.getAttribute('aria-labelledby')
      assert.ok(labelId && k.one(`[id="${labelId}"]`), 'every box is named')
    }
    const text = k.bodyText()
    for (const words of ['High capability', 'Medium capability', 'Low capability', 'Low performance', 'Medium performance', 'High performance', 'under 2.5', '2.5 to under 3.5', '3.5 and above']) {
      assert.ok(text.includes(words), `the axes say "${words}"`)
    }
    assert.equal(textOf(section(k, 'high:high').querySelector('h4')).includes('Star'), true)
    assert.equal(textOf(section(k, 'low:low').querySelector('h4')).includes('Needs attention'), true)
  })

  it('shows six people of a crowded box as buttons that say who, both numbers and the box, then "+2 more"', async () => {
    const { k } = await openGrid(crowd)
    const star = section(k, 'high:high')
    const people = Array.from(star.querySelectorAll('button')).filter((candidate) => (candidate.getAttribute('aria-label') ?? '').includes('performance'))
    assert.equal(people.length, 6)
    assert.equal(people[0].getAttribute('aria-label'), 'Star 1, performance 4.2, capability 3.8, Star')
    assert.ok(buttonNamed(k, star, '+2 more'), 'the rest is counted, and opens the list')
    assert.equal(textOf(section(k, 'medium:medium')).includes('Core Carl'), true)
  })

  it('says "Nobody" in an empty box, and fills a box by how many it holds (one hue)', async () => {
    const { k } = await openGrid(crowd)
    assert.match(textOf(section(k, 'high:low')), /Nobody/)
    const style = (box: string) => section(k, box).getAttribute('style') ?? ''
    assert.match(style('high:high'), /color-mix\(in srgb, var\(--primary\) 16%, transparent\)/, 'the fullest box is the strongest')
    assert.match(style('low:low'), /color-mix\(in srgb, var\(--primary\) 6%, transparent\)/, 'one person of the fullest box\'s eight: 4 + 12 / 8 = 5.5, rounded up')
    assert.equal(style('high:low'), '', 'an empty box has no fill')
    assert.ok(section(k, 'high:high').className.includes('border-primary'), 'the Star box carries the accent border')
  })

  it('explains the colours in words, and has a real table of the nine counts for assistive technology', async () => {
    const { k } = await openGrid(crowd)
    assert.match(k.bodyText(), /A darker box holds more people\./)
    const table = k.one('.sr-only table')
    assert.ok(table, 'the nine counts are a table')
    const cells = Array.from(table.querySelectorAll('td')).map((cell) => textOf(cell))
    assert.equal(cells.length, 10, 'nine boxes and the people who are not placed')
    assert.ok(cells.includes('Star: 8') && cells.includes('Core: 1') && cells.includes('Needs attention: 1') && cells.includes('High potential: 0'))
    assert.equal(cells[cells.length - 1], '3')
  })

  it('lists the people who cannot be placed in two groups by reason, with their counts', async () => {
    const { k } = await openGrid(crowd)
    const text = k.bodyText()
    assert.match(text, /3 employees cannot be placed/)
    assert.match(text, /No competencies mapped to the role \(2\)/)
    assert.match(text, /Mapped, none assessed \(1\)/)
    const lines = k.all('li').map((item) => textOf(item))
    assert.deepEqual(lines, [
      'Meera Shah — performance 4, no competencies set for their role',
      'Ravi Iyer — performance 4, no competencies set for their role',
      'Dev Patel — performance 4, no competency assessed',
    ])
  })

  it('shows twelve of a long list and the rest on "Show all"', async () => {
    const many = Array.from({ length: 15 }, (_, index) => unplaced(`Person ${String(index + 1).padStart(2, '0')}`, 3))
    const { k } = await openGrid(many)
    assert.equal(k.all('li').length, 12)
    const showAll = buttonNamed(k, k.one('section[aria-labelledby]') as HTMLElement, 'Show all 15') ?? k.withText('Show all 15')
    assert.ok(showAll, 'the rest is one click away')
    await k.click(showAll!)
    await settle(k, 3)
    assert.equal(k.all('li').length, 15)
    assert.ok(k.withText('Show fewer'))
  })

  it('says why there is no grid when the server says so, in its own words', async () => {
    const { k } = await openGrid([], {}, { note: 'No rated performance reviews in this organisation, so there is no grid to draw.' })
    assert.match(k.bodyText(), /No grid to draw yet/)
    assert.match(k.bodyText(), /No rated performance reviews in this organisation, so there is no grid to draw\./)
  })

  it('never prints the word null or undefined', async () => {
    const { k } = await openGrid(crowd)
    assert.doesNotMatch(k.bodyText(), /\bnull\b|\bundefined\b|NaN/)
  })
})

describe('the sheet', () => {
  const crowd = [
    placed('Asha Rao', 'high:high', 4.2, 3.8, { jobrole: 'Accountant', department_id: 3, department: 'Accounts', center_id: 7, center: 'Adajan' }),
    placed('Bela Shah', 'high:high', 3.9, 3.6, { jobrole: 'Analyst', department_id: 3, department: 'Accounts', center_id: 8, center: 'Bopal' }),
    unplaced('Dev Patel', 3),
  ]

  it('stays shut until somebody clicks: no dialog on the first look', async () => {
    const { k } = await openGrid(crowd)
    assert.equal(k.all('[role="dialog"]').length, 0)
  })

  it('opens a box on a click with its people as a table and a CSV button, and closes with Escape', async () => {
    const { k } = await openGrid(crowd)
    await k.click(buttonNamed(k, section(k, 'high:high'), /^Star, 2 people/)!)
    await settle(k, 6)
    const dialog = k.one('[role="dialog"]')
    assert.ok(dialog, 'the sheet opened')
    const text = textOf(dialog)
    assert.match(text, /Star/)
    assert.match(text, /2 people: performance 3\.5 or more, capability 3\.5 or more\./)
    const rows = Array.from(dialog.querySelectorAll('tbody tr')).map((row) => textOf(row))
    assert.equal(rows.length, 2)
    assert.match(rows[0], /Asha Rao Accountant Accounts 4\.2 3\.8/)
    assert.ok(buttonNamed(k, dialog, 'Download CSV'), 'the list can be taken away')

    await k.press('Escape')
    await settle(k, 6)
    assert.equal(k.all('[role="dialog"]').length, 0, 'Escape closes it')
  })

  it('gives the box\'s people as a CSV file whose cells cannot run as formulas', async () => {
    const files: Blob[] = []
    const { k } = await openGrid([
      placed('=SUM(A1)', 'high:high', 4, 3.8),
      placed('Asha Rao', 'high:high', 4.2, 3.8, { jobrole: 'Accountant', department: 'Accounts', center: 'Adajan' }),
    ])
    const realCreate = URL.createObjectURL
    const realRevoke = URL.revokeObjectURL
    URL.createObjectURL = ((blob: Blob) => { files.push(blob); return 'blob:test' }) as typeof URL.createObjectURL
    URL.revokeObjectURL = (() => undefined) as typeof URL.revokeObjectURL
    restoreDownload = () => { URL.createObjectURL = realCreate; URL.revokeObjectURL = realRevoke }

    await k.click(buttonNamed(k, section(k, 'high:high'), /^Star, 2 people/)!)
    await settle(k, 6)
    await k.click(buttonNamed(k, k.one('[role="dialog"]')!, 'Download CSV')!)
    await settle(k, 3)

    assert.equal(files.length, 1)
    const lines = (await files[0].text()).split('\n')
    assert.equal(lines[0], 'Name,Role,Department,Center,Performance,Capability,Box')
    assert.equal(lines.length, 3)
    assert.ok(lines.some((line) => line.startsWith("'=SUM(A1)")), `the formula is neutralised: ${lines.join(' | ')}`)
    assert.ok(lines.includes('Asha Rao,Accountant,Accounts,Adajan,4.2,3.8,Star'))
  })

  it('opens a person on a click with their two numbers and the rule that put them in their box', async () => {
    const { k } = await openGrid(crowd)
    await k.click(buttonNamed(k, section(k, 'high:high'), 'Asha Rao, performance 4.2, capability 3.8, Star')!)
    await settle(k, 6)
    const dialog = k.one('[role="dialog"]')!
    assert.equal(textOf(dialog.querySelector('[data-testid="nine-box-why"]')), 'Placed in Star: performance 4.2 is high (3.5 or more), capability 3.8 is high (3.5 or more).')
    const text = textOf(dialog)
    assert.match(text, /Accountant - Accounts - Adajan/)
    assert.match(text, /Performance 4\.2 high \(3\.5 or more\)/)
    assert.match(text, /Capability 3\.8 high \(3\.5 or more\)/)
    assert.match(text, /4 competencies are set for this role\./)
  })

  it('opens a person who cannot be placed from the list and says why, without a capability', async () => {
    const { k } = await openGrid(crowd)
    await k.click(buttonNamed(k, k.one('li')!, 'Dev Patel')!)
    await settle(k, 6)
    const dialog = k.one('[role="dialog"]')!
    assert.match(textOf(dialog.querySelector('[data-testid="nine-box-why"]')), /^Not placed: none of the 3 competencies of this person's role has been assessed/)
    assert.match(textOf(dialog), /Capability Not assessed/)
  })

  it('goes from a box to a person and back, and "Open review" hands the person over and closes the sheet', async () => {
    const opened: Array<Record<string, unknown>> = []
    const { k } = await openGrid(crowd, { onOpenReview: (person: Record<string, unknown>) => { opened.push(person) } })
    await k.click(buttonNamed(k, section(k, 'high:high'), /^Star, 2 people/)!)
    await settle(k, 6)
    await k.click(buttonNamed(k, k.one('[role="dialog"]')!, 'Bela Shah')!)
    await settle(k, 6)
    const dialog = k.one('[role="dialog"]')!
    assert.ok(buttonNamed(k, dialog, 'Back to Star'), 'back to the box it came from')
    await k.click(buttonNamed(k, dialog, 'Back to Star')!)
    await settle(k, 6)
    assert.match(textOf(k.one('[role="dialog"]')), /2 people: performance/)

    await k.click(buttonNamed(k, k.one('[role="dialog"]')!, 'Asha Rao')!)
    await settle(k, 6)
    await k.click(buttonNamed(k, k.one('[role="dialog"]')!, 'Open review')!)
    await settle(k, 6)
    assert.deepEqual(opened, [{ userId: crowd[0].user_id, name: 'Asha Rao', cycleId: null }])
    assert.equal(k.all('[role="dialog"]').length, 0, 'the sheet gave way to the review')
  })

  it('gives focus back to the person or box that opened the sheet, when it closes', async () => {
    const { k } = await openGrid(crowd)
    // A plain boolean on purpose: a failed assert.equal on two DOM nodes would try to print both.
    const hasFocus = (node: Element | null | undefined) => Boolean(node) && k.w.document.activeElement === node

    const chip = buttonNamed(k, section(k, 'high:high'), 'Asha Rao, performance 4.2, capability 3.8, Star')!
    await k.click(chip)
    await settle(k, 6)
    await k.press('Escape')
    await settle(k, 8, 20)
    assert.equal(k.all('[role="dialog"]').length, 0)
    assert.ok(hasFocus(chip), 'back on the person who was clicked')

    const box = buttonNamed(k, section(k, 'high:high'), /^Star, 2 people/)!
    await k.click(box)
    await settle(k, 6)
    await k.press('Escape')
    await settle(k, 8, 20)
    assert.ok(hasFocus(box), 'back on the box that was clicked')
  })

  it('offers no Open review button when the screen cannot open one', async () => {
    const { k } = await openGrid(crowd)
    await k.click(buttonNamed(k, section(k, 'high:high'), 'Asha Rao, performance 4.2, capability 3.8, Star')!)
    await settle(k, 6)
    assert.equal(buttonNamed(k, k.one('[role="dialog"]')!, 'Open review'), undefined)
  })
})

describe('the filters and where the rating is read from', () => {
  const crowd = [
    placed('Asha Rao', 'high:high', 4.2, 3.8, { jobrole: 'Accountant', department_id: 3, department: 'Accounts', center_id: 7, center: 'Adajan' }),
    placed('Bela Shah', 'medium:medium', 3, 3, { jobrole: 'Analyst', department_id: 3, department: 'Accounts', center_id: 8, center: 'Bopal' }),
    placed('Cara Dey', 'low:low', 2, 1.5, { jobrole: 'Executive', department_id: 4, department: 'Sales', center_id: 7, center: 'Adajan' }),
  ]

  it('narrows the grid by department, and says so in the sentence', async () => {
    const { k } = await openGrid(crowd)
    await choose(k, 'Department', 'Sales')
    assert.equal(k.all('section[data-box]').length, 9, 'the nine boxes stay')
    assert.equal(textOf(k.one('[data-testid="nine-box-summary"]')), 'In this view, 1 of 1 rated person is placed; 1 needs attention.')
    assert.match(textOf(section(k, 'low:low')), /Cara Dey/)
    assert.doesNotMatch(textOf(section(k, 'high:high')), /Asha Rao/)
    const clear = k.withText('Clear filters')
    assert.ok(clear, 'a filter that is on can be cleared')
    await k.click(clear!)
    await settle(k, 4)
    assert.match(textOf(k.one('[data-testid="nine-box-summary"]')), /^3 of 3 rated people are placed/)
  })

  it('offers the organisation\'s centers and filters by the center\'s id', async () => {
    const { screen, k } = await openGrid(crowd)
    assert.equal(screen.to('/org-locations')[0].query.get('status'), '1', 'only the active centers are asked for')
    await choose(k, 'Center', 'Bopal')
    assert.equal(textOf(k.one('[data-testid="nine-box-summary"]')), 'In this view, 1 of 1 rated person is placed.')
    assert.match(textOf(section(k, 'medium:medium')), /Bela Shah/)
  })

  it('switches the Center filter off, with the reason, when the organisation has no centers', async () => {
    const { k } = await openGrid(crowd, {}, { centers: [] })
    const center = k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Center') as HTMLButtonElement
    assert.equal(center.disabled, true)
    assert.match(k.one('[title*="No centers are set up"]')?.getAttribute('title') ?? '', /Add them under Organization Setup > Centers/)
  })

  it('filters by role', async () => {
    const { k } = await openGrid(crowd)
    await choose(k, 'Role', 'Analyst')
    assert.equal(textOf(k.one('[data-testid="nine-box-summary"]')), 'In this view, 1 of 1 rated person is placed.')
  })

  it('reads the latest rating by default and the selected cycle\'s when asked', async () => {
    const { k, asked } = await openGrid(crowd, { cycleId: '3', cycleName: 'FY2026 Mid-Year Review' })
    assert.deepEqual(asked, [null], 'no cycle: the latest rated review of everybody')
    const pressed = (label: string) => k.all('button').find((candidate) => textOf(candidate) === label)?.getAttribute('aria-pressed')
    assert.equal(pressed('Latest rating'), 'true')
    assert.equal(pressed('Selected cycle'), 'false')

    await k.click(k.withText('Selected cycle')!)
    await settle(k, 8)
    assert.deepEqual(asked, [null, '3'], 'the cycle that is selected in the header')
    assert.equal(pressed('Selected cycle'), 'true')
    assert.match(k.bodyText(), /Rating from: FY2026 Mid-Year Review/)

    await k.click(k.withText('Latest rating')!)
    await settle(k, 8)
    assert.deepEqual(asked, [null, '3', null])
  })

  it('offers no "Rating from" choice when no cycle is selected', async () => {
    const { k } = await openGrid(crowd)
    assert.equal(k.withText('Selected cycle'), null)
  })
})
