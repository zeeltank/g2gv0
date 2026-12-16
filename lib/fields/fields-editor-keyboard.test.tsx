import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from './dom-helpers'
import { open, type Editor } from './editor-kit'
import { EMPLOYEE } from './fake-client'

/**
 * The editor from the keyboard: the tabs by arrow keys, the order Tab reaches things in, that nothing needs a mouse, and that nothing steals the order with a
 * positive tab index. (Escape, focus returning to where the panel opened from, and Save moving focus to its line are with the panel's tests.)
 */

/** What Tab reaches, in the order of the page, named the way a person would hear it. */
function tabStops(e: Editor, scope: ParentNode): string[] {
  return (Array.from(scope.querySelectorAll('input, select, textarea, button, a[href], [tabindex]')) as HTMLElement[])
    .filter((element) => element.tabIndex >= 0 && !(element as HTMLInputElement).disabled && !element.closest('[hidden]') && !element.classList.contains('sr-only'))
    .map((element) => {
      if (element.getAttribute('role') === 'tabpanel') return 'the open screen'
      const own = element.getAttribute('aria-label')
      if (own) return own
      const tied = element.id ? e.k.w.document.querySelector(`label[for="${element.id}"]`) : null
      return textOf(tied ?? element)
    })
}

describe('FieldsEditor: the keyboard', () => {
  afterEach(disposeAll)

  it('moves between the screens of a record with the arrow keys, Home and End, and opens the one it lands on', async () => {
    const e = await open()
    const [add, edit] = e.k.all('[role="tab"]')
    const selected = () => e.k.all('[role="tab"]').map((tab) => tab.getAttribute('aria-selected'))

    await e.k.press('ArrowRight', add)
    await settle(e.k, 6)
    assert.deepEqual(selected(), ['false', 'true'])
    assert.deepEqual(e.client.callsTo('getForm').at(-1)?.args, [EMPLOYEE, 'edit'])
    assert.ok(e.k.w.document.activeElement === e.k.all('[role="tab"]')[1], 'focus follows')

    await e.k.press('ArrowRight', edit)
    await settle(e.k, 6)
    assert.deepEqual(selected(), ['true', 'false'], 'and wraps round')

    await e.k.press('End', e.k.all('[role="tab"]')[0])
    await settle(e.k, 6)
    assert.deepEqual(selected(), ['false', 'true'])
    await e.k.press('Home', e.k.all('[role="tab"]')[1])
    await settle(e.k, 6)
    assert.deepEqual(selected(), ['true', 'false'])
  })

  it('puts only the open tab in the tab order, and ties each tab to the screen it opens', async () => {
    const e = await open()
    const tabs = e.k.all('[role="tab"]')
    assert.deepEqual(tabs.map((tab) => tab.tabIndex), [0, -1])
    const panel = e.k.one('[role="tabpanel"]') as HTMLElement
    assert.equal(tabs[0].getAttribute('aria-controls'), panel.id)
    assert.equal(panel.getAttribute('aria-labelledby'), tabs[0].id)
  })

  it('reads in the order of the page: the record, the screens, then each section with its fields, their Up and Down, and the slot to add another', async () => {
    const e = await open()
    const stops = tabStops(e, e.root())
    assert.deepEqual(stops.slice(0, 13), [
      'Record',
      'Add employee',
      'the open screen',
      'Emergency contact number Phone number',
      'Move "Emergency contact number" up',
      'Move "Emergency contact number" down',
      'Blood group Pick one',
      'Move "Blood group" up',
      'Move "Blood group" down',
      'Add field to Personal details',
      'Union member since Date',
      'Move "Union member since" up',
      'Move "Union member since" down',
    ])
    assert.ok(stops.indexOf('Add field to Personal details') < stops.indexOf('Add field to Employment'), 'sections in the order of the form')
    assert.ok(stops.indexOf('Add field to Additional details') < stops.indexOf('Hidden (1)'), 'then the hidden ones')
    assert.ok(stops.indexOf('Hidden (1)') < stops.findIndex((name) => name.startsWith('Use "Passport number"')), 'then what the platform offers')
  })

  it('has nothing that needs a mouse: every action is a native button, link or box, and none is a div that listens for a click', async () => {
    const e = await open()
    await e.press('Hidden (1)')
    const clickable = Array.from(e.root().querySelectorAll('[onclick], [role="button"]'))
    assert.deepEqual(clickable, [])
    for (const control of Array.from(e.root().querySelectorAll('li button, section button')) as HTMLElement[]) {
      assert.equal(control.tagName, 'BUTTON')
      assert.equal(control.getAttribute('type'), 'button', `${textOf(control)} must not submit anything`)
    }
  })

  it('never takes the order into its own hands with a positive tab index, on the page or in the panel', async () => {
    const e = await open()
    await e.press('Add field to Personal details')
    for (const element of Array.from(e.k.w.document.querySelectorAll('[tabindex]')) as HTMLElement[]) {
      assert.ok(Number(element.getAttribute('tabindex')) <= 0, `${element.tagName} tabindex=${element.getAttribute('tabindex')}`)
    }
  })

  it('shows what has focus: every control that can be reached has a visible focus ring', async () => {
    const e = await open()
    await e.press('Add field to Personal details')
    const lacking: string[] = []
    for (const control of Array.from(e.k.w.document.querySelectorAll('button, a[href], select, textarea, input:not([type="radio"]):not([type="hidden"])')) as HTMLElement[]) {
      if (control.classList.contains('sr-only') || control.closest('[hidden]')) continue
      const classes = control.getAttribute('class') ?? ''
      // The house controls carry their own ring (`focus-visible:ring-…`); a plain element this feature draws must add one.
      if (!/focus(?:-visible)?:(?:ring|border|outline)|has-\[:focus-visible\]/.test(classes) && !/focus-visible/.test(classes)) lacking.push(`${control.tagName} ${textOf(control).slice(0, 30)} :: ${classes.slice(0, 80)}`)
    }
    assert.deepEqual(lacking, [])
  })
})
