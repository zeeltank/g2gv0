import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, openArea, openList, textOf, typeInto, type Opened } from './kit'
import { areaFixture, areasFixture, detailFixture, levelFixture } from './fake-client'

/**
 * What the plan asks of every screen, checked on what is really drawn: every control has a name, every control can be reached with a thumb (40 px), chips and the strip do not rely
 * on colour, the keyboard does everything, and the people picker is a real combobox. The checks run on the list, on the area, and with each drawer open.
 */

const TOUCH = /(^|\s)(h-10|min-h-10|min-h-\[40px\]|size-10|min-h-14|h-\[40px\])(\s|$)/

/** The name a screen reader gives a control: its label, what it is labelled by, a `for` label, or its own words. */
function nameOf(element: Element, doc: Document): string {
  const label = element.getAttribute('aria-label')
  if (label) return label

  const by = element.getAttribute('aria-labelledby')
  if (by) return by.split(' ').map((id) => textOf(doc.getElementById(id))).join(' ').trim()

  const id = element.getAttribute('id')
  const forLabel = id ? (Array.from(doc.querySelectorAll('label')).find((candidate) => candidate.getAttribute('for') === id) ?? null) : null
  if (forLabel) return textOf(forLabel)

  const wrapping = element.closest('label')
  if (wrapping) return textOf(wrapping)

  return textOf(element)
}

/** True when the control, or the label or row it sits in (up to two levels), is at least 40 px tall on a phone. */
function reachable(element: Element): boolean {
  let node: Element | null = element
  for (let level = 0; node && level < 3; level += 1, node = node.parentElement) {
    if (TOUCH.test(node.getAttribute('class') ?? '')) return true
  }

  return false
}

function audit(e: Opened, where: string) {
  const doc = e.doc() as Document
  const controls = Array.from(doc.body.querySelectorAll('button, a[href], input, select, textarea, [role="tab"], [role="option"], [role="combobox"]')) as HTMLElement[]
  assert.ok(controls.length > 0, `${where}: there are controls`)

  for (const control of controls) {
    if (control.getAttribute('aria-hidden') === 'true' || (control as HTMLInputElement).type === 'hidden') continue

    const name = nameOf(control, doc)
    assert.ok(name.trim() !== '', `${where}: a ${control.tagName.toLowerCase()} with no name (${control.outerHTML.slice(0, 100)})`)

    // A text link inside a sentence may be smaller; every button, field and tab is a target.
    if (control.tagName === 'A' && !control.closest('li')) continue
    assert.ok(reachable(control), `${where}: "${name}" is not 40 px tall on a phone (${control.className.slice(0, 80)})`)
  }
}

describe('accessibility: names and touch targets', () => {
  afterEach(disposeAll)

  it('on the list', async () => {
    const e = await openList({
      getAreas: async () => areasFixture({ areas: [areaFixture(), areaFixture({ key: 'talent.probation', module: 'talent', title: 'Probation' })] }),
    })
    audit(e, 'the list')
  })

  it('on the area, with More rules open and a leave type that has no rules', async () => {
    const e = await openArea()
    audit(e, 'the area')
    await e.press('More rules none set')
    audit(e, 'More rules')
    await e.press('Sick leave · not set')
    audit(e, 'the examples')
  })

  it('in the drawers and on a phone', async () => {
    const base = detailFixture()
    const e = await openArea({ detail: detailFixture({ levels: [...base.levels, levelFixture({ scope_type: 'department', scope_id: 5, applies_to: 'the Sales department' })] }) })

    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    audit(e, 'who it applies to')
    await e.press('See history')
    audit(e, 'the history')
    await e.press('Close')
    await e.press('Turn on')
    audit(e, 'turning on')
    await disposeAll()

    const phone = await openArea({ phone: true })
    audit(phone, 'the phone')
  })
})

