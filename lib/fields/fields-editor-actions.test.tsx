import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { PlatformApiError } from './client'
import { settle, textOf } from './dom-helpers'
import { open, openRow, rowOf, rowsOf, type Editor } from './editor-kit'
import { createFakeFieldsClient, employeeRowsFixture, EMPLOYEE, LEAD } from './fake-client'

/**
 * The editor's actions that need no panel: a page that pins one module, moving a field, hidden fields, what the platform offers, the person who can only look,
 * and what it does when the server does not answer.
 */

/** The fixture catalogue with the employee reduced to its Add screen. */
function oneScreen() {
  return [
    {
      key: 'organization',
      label: 'Organisation',
      entities: [{ key: EMPLOYEE, label: 'Employee', surfaces: [{ key: 'create' as const, label: 'Add employee' }], sections: [{ key: 'personal', label: 'Personal details' }] }],
    },
  ]
}

/** The line that says something to a screen reader only: moves and switches. */
const heard = (e: Editor) => textOf(e.root().querySelector('p[role="status"].sr-only:not([tabindex])'))

describe('FieldsEditor: a page that pins one module', () => {
  afterEach(disposeAll)

  it('lists only that module’s records, without the module name over them, and opens on the first', async () => {
    const e = await open({ props: { moduleKey: 'crm' } })
    const picker = e.root().querySelector('select') as HTMLSelectElement
    assert.equal(picker.querySelectorAll('optgroup').length, 0)
    assert.deepEqual(Array.from(picker.options).map((option) => option.text), ['Lead', 'Contact'])
    assert.deepEqual(e.client.callsTo('getForm')[0].args, [LEAD, 'create'])
    assert.deepEqual(e.k.all('[role="tab"]').map(textOf), ['Add lead', 'Edit lead'])
  })

  it('leaves the list out when the module has one record: there is nothing to choose', async () => {
    const e = await open({ props: { moduleKey: 'hrms' } })
    assert.equal(e.root().querySelector('select'), null)
    assert.deepEqual(e.k.all('[role="tab"]').map(textOf), ['Add leave request', 'Edit leave request'])
  })

  it('says forms in the module cannot have custom fields yet, in the module’s own name, when the catalogue has none for it', async () => {
    const named = await open({ props: { moduleKey: 'talent', moduleLabel: 'Talent' } })
    assert.equal(textOf(named.root()), 'Forms in Talent cannot have custom fields yet.')
    assert.equal(named.client.callsTo('getForm').length, 0)
    await disposeAll()
    const unnamed = await open({ props: { moduleKey: 'talent' } })
    assert.equal(textOf(unnamed.root()), 'Forms in this module cannot have custom fields yet.')
  })

  it('says nothing can have custom fields yet when the catalogue has no records at all', async () => {
    const e = await open({ catalogue: { modules: [] } })
    assert.equal(textOf(e.root()), 'Nothing can have custom fields yet.')
  })

  it('shows no tabs, only the screen, when a record has one screen', async () => {
    const e = await open({ catalogue: { modules: oneScreen() } })
    assert.equal(e.k.one('[role="tablist"]'), null)
    assert.equal(e.client.callsTo('getForm')[0].args[1], 'create')
    assert.ok(e.root().querySelector('h2'))
  })
})

