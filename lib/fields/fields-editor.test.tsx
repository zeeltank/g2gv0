import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, settle, textOf } from './dom-helpers'
import { open, rowsOf } from './editor-kit'
import { EMPLOYEE, LEAD } from './fake-client'

/**
 * The editor in a fake browser with a fake server: what it shows, and every interaction the plan names: add, change, hide and show again, move, offer, the
 * guard against losing work, the state with no rights, and the keyboard. The fixture world is the one in lib/fields/fake-client.ts: the employee has three
 * sections, five fields of its own (one of them for its branches too), one hidden field with 312 saved answers, and two the platform offers.
 */

describe('FieldsEditor: what it shows', () => {
  afterEach(disposeAll)

  it('says what it is for and for whom, picks the employee, and offers the screens of that record as tabs', async () => {
    const e = await open()
    const text = textOf(e.root())
    assert.match(text, /^Add your own questions to a form, such as Add employee For ABC School/)

    const picker = e.root().querySelector('select') as HTMLSelectElement
    assert.equal(picker.value, EMPLOYEE)
    assert.deepEqual(Array.from(picker.querySelectorAll('optgroup')).map((group) => group.label), ['Organisation', 'HRMS', 'Sales & Marketing'])
    assert.deepEqual(Array.from(picker.options).map((option) => option.text), ['Employee', 'Leave request', 'Lead', 'Contact'])

    const tabs = e.k.all('[role="tab"]')
    assert.deepEqual(tabs.map(textOf), ['Add employee', 'Edit employee'])
    assert.deepEqual(tabs.map((tab) => tab.getAttribute('aria-selected')), ['true', 'false'])
    assert.equal(e.k.one('[role="tablist"]')?.getAttribute('aria-label'), 'Screens of Employee')
    assert.deepEqual(e.client.callsTo('getForm')[0].args, [EMPLOYEE, 'create'])
  })

  it('shows each section of the form with its own fields in place, and only the section a field lands in', async () => {
    const e = await open()
    assert.deepEqual(Array.from(e.root().querySelectorAll('h2')).map(textOf), ['Personal details', 'Employment', 'Additional details', 'Offered by the platform'])
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Emergency contact number', 'Blood group'])
    assert.deepEqual(rowsOf(e, 'Employment'), ['Union member since'])
    assert.deepEqual(rowsOf(e, 'Additional details'), ['Languages spoken'])
  })

  it('draws two of the form’s own fields next to the custom ones, greyed, and one line for the rest: not a skeleton of the whole form', async () => {
    const e = await open()
    const built = e.root().querySelector('ul[aria-label="Built in to Personal details"]') as HTMLElement
    assert.deepEqual(Array.from(built.querySelectorAll('li')).map(textOf), ['and 2 more built in', 'Gender Built in', 'Marital status Built in'])
    assert.ok(!textOf(e.root()).includes('Full name'), 'the others are not drawn')
    assert.ok(e.root().textContent?.includes('4 built-in fields'), 'the phone-width line')
    assert.equal(e.root().querySelector('ul[aria-label="Built in to Additional details"]'), null, 'a section with none has no list')
    for (const item of Array.from(built.querySelectorAll('li')).slice(1)) {
      assert.ok(item.className.includes('text-muted-foreground'), 'greyed')
      assert.equal(item.querySelector('button, a, input'), null, 'not something to click')
    }
  })

  it('puts a type icon on every row, and a chip only on what is unusual about the field', async () => {
    const e = await open()
    const row = (name: string) => must(Array.from(e.root().querySelectorAll('ol > li')).find((item) => textOf(item).startsWith(name)), name)
    const must = <T,>(value: T | undefined, what: string): T => {
      assert.ok(value, what)
      return value as T
    }

    for (const li of Array.from(e.root().querySelectorAll('ol > li'))) {
      assert.equal(li.querySelectorAll(':scope > button svg[aria-hidden="true"]').length, 1, 'one icon, hidden from a screen reader')
    }
    const chips = (name: string) => Array.from(row(name).querySelectorAll('.rounded-full')).map(textOf)
    assert.deepEqual(chips('Emergency contact number'), [], 'no chip when nothing is unusual')
    assert.deepEqual(chips('Blood group'), ['Required'])
    assert.deepEqual(chips('Union member since'), ['Sensitive', 'Branches'])
  })

  it('names a field’s type in plain words under its name', async () => {
    const e = await open()
    const second = (name: string) => textOf(Array.from(e.root().querySelectorAll('ol > li')).find((item) => textOf(item).startsWith(name))?.querySelectorAll('button:first-child span span')[1])
    assert.equal(second('Emergency contact number'), 'Phone number')
    assert.equal(second('Blood group'), 'Pick one')
    assert.equal(second('Languages spoken'), 'Pick several')
    assert.equal(second('Union member since'), 'Date')
  })

  it('never shows a table name, a key or a section key: people meet Employee, Add employee and Personal details', async () => {
    const e = await open()
    // What a person can read or hear: the text, and the names and hints set on elements. Option values and ids are not shown to anyone.
    const seen = [textOf(e.root()), ...Array.from(e.root().querySelectorAll('[aria-label], [title], [placeholder]')).flatMap((element) => ['aria-label', 'title', 'placeholder'].map((name) => element.getAttribute(name) ?? ''))].join(' | ')
    for (const hidden of ['tbluser', 'tblleave_request', 'crm_leads', 'emergency_contact_number', 'blood_group', 'personal ', 'sort_order']) {
      assert.ok(!seen.includes(hidden), `the page shows "${hidden}"`)
    }
  })

  it('shows the screens of another record when it is chosen, and opens on the first one', async () => {
    const e = await open()
    await choose(e.k, e.root().querySelector('select') as Element, 'tblleave_request')
    await settle(e.k, 4)
    assert.deepEqual(e.k.all('[role="tab"]').map(textOf), ['Add leave request', 'Edit leave request'])
    assert.deepEqual(e.client.callsTo('getForm').at(-1)?.args, ['tblleave_request', 'create'])
    assert.deepEqual(Array.from(e.root().querySelectorAll('h2')).map(textOf), ['Leave details'])
    assert.match(textOf(e.root()), /Nothing added to this form yet\./)
    assert.equal(e.root().querySelectorAll('ol').length, 0, 'no list of fields for a form with none')
  })

  it('opens on the record and screen a link names, and on the employee when the link names nothing it knows', async () => {
    const named = await open({ props: { initialEntity: LEAD, initialSurface: 'edit' } })
    assert.deepEqual(named.client.callsTo('getForm')[0].args, [LEAD, 'edit'])
    assert.deepEqual(named.k.all('[role="tab"]').map((tab) => tab.getAttribute('aria-selected')), ['false', 'true'])
    await disposeAll()

    const unknown = await open({ props: { initialEntity: 'nonsense', initialSurface: 'nonsense' } })
    assert.deepEqual(unknown.client.callsTo('getForm')[0].args, [EMPLOYEE, 'create'])
  })
})