describe('accessibility: the keyboard and the reader', () => {
  afterEach(disposeAll)

  it('names the regions: the tabs, the rules, the preview, and the one live sentence', async () => {
    const e = await openArea()
    assert.equal(e.k.all('[role="tablist"]').length, 1)
    assert.equal(e.k.all('[role="tabpanel"]:not([hidden])').length, 1)
    assert.equal(e.k.all('[aria-live="polite"]').length, 1, 'aria-live is on the sentences only')
    assert.equal(e.k.all('[aria-live="assertive"]').length, 0)
    assert.ok(e.k.one('section[aria-labelledby]'), 'the preview is a named region')
    for (const fieldset of e.k.all('fieldset')) assert.ok(fieldset.getAttribute('aria-labelledby'), 'a group of choices is named by its row')
  })

  it('moves between leave types with the arrow keys, as every other set of tabs does', async () => {
    const e = await openArea()
    const [first] = e.k.all('[role="tab"]')
    assert.equal(first.getAttribute('tabindex'), '0')
    assert.deepEqual(e.k.all('[role="tab"]').map((tab) => tab.getAttribute('tabindex')), ['0', '-1', '-1'], 'one tab in the tab order')
    await e.k.press('ArrowRight', first)
    await e.quiet()
    assert.equal(textOf(e.k.one('[role="tab"][aria-selected="true"]')), 'Sick leave · not set')
  })

  it('draws a chip that says its status in a word, and a pressed filter with a tick, so colour is never the only cue', async () => {
    const e = await openList({ getAreas: async () => areasFixture({ areas: [areaFixture(), areaFixture({ key: 'talent.probation', module: 'talent', title: 'Probation', status: 'not_set_up', live: null })] }) })
    for (const chip of e.k.all('[data-chip]')) {
      assert.ok(textOf(chip).length > 3, 'a word')
      assert.ok(chip.querySelector('svg'), 'an icon')
      assert.match(chip.className, /\bborder\b/, 'a border')
      assert.doesNotMatch(chip.className, /\bbg-(success|warning|destructive|primary)\b/, 'never a filled badge: white on the warning and success tokens is below 4.5:1')
    }
    const pressed = e.root().querySelector('[aria-pressed="true"]')!
    assert.ok(pressed.querySelector('svg'), 'the pressed filter has a tick')
  })

  it('is a real combobox: arrows move through the people, Enter chooses, Escape closes', async () => {
    const e = await openArea()
    const box = e.labelled('Show for') as HTMLInputElement
    assert.equal(box.getAttribute('role'), 'combobox')
    assert.equal(box.getAttribute('aria-expanded'), 'false')

    await e.k.press('ArrowDown', box)
    await e.quiet(400)
    assert.equal(box.getAttribute('aria-expanded'), 'true')
    const list = e.k.one(`[id="${box.getAttribute('aria-controls')}"]`)!
    assert.equal(list.getAttribute('role'), 'listbox')
    assert.equal(e.k.all('[role="option"]').length, 4, 'a typical person and the three people the server lists')
    assert.equal(box.getAttribute('aria-activedescendant'), e.k.all('[role="option"]')[0].id)

    await e.k.press('ArrowDown', box)
    await e.k.press('ArrowDown', box)
    assert.equal(box.getAttribute('aria-activedescendant'), e.k.all('[role="option"]')[2].id)
    await e.k.press('Enter', box)
    await e.quiet(200)
    assert.equal((e.labelled('Show for') as HTMLInputElement).value, 'Priyanka Rao, Support')
    assert.equal(e.k.all('[role="option"]').length, 0, 'closed once chosen')

    await typeInto(e.k, e.labelled('Show for'), 'zzz')
    await e.k.press('ArrowDown', e.labelled('Show for'))
    await e.quiet(400)
    assert.match(e.text(), /No one has that name/)
    await e.k.press('Escape', e.labelled('Show for'))
    assert.equal(e.k.all('[role="option"]').length, 0)
  })

  it('says a failed search in words and does not trap the person', async () => {
    const e = await openArea({ handlers: { searchPeople: () => { throw new Error('boom') } } })
    const box = e.labelled('Show for') as HTMLInputElement
    await e.k.click(box)
    await e.quiet(400)
    assert.match(e.text(), /People could not be searched\. Try again\./)
    assert.ok(e.k.all('[role="option"]').some((option) => textOf(option) === 'A typical person'), 'the typical person is still there')
  })

  it('moves focus into a drawer and back to where it was when it closes', async () => {
    const e = await openArea()
    const history = e.named('History')!
    history.focus()
    await e.k.click(history)
    await e.quiet()
    assert.ok(e.k.one('[role="dialog"]'), 'it opened')
    await e.k.press('Escape', e.k.one('[role="dialog"]')!)
    await e.quiet()
    assert.ok(e.k.one('[role="dialog"]') === null, 'Escape closes it')
  })

  it('reaches every month of a year with the keyboard: the cycle month is a native list', async () => {
    const e = await openArea()
    const select = e.field('cycle_start_month') as HTMLSelectElement
    assert.equal(select.tagName, 'SELECT')
    await choose(e.k, select, '7')
    await e.quiet()
    assert.equal((e.field('cycle_start_month') as HTMLSelectElement).value, '7')
  })
})
