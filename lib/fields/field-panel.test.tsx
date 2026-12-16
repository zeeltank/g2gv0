import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { PlatformApiError } from './client'
import { choose, settle, textOf, typeInto } from './dom-helpers'
import { open, openRow, rowsOf, type Editor } from './editor-kit'
import { employeeRowsFixture, EMPLOYEE, rowFixture } from './fake-client'

/**
 * The side panel: one field, added or changed. The four things first, the preview that is the real input, "More", "Save and show" and the line that follows
 * it, the questions (hide, offer, discard), and what it does when the server refuses.
 */

const dialogOf = (e: Editor) => e.must(e.dialog(), 'the panel')
const previewOf = (e: Editor) => e.must(Array.from(dialogOf(e).querySelectorAll('[role="group"][aria-labelledby]')).find((group) => textOf(group).startsWith('How it looks on the form')), 'the preview') as HTMLElement
const moreOf = (e: Editor) => e.must(e.named('More', dialogOf(e)), 'the More button')
const openMore = async (e: Editor) => {
  if (moreOf(e).getAttribute('aria-expanded') !== 'true') await e.k.click(moreOf(e))
  await settle(e.k, 2)
}
const choicesOf = (e: Editor) => Array.from(dialogOf(e).querySelectorAll('input[aria-label^="Choice "]')) as HTMLInputElement[]
const add = async (e: Editor, section = 'Personal details') => {
  await e.press(`Add field to ${section}`)
  return dialogOf(e)
}
const save = async (e: Editor) => {
  await e.k.click(e.must(e.named('Save and show', dialogOf(e)), 'Save and show'))
  await settle(e.k, 8)
}
const created = (e: Editor) => e.client.callsTo('createField')