describe('FieldsEditor: moving a field', () => {
  afterEach(disposeAll)

  const buttonsOf = (e: Editor, name: string) => {
    const row = rowOf(e, name)
    return { up: e.must(e.named(`Move "${name}" up`, row), `Up of ${name}`), down: e.must(e.named(`Move "${name}" down`, row), `Down of ${name}`) }
  }

  it('gives each of their own fields an Up and a Down button of 32 pixels, named for the field', async () => {
    const e = await open()
    for (const name of ['Emergency contact number', 'Blood group', 'Union member since', 'Languages spoken']) {
      const { up, down } = buttonsOf(e, name)
      for (const button of [up, down]) {
        assert.equal(button.tagName, 'BUTTON')
        assert.equal(button.getAttribute('type'), 'button')
        assert.ok(button.className.includes('size-8'), `${name}: ${button.className}`)
        assert.ok(!button.className.includes('size-6') && !button.className.includes('size-7'), 'not a small one')
      }
    }
  })

  it('says a field cannot move past the end of its section, and stays where it is to be reached', async () => {
    const e = await open()
    const first = buttonsOf(e, 'Emergency contact number')
    const last = buttonsOf(e, 'Blood group')
    assert.equal(first.up.getAttribute('aria-disabled'), 'true')
    assert.equal(first.down.hasAttribute('aria-disabled'), false)
    assert.equal(last.up.hasAttribute('aria-disabled'), false)
    assert.equal(last.down.getAttribute('aria-disabled'), 'true')
    assert.equal(first.up.hasAttribute('disabled'), false, 'a disabled button would drop focus')
    const alone = buttonsOf(e, 'Languages spoken')
    assert.equal(alone.up.getAttribute('aria-disabled'), 'true')
    assert.equal(alone.down.getAttribute('aria-disabled'), 'true')

    await e.k.click(first.up)
    await settle(e.k, 3)
    assert.equal(e.client.callsTo('moveField').length, 0, 'nothing was asked of the server')
  })

  it('moves a field up, shows the new order, and says where it went', async () => {
    const e = await open()
    await e.k.click(buttonsOf(e, 'Blood group').up)
    await settle(e.k, 6)

    assert.deepEqual(e.client.callsTo('moveField')[0].args, [12, 'up'])
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Blood group', 'Emergency contact number'])
    assert.equal(heard(e), '"Blood group" moved up. It is now 1 of 2.')
    assert.equal(buttonsOf(e, 'Blood group').up.getAttribute('aria-disabled'), 'true', 'now first, and its button is still there')
  })

  it('moves a field down', async () => {
    const e = await open()
    await e.k.click(buttonsOf(e, 'Emergency contact number').down)
    await settle(e.k, 6)
    assert.deepEqual(e.client.callsTo('moveField')[0].args, [11, 'down'])
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Blood group', 'Emergency contact number'])
    assert.equal(heard(e), '"Emergency contact number" moved down. It is now 2 of 2.')
  })

  it('says so in a sentence when the move fails, and leaves the list as it was', async () => {
    const e = await open()
    e.client.failNext('moveField', new PlatformApiError('Only an administrator can reorder fields.', 403))
    await e.k.click(buttonsOf(e, 'Blood group').up)
    await settle(e.k, 6)
    assert.match(textOf(e.root().querySelector('[role="alert"]')), /That did not work Only an administrator can reorder fields\./)
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Emergency contact number', 'Blood group'])
  })

  it('has no Up or Down on a field that is not theirs to move', async () => {
    const rows = employeeRowsFixture().map((row) => (row.id === 14 ? { ...row, can_edit: false } : row))
    const e = await open({ rows })
    assert.equal(e.named('Move "Union member since" up'), null)
    assert.equal(e.named('Move "Union member since" down'), null)
    assert.ok(e.named('Move "Blood group" up'))
  })
})

describe('FieldsEditor: hidden fields', () => {
  afterEach(disposeAll)

  it('keeps hidden fields out of the way behind a count, and shows them when asked', async () => {
    const e = await open()
    const toggle = e.must(e.named('Hidden (1)'), 'the toggle')
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    const region = e.root().querySelector(`[id="${toggle.getAttribute('aria-controls')}"]`) as HTMLElement
    assert.equal(region.hasAttribute('hidden'), true)

    await e.k.click(toggle)
    assert.equal(toggle.getAttribute('aria-expanded'), 'true')
    assert.equal(region.hasAttribute('hidden'), false)
    assert.match(textOf(region), /Hidden fields show on no form\. The answers already saved are kept\./)
    const row = rowOf(e, 'Old badge number')
    assert.ok(region.contains(row))
    assert.deepEqual(Array.from(row.querySelectorAll('.rounded-full')).map(textOf), ['Hidden'])
    assert.match(textOf(row), /Short text · 312 saved answers/)
  })

  it('has no toggle when nothing is hidden', async () => {
    const e = await open({ rows: employeeRowsFixture().filter((row) => row.state !== 'hidden') })
    assert.equal(e.root().querySelector('[aria-controls][aria-expanded]'), null)
  })

  it('shows a hidden field again, says so, and puts it back in its section', async () => {
    const e = await open()
    await e.press('Hidden (1)')
    await e.press('Show "Old badge number" again')

    assert.deepEqual(e.client.callsTo('showField')[0].args, [15])
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Emergency contact number', 'Blood group', 'Old badge number'])
    assert.equal(e.named('Hidden (1)'), null, 'nothing left hidden, so no toggle')
    assert.equal(textOf(e.saidOnPage()), '"Old badge number" shows again on Add employee and Edit employee.')
    await settle(e.k, 4, 30)
    assert.ok(e.k.w.document.activeElement === e.saidOnPage(), 'focus is on the line that says so, because the button it was on is gone')
  })

  it('has no Show again for a person who may not change fields', async () => {
    const e = await open({ catalogue: { can_manage: false } })
    await e.press('Hidden (1)')
    assert.equal(e.named('Show "Old badge number" again'), null)
  })

  it('forgets what it said about the last thing done once the person starts on something else', async () => {
    const e = await open()
    await e.press('Hidden (1)')
    await e.press('Show "Old badge number" again')
    assert.ok(textOf(e.saidOnPage()).length > 0, 'it said something')

    await e.press('Edit employee')
    assert.equal(textOf(e.saidOnPage()), '', 'a screen later it is no longer news')
  })
})