describe('FieldPanel: adding a field', () => {
  afterEach(disposeAll)

  it('opens with the four things first, then what it will look like, then More, which is closed', async () => {
    const e = await open()
    const dialog = await add(e)

    assert.equal(textOf(dialog.querySelector('h2')), 'Add field')
    assert.equal(textOf(dialog.querySelector('[id$="-description"], p')), 'It will show on Add employee and Edit employee.')
    const text = textOf(dialog)
    const at = (needle: string) => text.indexOf(needle)
    const order = ['Name', 'Type', 'Required', 'Who gets it', 'How it looks on the form', 'More']
    for (let index = 1; index < order.length; index += 1) assert.ok(at(order[index - 1]) < at(order[index]) && at(order[index - 1]) >= 0, `${order[index - 1]} comes before ${order[index]}`)
    assert.equal(moreOf(e).getAttribute('aria-expanded'), 'false')
    assert.ok(!text.includes('Help text'), 'what is behind More is not in the way')
  })

  it('offers the nine types as tiles in plain words, with the plan’s hints, and never a file', async () => {
    const e = await open()
    const dialog = await add(e)
    const tiles = Array.from((dialog.querySelector('fieldset') as HTMLElement).querySelectorAll('label')).map(textOf)
    assert.deepEqual(tiles, [
      'Short text a word or one line',
      'Long text several lines',
      'Number an amount you add up',
      'Date pick a day',
      'Yes / No one tick box',
      'Pick one choose from your list',
      'Pick several tick any that apply',
      'Phone number digits, may start with + or 0',
      'Email address like name@company.com',
    ])
    assert.ok(!/file/i.test(tiles.join(' ')))
    const radios = Array.from((dialog.querySelector('fieldset') as HTMLElement).querySelectorAll('input[type="radio"]')) as HTMLInputElement[]
    assert.equal(radios.length, 9)
    assert.equal(new Set(radios.map((radio) => radio.name)).size, 1, 'one group: the arrow keys move between tiles')
    assert.deepEqual(radios.map((radio) => radio.checked), [true, false, false, false, false, false, false, false, false], 'Short text is chosen to start')
  })

  it('counts the name against the 50 characters it may have, and stops there', async () => {
    const e = await open()
    await add(e)
    assert.match(textOf(dialogOf(e)), /What people read on the form\. 0 of 50/)
    assert.equal(e.nameBox().maxLength, 50)
    await e.type('Shoe size')
    assert.match(textOf(dialogOf(e)), /What people read on the form\. 9 of 50/)
    const hint = e.nameBox().getAttribute('aria-describedby') ?? ''
    assert.ok(hint.split(' ').some((id) => textOf(dialogOf(e).querySelector(`[id="${id}"]`)).includes('9 of 50')), 'the count is read with the box')
  })

  it('says who gets it with the organisation’s name, offers its branches only when it has some, and never the word Everyone', async () => {
    const e = await open()
    await add(e)
    const who = Array.from(dialogOf(e).querySelectorAll('[role="radiogroup"] label')).map(textOf)
    assert.deepEqual(who, ['Only ABC School', 'ABC School and its 2 branches'])
    assert.ok(!/everyone/i.test(textOf(dialogOf(e))))
    const group = dialogOf(e).querySelector('[role="radiogroup"]') as HTMLElement
    assert.equal(textOf(dialogOf(e).querySelector(`[id="${group.getAttribute('aria-labelledby')}"]`)), 'Who gets it')
    assert.equal((group.querySelector('input[value="org"]') as HTMLInputElement).checked, true)
    await disposeAll()

    const alone = await open({ catalogue: { organisation: { id: 7, name: 'ABC School', branch_count: 0 } } })
    await add(alone)
    assert.deepEqual(Array.from(dialogOf(alone).querySelectorAll('[role="radiogroup"] label')).map(textOf), ['Only ABC School'])
    await disposeAll()

    const one = await open({ catalogue: { organisation: { id: 7, name: 'ABC School', branch_count: 1 } } })
    await add(one)
    assert.equal(textOf(Array.from(dialogOf(one).querySelectorAll('[role="radiogroup"] label'))[1]), 'ABC School and its 1 branch')
  })

  it('offers All organisations only to someone who may offer, with the sentence that each decides and the answers stay theirs', async () => {
    const e = await open()
    await add(e)
    assert.ok(!textOf(dialogOf(e)).includes('All organisations'))
    await disposeAll()

    const owner = await open({ catalogue: { can_offer: true } })
    await add(owner)
    const who = Array.from(dialogOf(owner).querySelectorAll('[role="radiogroup"] label')).map(textOf)
    assert.deepEqual(who, ['Only ABC School', 'ABC School and its 2 branches', 'All organisations Each decides whether to use it. Their answers stay theirs.'])
  })

  it('shows the real input as it is built: the name, the type, required, and the help', async () => {
    const e = await open()
    await add(e)
    assert.equal(textOf(previewOf(e).querySelector('label')), 'Field name', 'a stand-in name before one is typed')
    assert.equal(previewOf(e).querySelector('input')?.getAttribute('type'), 'text')

    await e.type('Shoe size')
    await e.pickType('Number')
    const box = previewOf(e).querySelector('input') as HTMLInputElement
    assert.equal(textOf(previewOf(e).querySelector('label')), 'Shoe size')
    assert.equal(box.type, 'number')
    assert.equal(box.inputMode, 'decimal')

    await e.k.click(e.labelled('Required', dialogOf(e)))
    assert.equal(previewOf(e).querySelector('input')?.getAttribute('aria-required'), 'true')

    await openMore(e)
    await typeInto(e.k, e.labelled('Help text', dialogOf(e)), 'In UK sizes')
    await typeInto(e.k, e.labelled('Smallest allowed', dialogOf(e)), '3')
    await typeInto(e.k, e.labelled('Largest allowed', dialogOf(e)), '14')
    await settle(e.k, 2)
    assert.match(textOf(previewOf(e)), /In UK sizes/)
    const live = previewOf(e).querySelector('input') as HTMLInputElement
    assert.equal(live.getAttribute('min'), '3')
    assert.equal(live.getAttribute('max'), '14')
  })

  it('previews a list with its choices, and lets the person try it without touching the field', async () => {
    const e = await open()
    await add(e)
    await e.type('Size')
    await e.pickType('Pick one')
    assert.equal(moreOf(e).getAttribute('aria-expanded'), 'true', 'a list needs its choices, so More opens')
    await e.press('Add a choice', dialogOf(e))
    await typeInto(e.k, choicesOf(e)[0], 'Small')
    await e.press('Add a choice', dialogOf(e))
    await typeInto(e.k, choicesOf(e)[1], 'Large')
    await settle(e.k, 2)

    const list = previewOf(e).querySelector('select') as HTMLSelectElement
    assert.deepEqual(Array.from(list.options).map((option) => option.text), ['Choose one', 'Small', 'Large'])
    await choose(e.k, list, list.options[2].value)
    assert.equal((previewOf(e).querySelector('select') as HTMLSelectElement).selectedIndex, 2, 'it can be tried')
    assert.equal(e.nameBox().value, 'Size', 'and nothing else changed')
  })

  it('does not take Enter in the preview for a request to save', async () => {
    const e = await open()
    await add(e)
    const delivered = await e.k.press('Enter', previewOf(e).querySelector('input') as Element)
    assert.equal(delivered, false, 'the key was stopped')
    assert.equal(created(e).length, 0)
  })

  it('saves a new field, says so in one line, and moves focus to that line', async () => {
    const e = await open()
    await add(e)
    await e.type('  Shoe size ')
    await e.pickType('Number')
    await openMore(e)
    await typeInto(e.k, e.labelled('Smallest allowed', dialogOf(e)), '3')
    await typeInto(e.k, e.labelled('Largest allowed', dialogOf(e)), '14')
    await save(e)

    assert.equal(created(e).length, 1)
    assert.deepEqual(created(e)[0].args[0], {
      entity: EMPLOYEE,
      label: 'Shoe size',
      type: 'number',
      required: false,
      help_text: null,
      scope: 'org',
      sensitive: false,
      view_roles: [],
      edit_roles: [],
      section: 'personal',
      number_min: '3',
      number_max: '14',
    })
    const line = e.must(e.saidInPanel(), 'the saved line')
    assert.equal(textOf(line), 'Saved. "Shoe size" is now on Add employee and Edit employee.')
    assert.equal(line.getAttribute('role'), 'status')
    assert.ok(e.k.w.document.activeElement === line, 'focus is on the line')
  })

  it('ends the line with a way to open the first screen when the page says where it is, and with none when it does not', async () => {
    const e = await open({ props: { screenHref: (entity: string, surface: string) => `/forms/${entity}/${surface}` } })
    await add(e)
    await e.type('Shoe size')
    await save(e)
    const link = e.must(e.saidInPanel()?.querySelector('a'), 'the link') as HTMLAnchorElement
    assert.equal(textOf(link), 'Open Add employee')
    assert.equal(link.getAttribute('href'), '/forms/tbluser/create')
    assert.equal(textOf(e.saidInPanel()), 'Saved. "Shoe size" is now on Add employee and Edit employee. Open Add employee')
    await disposeAll()

    const bare = await open()
    await add(bare)
    await bare.type('Shoe size')
    await save(bare)
    assert.equal(bare.saidInPanel()?.querySelector('a'), null)
  })

  it('puts the new field in its place on the page behind the panel, and now stands for that field: the type is locked and a second save changes it', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    await save(e)

    assert.deepEqual(rowsOf(e, 'Personal details'), ['Emergency contact number', 'Blood group', 'Shoe size'])
    assert.equal(textOf(dialogOf(e).querySelector('h2')), 'Change field')
    assert.equal(dialogOf(e).querySelector('fieldset')?.hasAttribute('disabled'), true, 'the tiles are locked')
    assert.match(textOf(dialogOf(e)), /The type cannot be changed once the field exists\. To use another type, hide this field and add a new one\./)
    assert.equal((e.named('Save and show', dialogOf(e)) as HTMLButtonElement).disabled, true, 'nothing new to save')

    await e.type('Shoe size (UK)')
    assert.equal((e.named('Save and show', dialogOf(e)) as HTMLButtonElement).disabled, false)
    assert.equal(e.saidInPanel()?.textContent, '', 'the old line goes when the person starts again')
    await save(e)
    assert.equal(created(e).length, 1, 'not made twice')
    const [id, body] = e.client.callsTo('updateField')[0].args as [number, Record<string, unknown>]
    assert.equal(id, e.client.rows().find((row) => row.label === 'Shoe size (UK)')?.id)
    assert.equal(body.label, 'Shoe size (UK)')
    for (const never of ['entity', 'type', 'scope']) assert.ok(!(never in body), `${never} never changes`)
  })

  it('can put a new field in another section, behind More', async () => {
    const e = await open()
    await add(e, 'Employment')
    await e.type('Grade')
    await openMore(e)
    assert.equal((e.labelled('Where it shows', dialogOf(e)) as HTMLSelectElement).value, 'employment', 'it starts in the section it was added to')
    await choose(e.k, e.labelled('Where it shows', dialogOf(e)), 'extra')
    await save(e)
    assert.equal((created(e)[0].args[0] as { section: string }).section, 'extra')
    assert.ok(rowsOf(e, 'Additional details').includes('Grade'))
  })

  it('sends who sees it, who changes it, whether it is hidden in lists, a format, and its branches when chosen', async () => {
    const e = await open()
    await add(e)
    await e.type('PAN number')
    await openMore(e)
    await choose(e.k, e.labelled('Format', dialogOf(e)), 'pan')
    await e.k.click(e.labelled('Hide answers in lists and downloads', dialogOf(e)))
    const see = Array.from(dialogOf(e).querySelectorAll('fieldset')).find((box) => textOf(box.querySelector('legend')) === 'Who can see it') as HTMLElement
    await e.k.click(e.must(Array.from(see.querySelectorAll('label')).find((label) => textOf(label) === 'HR manager'), 'HR manager').querySelector('input') as HTMLElement)
    const change = Array.from(dialogOf(e).querySelectorAll('fieldset')).find((box) => textOf(box.querySelector('legend')) === 'Who can change it') as HTMLElement
    await e.k.click(e.must(Array.from(change.querySelectorAll('label')).find((label) => textOf(label) === 'Administrator'), 'Administrator').querySelector('input') as HTMLElement)
    await e.k.click(e.must(dialogOf(e).querySelector('[role="radiogroup"] input[value="group"]'), 'branches') as HTMLElement)
    await save(e)

    assert.deepEqual(created(e)[0].args[0], {
      entity: EMPLOYEE,
      label: 'PAN number',
      type: 'text',
      required: false,
      help_text: null,
      scope: 'group',
      sensitive: true,
      view_roles: ['hr_manager'],
      edit_roles: ['administrator'],
      section: 'personal',
      preset: 'pan',
    })
  })

  it('shows the format only for short text, the bounds only for a number, and the choices only for a list', async () => {
    const e = await open()
    await add(e)
    await openMore(e)
    const has = (text: string) => textOf(dialogOf(e)).includes(text)
    assert.ok(has('Format') && !has('Smallest allowed') && !has('Choices'))
    await e.pickType('Number')
    assert.ok(!has('Format') && has('Smallest allowed') && !has('Choices'))
    await e.pickType('Pick several')
    assert.ok(!has('Format') && !has('Smallest allowed') && has('Choices'))
    await e.pickType('Date')
    assert.ok(!has('Format') && !has('Smallest allowed') && !has('Choices'))
  })
})

describe('FieldPanel: when what is typed cannot be saved', () => {
  afterEach(disposeAll)

  it('asks for a name, puts focus in the box, and sends nothing', async () => {
    const e = await open()
    await add(e)
    await save(e)
    assert.equal(created(e).length, 0)
    assert.equal(e.nameBox().getAttribute('aria-invalid'), 'true')
    const reason = (e.nameBox().getAttribute('aria-describedby') ?? '').split(' ').map((id) => textOf(dialogOf(e).querySelector(`[id="${id}"]`)))
    assert.ok(reason.includes('Give the field a name.'))
    assert.ok(e.k.w.document.activeElement === e.nameBox(), 'focus is on the first box that is wrong')

    await e.type('S')
    assert.equal(e.nameBox().hasAttribute('aria-invalid'), false, 'the message goes as soon as the person starts to fix it')
  })

  it('catches a name that is already used, in the plan’s words, and offers to open that field instead', async () => {
    const e = await open()
    await add(e)
    await e.type('blood group')
    await save(e)
    assert.equal(created(e).length, 0)
    assert.match(textOf(dialogOf(e)), /You already have a field called "Blood group" on Employee\. Open it, or pick another name\./)

    await e.press('Open "Blood group"', dialogOf(e))
    assert.equal(textOf(dialogOf(e).querySelector('h2')), 'Change field')
    assert.equal(e.nameBox().value, 'Blood group')
    assert.equal(e.dialogs().length, 1, 'one panel, not two')
  })

  it('catches a name that is used by a hidden field too', async () => {
    const e = await open()
    await add(e)
    await e.type('Old badge number')
    await save(e)
    assert.match(textOf(dialogOf(e)), /You already have a field called "Old badge number"/)
  })

  it('needs at least one choice for a list, opens More to show where, and takes choices typed one after another with Enter', async () => {
    const e = await open()
    await add(e)
    await e.type('Size')
    await e.pickType('Pick one')
    await save(e)
    assert.equal(created(e).length, 0)
    assert.match(textOf(dialogOf(e)), /Add at least one choice\./)

    await e.press('Add a choice', dialogOf(e))
    const first = choicesOf(e)[0]
    assert.ok(e.k.w.document.activeElement === first, 'the new box is ready to type in')
    await typeInto(e.k, first, 'Small')
    await e.k.press('Enter', first)
    await settle(e.k, 2)
    assert.equal(choicesOf(e).length, 2, 'Enter adds the next box')
    assert.ok(e.k.w.document.activeElement === choicesOf(e)[1], 'and goes to it')
    await typeInto(e.k, choicesOf(e)[1], 'Large')
    await save(e)

    assert.deepEqual((created(e)[0].args[0] as { options: unknown }).options, [{ label: 'Small' }, { label: 'Large' }])
    assert.equal((created(e)[0].args[0] as { type: string }).type, 'dropdown')
  })

  it('refuses the same choice twice and a smallest bigger than the largest', async () => {
    const e = await open()
    await add(e)
    await e.type('Size')
    await e.pickType('Pick several')
    await e.press('Add a choice', dialogOf(e))
    await typeInto(e.k, choicesOf(e)[0], 'Red')
    await e.press('Add a choice', dialogOf(e))
    await typeInto(e.k, choicesOf(e)[1], ' red ')
    await save(e)
    assert.match(textOf(dialogOf(e)), /Each choice needs its own name\./)
    assert.equal(created(e).length, 0)
    await disposeAll()

    const n = await open()
    await add(n)
    await n.type('Count')
    await n.pickType('Number')
    await openMore(n)
    await typeInto(n.k, n.labelled('Smallest allowed', dialogOf(n)), '10')
    await typeInto(n.k, n.labelled('Largest allowed', dialogOf(n)), '5')
    await save(n)
    assert.match(textOf(dialogOf(n)), /The smallest cannot be bigger than the largest\./)
    assert.equal(created(n).length, 0)
  })

  it('puts the server’s sentence next to the box it is about, and keeps what was typed', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    e.client.failNext('createField', new PlatformApiError('This could not be saved.', 422, { label: ['That name is not allowed.'] }))
    await save(e)
    assert.match(textOf(dialogOf(e)), /That name is not allowed\./)
    assert.equal(e.nameBox().getAttribute('aria-invalid'), 'true')
    assert.equal(e.nameBox().value, 'Shoe size')
    assert.equal(e.saidInPanel()?.textContent, '', 'nothing says it was saved')
  })

  it('shows a refusal that names no box at the top, in the server’s own sentence', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    e.client.failNext('createField', new PlatformApiError('Only an administrator can add fields.', 403))
    await save(e)
    assert.equal(textOf(dialogOf(e).querySelector('[role="alert"]')), 'This could not be saved Only an administrator can add fields.')
    assert.equal(e.nameBox().getAttribute('aria-invalid'), null)
  })

  it('shows a refusal about a part that has no box of its own at the top, in the server’s own sentence, and takes focus there', async () => {
    // Type, Required, Who gets it, the sensitive tick and the two role lists have no place of their own to show a sentence: it must not be lost.
    for (const key of ['type', 'required', 'scope', 'sensitive', 'view_roles', 'edit_roles']) {
      const e = await open()
      await add(e)
      await e.type('Shoe size')
      e.client.failNext('createField', new PlatformApiError('This could not be saved.', 422, { [key]: [`The server refused ${key}.`] }))
      await save(e)

      const alert = dialogOf(e).querySelector('[role="alert"]')
      assert.equal(textOf(alert), `This could not be saved The server refused ${key}.`, `${key}: the sentence is on the screen`)
      assert.ok(alert !== null && e.k.w.document.activeElement === alert.parentElement, `${key}: focus is on the summary, where the sentence is`)
      assert.equal(e.nameBox().value, 'Shoe size', `${key}: what was typed is kept`)
      assert.equal(e.saidInPanel()?.textContent, '', `${key}: nothing says it was saved`)
      await disposeAll()
    }
  })

  it('opens More and puts the server’s sentence beside its box, with focus in the box, when the refusal is about something inside More', async () => {
    for (const [key, label] of [['help_text', 'Help text'], ['preset', 'Format']] as const) {
      const e = await open()
      await add(e)
      await e.type('Shoe size')
      assert.equal(moreOf(e).getAttribute('aria-expanded'), 'false', `${key}: More starts closed`)
      e.client.failNext('createField', new PlatformApiError('This could not be saved.', 422, { [key]: [`The server refused ${key}.`] }))
      await save(e)

      assert.equal(moreOf(e).getAttribute('aria-expanded'), 'true', `${key}: More opened by itself`)
      const box = e.labelled(label, dialogOf(e))
      assert.equal(box.getAttribute('aria-invalid'), 'true', `${key}: the box is marked`)
      assert.match(textOf(dialogOf(e)), new RegExp(`The server refused ${key}\\.`), `${key}: the sentence is beside it`)
      assert.ok(e.k.w.document.activeElement === box, `${key}: focus is on the box the sentence is about`)
      await disposeAll()
    }
  })

  it('shows both a sentence beside a box and one at the top when the server refuses a part with a box and a part without', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    e.client.failNext('createField', new PlatformApiError('This could not be saved.', 422, { label: ['That name is taken.'], scope: ['Only a platform owner can offer a field.'] }))
    await save(e)

    assert.equal(e.nameBox().getAttribute('aria-invalid'), 'true')
    assert.match(textOf(dialogOf(e)), /That name is taken\./)
    assert.equal(textOf(dialogOf(e).querySelector('[role="alert"]')), 'This could not be saved Only a platform owner can offer a field.')
    assert.ok(e.k.w.document.activeElement === e.nameBox(), 'focus goes to the first marked box')
  })

  it('says it could not be saved, without a server sentence, when the connection fails', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    e.client.failNext('createField', new Error('Failed to fetch'))
    await save(e)
    assert.equal(textOf(dialogOf(e).querySelector('[role="alert"]')), 'This could not be saved Failed to fetch')
  })

  it('stays open and cannot be closed while it is saving, and says it is saving', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    const release = e.client.hold('createField')
    await e.k.click(e.must(e.named('Save and show', dialogOf(e)), 'Save and show'))
    await settle(e.k, 3)
    const button = e.must(e.named('Saving…', dialogOf(e)), 'the saving button') as HTMLButtonElement
    assert.equal(button.disabled, true)
    await e.k.press('Escape')
    await settle(e.k, 3)
    assert.ok(e.dialog(), 'Escape did nothing while it saves')
    assert.equal(e.alert(), null, 'and asked nothing')
    release()
    await settle(e.k, 6)
    assert.equal(textOf(e.saidInPanel()), 'Saved. "Shoe size" is now on Add employee and Edit employee.')
  })

  it('makes the field once when Save is pressed twice in a row', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    const release = e.client.hold('createField')
    const button = e.must(e.named('Save and show', dialogOf(e)), 'Save and show')
    await e.k.click(button)
    await e.k.click(button)
    release()
    await settle(e.k, 8)
    assert.equal(created(e).length, 1)
  })
})