describe('FieldsEditor: offered by the platform', () => {
  afterEach(disposeAll)

  const strip = (e: Editor) => e.must(Array.from(e.root().querySelectorAll('section')).find((section) => textOf(section.querySelector('h2')) === 'Offered by the platform'), 'the strip') as HTMLElement
  const passport = (e: Editor) => e.must(strip(e).querySelector('input[role="switch"][aria-label="Use \\"Passport number\\" in ABC School"]'), 'the passport switch') as HTMLInputElement
  const vaccination = (e: Editor) => e.must(strip(e).querySelector('input[role="switch"][aria-label="Use \\"Vaccination status\\" in ABC School"]'), 'the vaccination switch') as HTMLInputElement

  it('lists what the platform offers with a switch for each, off until this organisation turns it on', async () => {
    const e = await open()
    assert.match(textOf(strip(e)), /Switch on the ones you want\. Each organisation decides whether to use a field, and its answers stay with that organisation\./)
    assert.equal(passport(e).checked, false)
    assert.equal(vaccination(e).checked, true)
    assert.deepEqual(Array.from(strip(e).querySelectorAll('li')).map((li) => textOf(li.querySelector('[aria-hidden="true"]:not(svg)'))), ['Off', 'On'])
    for (const input of [passport(e), vaccination(e)]) assert.ok(input.className.includes('h-6'), 'a switch of 24 pixels')
  })

  it('turns one on for this organisation and says so, and the switch follows the server', async () => {
    const e = await open()
    await e.k.click(passport(e))
    await settle(e.k, 6)
    assert.deepEqual(e.client.callsTo('setOrgState')[0].args, [21, true])
    assert.equal(passport(e).checked, true)
    assert.equal(heard(e), '"Passport number" is on for ABC School.')

    await e.k.click(passport(e))
    await settle(e.k, 6)
    assert.deepEqual(e.client.callsTo('setOrgState')[1].args, [21, false])
    assert.equal(passport(e).checked, false)
    assert.equal(heard(e), '"Passport number" is off for ABC School.')
  })

  it('opens a field the platform offers to read it, and says the platform changes it, not this organisation', async () => {
    const e = await open()
    await openRow(e, 'Passport number')
    const dialog = e.must(e.dialog(), 'the panel')
    assert.match(textOf(dialog), /The platform offers this field\. You can switch it on or off for ABC School on the main screen, but only the platform can change it\./)
    assert.equal(e.named('Save and show', dialog), null)
    assert.equal(e.nameBox().disabled, true)
  })

  it('is not there when the platform offers nothing', async () => {
    const e = await open({ rows: employeeRowsFixture().filter((row) => row.scope !== 'platform') })
    assert.ok(!Array.from(e.root().querySelectorAll('h2')).some((heading) => textOf(heading) === 'Offered by the platform'))
  })

  it('cannot be switched by a person who may not change fields', async () => {
    const e = await open({ catalogue: { can_manage: false } })
    for (const input of Array.from(strip(e).querySelectorAll('input[role="switch"]')) as HTMLInputElement[]) assert.equal(input.disabled, true)
  })

  it('puts the switch back where it was and says so when the server refuses', async () => {
    const e = await open()
    e.client.failNext('setOrgState', new PlatformApiError('Only an administrator can do that.', 403))
    await e.k.click(passport(e))
    await settle(e.k, 6)
    assert.equal(passport(e).checked, false)
    assert.match(textOf(e.root().querySelector('[role="alert"]')), /Only an administrator can do that\./)
  })
})