describe('FieldPanel: changing a field', () => {
  afterEach(disposeAll)

  it('opens with what is saved, the type chosen and locked with the reason in a sentence, and Save waiting for a change', async () => {
    const e = await open()
    await openRow(e, 'Emergency contact number')
    const dialog = dialogOf(e)

    assert.equal(textOf(dialog.querySelector('h2')), 'Change field')
    assert.equal(e.nameBox().value, 'Emergency contact number')
    assert.equal(e.tile('Phone number').checked, true)
    assert.equal(dialog.querySelector('fieldset')?.hasAttribute('disabled'), true)
    assert.match(textOf(dialog), /The type cannot be changed once the field exists/)
    assert.equal((e.named('Save and show', dialog) as HTMLButtonElement).disabled, true)
    assert.ok(e.named('Hide from forms', dialog))
    await openMore(e)
    assert.equal((e.labelled('Help text', dialog) as HTMLInputElement).value, 'Someone we can call at any hour')
  })

  it('sends only what can change, and never the record, the type or who gets it', async () => {
    const e = await open()
    await openRow(e, 'Emergency contact number')
    await e.type('Emergency number')
    await save(e)

    const [id, body] = e.client.callsTo('updateField')[0].args as [number, Record<string, unknown>]
    assert.equal(id, 11)
    assert.deepEqual(body, { label: 'Emergency number', required: false, help_text: 'Someone we can call at any hour', sensitive: false, view_roles: [], edit_roles: [], section: 'personal' })
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Emergency number', 'Blood group'])
    assert.equal(e.client.callsTo('createField').length, 0)
  })

  it('lists the choices it has, takes one away without losing the rest, and says what taking one away does', async () => {
    const e = await open()
    await openRow(e, 'Blood group')
    await openMore(e)
    assert.deepEqual(choicesOf(e).map((box) => box.value), ['A positive', 'B positive', 'O positive'])
    assert.match(textOf(dialogOf(e)), /A choice you remove stops being offered\. Answers that already use it are kept\./)

    await e.press('Remove choice 2', dialogOf(e))
    assert.deepEqual(choicesOf(e).map((box) => box.value), ['A positive', 'O positive'])
    await e.press('Add a choice', dialogOf(e))
    await typeInto(e.k, choicesOf(e)[2], 'AB positive')
    await save(e)

    const body = e.client.callsTo('updateField')[0].args[1] as { options: unknown }
    assert.deepEqual(body.options, [{ value: 'a_positive', label: 'A positive' }, { value: 'o_positive', label: 'O positive' }, { label: 'AB positive' }])
    const row = e.client.rows().find((candidate) => candidate.id === 12)
    assert.deepEqual(row?.options.map((option) => [option.label, option.active]), [['A positive', true], ['B positive', false], ['O positive', true], ['AB positive', true]], 'the choice taken away is hidden, not deleted')
  })

  it('shows who a field is for and says that cannot change, for a field that reaches the branches', async () => {
    const e = await open()
    await openRow(e, 'Union member since')
    const group = dialogOf(e).querySelector('[role="radiogroup"]') as HTMLElement
    const radio = (value: string) => group.querySelector(`input[value="${value}"]`) as HTMLInputElement
    assert.equal(radio('group').checked, true)
    assert.equal(radio('org').disabled && radio('group').disabled, true)
    assert.match(textOf(dialogOf(e)), /This cannot be changed after the field is made\./)
    assert.equal(textOf(dialogOf(e).querySelector('h2')), 'Change field')
    assert.equal((e.labelled('Hide answers in lists and downloads', dialogOf(e)) as HTMLInputElement | null) === null, false)
  })

  it('shows an old file field for what it is and lets it be hidden, without pretending it has a type tile', async () => {
    const rows = [...employeeRowsFixture(), rowFixture({ id: 40, label: 'Scan of ID', type: 'file', section: 'extra' })]
    const e = await open({ rows })
    await openRow(e, 'Scan of ID')
    assert.match(textOf(dialogOf(e)), /This field uses an older type: File \(old\)\./)
    assert.deepEqual((Array.from(dialogOf(e).querySelectorAll('fieldset input[type="radio"]')) as HTMLInputElement[]).filter((radio) => radio.checked), [])
    assert.ok(e.named('Hide from forms', dialogOf(e)))
    assert.equal(textOf(previewOf(e)).includes('Files cannot be added here yet.'), true, 'and the preview does not offer to fill it')
  })
})

describe('FieldPanel: hiding a field', () => {
  afterEach(disposeAll)

  const withAnswers = () => employeeRowsFixture().map((row) => (row.id === 11 ? { ...row, answers: 312 } : row))

  it('asks first, in the plan’s words, with the number of answers it keeps, and with a plain button because nothing is destroyed', async () => {
    const e = await open({ rows: withAnswers() })
    await openRow(e, 'Emergency contact number')
    await e.press('Hide from forms', dialogOf(e))

    assert.deepEqual(e.client.callsTo('getImpact')[0].args, [11])
    const ask = e.must(e.alert(), 'the question')
    assert.equal(textOf(ask.querySelector('h2')), 'Hide "Emergency contact number"?')
    assert.match(textOf(ask), /It stops showing on Add employee and Edit employee\. The 312 answers already saved are kept and come back if you show it again\./)
    const confirm = e.must(e.named('Hide field', ask), 'the Hide button')
    assert.ok(!confirm.className.includes('bg-destructive'), `a plain button, not a red one: ${confirm.className}`)
    assert.equal(e.client.callsTo('hideField').length, 0, 'nothing happens until it is confirmed')
  })

  it('hides it, closes the panel, says so on the page, and puts focus on that line', async () => {
    const e = await open({ rows: withAnswers() })
    await openRow(e, 'Emergency contact number')
    await e.press('Hide from forms', dialogOf(e))
    await e.press('Hide field', e.must(e.alert(), 'the question'))
    await settle(e.k, 6, 30)

    assert.deepEqual(e.client.callsTo('hideField')[0].args, [11])
    assert.equal(e.dialog(), null, 'the panel is closed')
    assert.deepEqual(rowsOf(e, 'Personal details'), ['Blood group'])
    assert.equal(textOf(e.saidOnPage()), '"Emergency contact number" is hidden. It no longer shows on Add employee and Edit employee.')
    assert.ok(e.k.w.document.activeElement === e.saidOnPage(), 'focus is on the line that says so')
    assert.ok(e.named('Hidden (2)'), 'and it can be found among the hidden ones')
  })

  it('leaves everything as it was when the person says no', async () => {
    const e = await open({ rows: withAnswers() })
    await openRow(e, 'Emergency contact number')
    await e.press('Hide from forms', dialogOf(e))
    await e.press('Cancel', e.must(e.alert(), 'the question'))
    await settle(e.k, 4)
    assert.equal(e.alert(), null)
    assert.ok(e.dialog(), 'the panel is still open')
    assert.equal(e.client.callsTo('hideField').length, 0)
  })

  it('says the number plainly for one answer and for none', async () => {
    const one = await open({ rows: employeeRowsFixture().map((row) => (row.id === 11 ? { ...row, answers: 1 } : row)) })
    await openRow(one, 'Emergency contact number')
    await one.press('Hide from forms', dialogOf(one))
    assert.match(textOf(one.must(one.alert(), 'question')), /The 1 answer already saved is kept and comes back if you show it again\./)
    await disposeAll()

    const none = await open()
    await openRow(none, 'Emergency contact number')
    await none.press('Hide from forms', dialogOf(none))
    assert.match(textOf(none.must(none.alert(), 'question')), /No answers are saved in it yet\./)
  })

  it('says so in the panel and stays open when the server refuses', async () => {
    const e = await open()
    await openRow(e, 'Emergency contact number')
    e.client.failNext('hideField', new PlatformApiError('This field is used by a report.', 409))
    await e.press('Hide from forms', dialogOf(e))
    await e.press('Hide field', e.must(e.alert(), 'the question'))
    await settle(e.k, 4)
    assert.ok(e.dialog())
    assert.match(textOf(dialogOf(e).querySelector('[role="alert"]')), /This field is used by a report\./)
  })

  it('can hide a field it has just made', async () => {
    const e = await open()
    await add(e)
    await e.type('Shoe size')
    await save(e)
    await e.press('Hide from forms', dialogOf(e))
    await e.press('Hide field', e.must(e.alert(), 'the question'))
    await settle(e.k, 6)
    const id = e.client.rows().find((row) => row.label === 'Shoe size')?.id
    assert.deepEqual(e.client.callsTo('hideField')[0].args, [id])
    assert.equal(e.dialog(), null)
  })

  it('opens a hidden field read-only, with the reason and a way to show it again', async () => {
    const e = await open()
    await e.press('Hidden (1)')
    await openRow(e, 'Old badge number')
    const dialog = dialogOf(e)
    assert.match(textOf(dialog), /This field is hidden\. It shows on no form until you show it again\./)
    assert.equal(e.nameBox().disabled, true)
    assert.equal(e.named('Save and show', dialog), null)
    assert.equal(e.named('Hide from forms', dialog), null)

    await e.press('Show again', dialog)
    await settle(e.k, 6, 30)
    assert.deepEqual(e.client.callsTo('showField')[0].args, [15])
    assert.equal(e.dialog(), null)
    assert.equal(textOf(e.saidOnPage()), '"Old badge number" shows again on Add employee and Edit employee.')
  })
})