describe('FieldsEditor: a person who can look but not change', () => {
  afterEach(disposeAll)

  it('is told so in the plan’s words, and is offered no way to add or move anything', async () => {
    const e = await open({ catalogue: { can_manage: false } })
    assert.match(textOf(e.root()), /You can look but not change\. Ask your administrator\./)
    assert.equal(e.named('Add field to Personal details'), null)
    assert.equal(e.root().querySelectorAll('[aria-label^="Move "]').length, 0)
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Emergency contact number', 'Blood group'], 'but everything can be seen')
  })

  it('can still open a field to read it, and cannot change a thing in it', async () => {
    const e = await open({ catalogue: { can_manage: false } })
    await openRow(e, 'Emergency contact number')
    const dialog = e.must(e.dialog(), 'the panel')
    assert.equal(textOf(dialog.querySelector('h2')), 'Field')
    assert.match(textOf(dialog), /You can look but not change\. Ask your administrator\./)
    assert.equal(e.named('Save and show', dialog), null)
    assert.equal(e.named('Hide from forms', dialog), null)
    assert.equal(e.nameBox().disabled, true)
    assert.equal(e.nameBox().value, 'Emergency contact number')
    for (const control of Array.from(dialog.querySelectorAll('form input, form select')) as HTMLInputElement[]) {
      // The sample in the preview is for trying the look, so it stays usable; everything that would change the field is off.
      if (control.closest('[aria-labelledby]')?.textContent?.includes('How it looks')) continue
      assert.equal(control.disabled || control.closest('fieldset')?.disabled === true, true, `${control.tagName} ${control.type} ${control.getAttribute('aria-label') ?? ''}`)
    }
  })
})

describe('FieldsEditor: loading and failing', () => {
  afterEach(disposeAll)

  it('says it is loading while the catalogue comes, in words a screen reader reads, and nothing else', async () => {
    const k = await kit()
    const client = createFakeFieldsClient()
    const release = client.hold('getCatalogue')
    const { FieldsEditor } = await import('../../components/domain/fields/editor/fields-editor')
    await k.render(k.h('div', { 'data-test-root': true }, k.h(FieldsEditor, { client })))
    await settle(k, 3)
    const root = k.one('[data-test-root]') as HTMLElement
    assert.equal(root.querySelector('[role="status"]')?.getAttribute('aria-busy'), 'true')
    assert.equal(textOf(root), 'Loading custom fields')
    release()
    await settle(k, 6)
    assert.ok(root.querySelector('h2'))
  })

  it('shows what went wrong with the catalogue, with a way to try again', async () => {
    const k = await kit()
    const client = createFakeFieldsClient()
    client.failNext('getCatalogue', new PlatformApiError('The server is not answering.', 503))
    const { FieldsEditor } = await import('../../components/domain/fields/editor/fields-editor')
    await k.render(k.h('div', { 'data-test-root': true }, k.h(FieldsEditor, { client })))
    await settle(k, 6)
    const root = k.one('[data-test-root]') as HTMLElement
    assert.equal(textOf(root.querySelector('[role="alert"]')), 'The custom fields could not be loaded The server is not answering. Try again')

    await k.click(k.withText('Try again') as HTMLElement)
    await settle(k, 6)
    assert.equal(client.callsTo('getCatalogue').length, 2)
    assert.ok(root.querySelector('h2'))
  })

  it('shows what went wrong with a form, with a way to try again, and keeps the rest of the page', async () => {
    const e = await open()
    e.client.failNext('getForm', new PlatformApiError('That form is not available.', 500))
    await e.press('Edit employee')
    assert.equal(textOf(e.root().querySelector('[role="alert"]')), 'The custom fields could not be loaded That form is not available. Try again')
    assert.ok(e.root().querySelector('select'), 'the list of records is still there')

    await e.press('Try again')
    assert.ok(e.root().querySelector('h2'))
  })

  it('keeps the form on screen and says so when a refresh fails', async () => {
    const e = await open()
    e.client.failNext('getForm', new PlatformApiError('The connection dropped.', 500))
    await e.k.click(e.must(e.named('Move "Blood group" up'), 'move'))
    await settle(e.k, 6)
    assert.ok(rowsOf(e, 'Personal details').includes('Blood group'), 'the person’s place is kept')
    assert.match(textOf(e.root()), /That did not work The connection dropped\./)
  })
})