describe('FieldPanel: offering to every organisation', () => {
  afterEach(disposeAll)

  const owner = { catalogue: { can_offer: true } }

  it('makes the field, asks who it would reach before offering it, and offers it once the person agrees', async () => {
    const e = await open(owner)
    await add(e)
    await e.type('Union card')
    await e.k.click(e.must(dialogOf(e).querySelector('[role="radiogroup"] input[value="platform"]'), 'All organisations') as HTMLElement)
    await save(e)

    assert.equal((created(e)[0].args[0] as { scope: string }).scope, 'org', 'it is made for this organisation first')
    const id = e.client.rows().find((row) => row.label === 'Union card')?.id as number
    assert.deepEqual(e.client.callsTo('previewOffer')[0].args, [id])
    assert.equal(e.client.callsTo('offerField').length, 0, 'not before the question is answered')

    const ask = e.must(e.alert(), 'the question')
    assert.equal(textOf(ask.querySelector('h2')), 'Offer "Union card" to all organisations?')
    assert.match(textOf(ask), /It becomes available to 12 organisations\. Each decides whether to use it, and their answers stay theirs\. 1 already has a field with this name and keeps its own\./)
    assert.ok(!e.must(e.named('Offer to all organisations', ask), 'confirm').className.includes('bg-destructive'))

    await e.press('Offer to all organisations', ask)
    await settle(e.k, 6)
    assert.deepEqual(e.client.callsTo('offerField')[0].args, [id])
    assert.equal(textOf(e.saidInPanel()), 'Offered. "Union card" is now available to all organisations.')
    const radio = dialogOf(e).querySelector('[role="radiogroup"] input[value="platform"]') as HTMLInputElement
    assert.equal(radio.checked && radio.disabled, true, 'it is a platform field now, and that is settled')
  })

  it('keeps the field for this organisation, and says so, when the person does not want to offer it', async () => {
    const e = await open(owner)
    await add(e)
    await e.type('Union card')
    await e.k.click(e.must(dialogOf(e).querySelector('[role="radiogroup"] input[value="platform"]'), 'All organisations') as HTMLElement)
    await save(e)
    await e.press('Cancel', e.must(e.alert(), 'the question'))
    await settle(e.k, 6)

    assert.equal(e.client.callsTo('offerField').length, 0)
    assert.equal(textOf(e.saidInPanel()), 'Saved. "Union card" stays with this organisation.')
    assert.equal((dialogOf(e).querySelector('[role="radiogroup"] input[value="org"]') as HTMLInputElement).checked, true, 'the panel shows what is true')
  })

  it('can offer a field this organisation already has, and changes nothing else about who gets it', async () => {
    const e = await open(owner)
    await openRow(e, 'Blood group')
    const radio = (value: string) => dialogOf(e).querySelector(`[role="radiogroup"] input[value="${value}"]`) as HTMLInputElement
    assert.equal(radio('org').checked, true)
    assert.equal(radio('org').disabled, true)
    assert.equal(radio('group').disabled, true)
    assert.equal(radio('platform').disabled, false)
    assert.match(textOf(dialogOf(e)), /It can be offered to all organisations, but not changed in any other way\./)

    await e.k.click(radio('platform'))
    await save(e)
    await e.press('Offer to all organisations', e.must(e.alert(), 'the question'))
    await settle(e.k, 6)
    assert.deepEqual(e.client.callsTo('offerField')[0].args, [12])
    assert.equal(e.client.callsTo('createField').length, 0)
  })

  it('does not ask again for a field that is already offered', async () => {
    const e = await open(owner)
    await openRow(e, 'Passport number')
    assert.equal((dialogOf(e).querySelector('[role="radiogroup"] input[value="platform"]') as HTMLInputElement).checked, true)
    assert.equal(e.client.callsTo('previewOffer').length, 0)
  })
})

describe('FieldPanel: losing work', () => {
  afterEach(disposeAll)

  /** Opens the panel the way a person does, from a button that has focus, so the place focus returns to is known. */
  async function addFrom(e: Editor) {
    const opener = e.must(e.named('Add field to Personal details'), 'the opener')
    opener.focus()
    await e.k.click(opener)
    await settle(e.k, 6)
    return opener
  }

  it('closes at once, with no question, when nothing was typed, and hands focus back to where it came from', async () => {
    const e = await open()
    const opener = await addFrom(e)
    await e.k.press('Escape')
    await settle(e.k, 8, 20)
    assert.equal(e.dialog(), null)
    assert.equal(e.alert(), null)
    assert.ok(e.k.w.document.activeElement === opener, 'focus is back on the button that opened the panel')
  })

  it('asks before throwing away what was typed, however the panel is closed, and keeps it when the person keeps editing', async () => {
    const e = await open()
    await addFrom(e)
    await e.type('Shoe size')
    await e.k.press('Escape')
    await settle(e.k, 4)
    const ask = e.must(e.alert(), 'the question')
    assert.equal(textOf(ask.querySelector('h2')), 'Discard your changes?')

    await e.press('Cancel', ask)
    await settle(e.k, 4)
    assert.ok(e.dialog(), 'still open')
    assert.equal(e.nameBox().value, 'Shoe size', 'and nothing was lost')

    await e.press('Cancel', dialogOf(e))
    assert.ok(e.alert(), 'the Cancel button asks too')
    await e.press('Discard changes', e.must(e.alert(), 'the question'))
    await settle(e.k, 8, 20)
    assert.equal(e.dialog(), null)
    assert.equal(e.client.callsTo('createField').length, 0)
  })

  it('does not ask once the work is saved', async () => {
    const e = await open()
    await addFrom(e)
    await e.type('Shoe size')
    await save(e)
    await e.k.press('Escape')
    await settle(e.k, 6, 20)
    assert.equal(e.alert(), null)
    assert.equal(e.dialog(), null)
  })

  it('warns before the page is left with changes that are not saved, and not otherwise', async () => {
    const e = await open()
    await addFrom(e)
    const leave = () => {
      const event = new e.k.w.Event('beforeunload', { cancelable: true })
      e.k.w.dispatchEvent(event)
      return event.defaultPrevented
    }
    assert.equal(leave(), false, 'nothing typed')
    await e.type('Shoe size')
    assert.equal(leave(), true, 'something typed')
    await save(e)
    assert.equal(leave(), false, 'saved')
  })

  it('says what the closing button does: Cancel while a new field is not saved (even before anything is typed), Done once it is saved', async () => {
    const e = await open()
    await add(e)
    assert.ok(e.named('Cancel', dialogOf(e)), 'a new field that is not saved: the way out is Cancel, not "Done", which would say the work is finished')
    assert.ok(e.named('Done', dialogOf(e)) === null, 'nothing has been done yet')
    await e.type('Shoe size')
    assert.ok(e.named('Cancel', dialogOf(e)))
    await save(e)
    assert.ok(e.named('Done', dialogOf(e)), 'saved: the work is finished')
    assert.ok(e.named('Cancel', dialogOf(e)) === null)
    const closers = Array.from(dialogOf(e).querySelectorAll('button')).filter((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim() === 'Close')
    assert.equal(closers.length, 1, 'one button called Close in the dialog (the X), never two')
  })
})

describe('FieldPanel: the keyboard', () => {
  afterEach(disposeAll)

  /** What a person is told a control is called: its own name, else the label tied to it, else the label around it, else its text. */
  const nameOf = (element: HTMLElement) => {
    const own = element.getAttribute('aria-label')
    if (own) return own
    const tied = element.id ? element.ownerDocument.querySelector(`label[for="${element.id}"]`) : null
    return textOf(tied ?? element.closest('label')) || textOf(element)
  }

  /** The things Tab reaches in the panel, in DOM order, by name. */
  const tabOrder = (e: Editor) =>
    (Array.from(dialogOf(e).querySelectorAll('input, select, textarea, button, a[href]')) as HTMLElement[])
      .filter((element) => !(element as HTMLInputElement).disabled && element.tabIndex >= 0 && !element.closest('[hidden]'))
      .map(nameOf)

  it('starts with focus in the Name box', async () => {
    const e = await open()
    await add(e)
    assert.ok(e.k.w.document.activeElement === e.nameBox())
  })

  it('has the save button tied to the form it saves, so Enter in the Name box saves it', async () => {
    const e = await open()
    await add(e)
    const button = e.must(e.named('Save and show', dialogOf(e)), 'Save and show') as HTMLButtonElement
    assert.equal(button.type, 'submit')
    const form = dialogOf(e).querySelector('form') as HTMLFormElement
    assert.equal(button.getAttribute('form'), form.id)
    assert.equal(form.noValidate, true, 'the server’s sentences are the messages, not the browser’s')
  })

  it('reads in the order a person fills it in: name, type, required, who gets it, the preview, More, then Done and Save', async () => {
    const e = await open()
    await add(e)
    const reached = tabOrder(e)
    const at = (needle: string) => reached.findIndex((name) => name.includes(needle))
    const wanted = ['Name', 'Short text', 'Required', 'Only ABC School', 'Field name', 'More', 'Cancel', 'Save and show']
    for (let index = 1; index < wanted.length; index += 1) {
      assert.ok(at(wanted[index - 1]) >= 0 && at(wanted[index - 1]) < at(wanted[index]), `${wanted[index - 1]} before ${wanted[index]} in ${JSON.stringify(reached)}`)
    }
  })

  it('moves between the type tiles with the arrow keys, because they are one group of radio buttons', async () => {
    const e = await open()
    await add(e)
    const radios = Array.from(dialogOf(e).querySelectorAll('fieldset input[type="radio"]')) as HTMLInputElement[]
    assert.equal(new Set(radios.map((radio) => radio.name)).size, 1)
    assert.ok(radios.every((radio) => radio.className.includes('sr-only')), 'visually hidden but real, so the browser does the arrow keys')
  })

  it('opens and closes More with the keyboard, and says which it is', async () => {
    const e = await open()
    await add(e)
    const toggle = moreOf(e)
    assert.equal(toggle.tagName, 'BUTTON')
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    const region = dialogOf(e).querySelector(`[id="${toggle.getAttribute('aria-controls')}"]`) as HTMLElement
    assert.equal(region.hasAttribute('hidden'), true)
    await e.k.click(toggle)
    assert.equal(toggle.getAttribute('aria-expanded'), 'true')
    assert.equal(region.hasAttribute('hidden'), false)
    await e.k.click(toggle)
    assert.equal(region.hasAttribute('hidden'), true)
  })
})
