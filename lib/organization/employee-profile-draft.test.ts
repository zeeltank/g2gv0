import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call } from '../leads/screen-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { answering, byLabel, DIRECTORY_PATH, openPart, PERSON, press, profileHarness, savesOf, sentenceBeside } from './employee-drawer-kit'

/**
 * The Profile form as a person meets it: the real draft hook and the real tab, only the network replaced. What is proved: what was typed survives the directory handing
 * over a new object for the same person (OM-002), a save sends only what changed (OM-003, OM-022), what the server refuses lands beside the field it names, and a save
 * with nothing changed sends nothing at all. (Where the organisation's own questions sit is proved in lib/fields/edit-employee-tab.test.tsx.)
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

type Open = { respond?: (call: Call) => unknown; canEdit?: boolean }

async function open(opts: Open = {}) {
  const screen = await screenKit({ pathname: DIRECTORY_PATH, respond: answering([], false, opts.respond) })
  active = screen
  const Harness = await profileHarness()
  const saved: string[] = []

  const show = async (employee = PERSON) => {
    await screen.mount(screen.k.h(Harness, { employee, canEdit: opts.canEdit ?? true, onSaved: (message: string) => { saved.push(message) } }), 80)
  }
  await show()
  return { ...screen, show, saved, saves: () => savesOf(screen.calls) }
}

const mobile = (k: Parameters<typeof byLabel>[0]) => byLabel(k, 'Mobile number') as HTMLInputElement

describe('The Profile form: what was typed is kept', () => {
  it('keeps a typed phone number when the directory hands over a new object for the same person (OM-002)', async () => {
    const s = await open()
    await typeInto(s.k, mobile(s.k), '9123456789')
    assert.equal(mobile(s.k).value, '9123456789')

    // A list reload behind the drawer gives the same person as a new object: it is not new data.
    await s.show({ ...PERSON })

    assert.equal(mobile(s.k).value, '9123456789', 'what was typed is still there')
    assert.match(s.k.bodyText(), /1 unsaved change/)
  })

  it('lets a field nobody touched follow a newly loaded value, and keeps the field that was typed', async () => {
    const s = await open()
    await typeInto(s.k, mobile(s.k), '9123456789')

    await s.show({ ...PERSON, email: 'meera.shah@example.test', mobile: '9000000000' })

    assert.equal((byLabel(s.k, 'Email') as HTMLInputElement).value, 'meera.shah@example.test', 'an untouched box shows what is stored now')
    assert.equal(mobile(s.k).value, '9123456789', 'a box somebody typed in keeps it')
  })

  it('keeps what was typed when another part of the profile is opened and the first is opened again', async () => {
    const s = await open()
    await typeInto(s.k, mobile(s.k), '9123456789')

    await openPart(s.k, 'Address')
    assert.equal(byLabel(s.k, 'Mobile number'), null, 'the personal part is not drawn while another is open')
    await openPart(s.k, 'Personal')

    assert.equal(mobile(s.k).value, '9123456789')
  })
})

describe('The Profile form: what a save sends', () => {
  it('sends nothing, and says so, when nothing was changed', async () => {
    const s = await open()
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 0, 'no request at all')
    assert.match(s.k.bodyText(), /Nothing to save/)
  })

  it('sends only the mobile number when only the mobile number was changed', async () => {
    const s = await open()
    await typeInto(s.k, mobile(s.k), '9123456789')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 1)
    assert.deepEqual(s.saves()[0].body, { mobile: '9123456789' }, 'one key: not the name, the address, the week or the shift')
    assert.match(s.k.bodyText(), /Saved/)
    assert.deepEqual(s.saved, ['Saved'], 'the shell is told once, to read the person again')
  })

  it('treats what was saved as the new starting point, so a second save sends nothing', async () => {
    const s = await open()
    await typeInto(s.k, mobile(s.k), '9123456789')
    await press(s.k, 'Save')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 1, 'the second press had nothing to send')
    assert.match(s.k.bodyText(), /Nothing to save/)
  })

  it('does not check or send a stored value that was never touched, however odd it looks', async () => {
    const s = await open()
    // An old record: a phone number with letters in it. It is not this save's business.
    await s.show({ ...PERSON, mobile: '98765 43210 ext' })
    await typeInto(s.k, byLabel(s.k, 'Middle name') as Element, 'Anne')
    await press(s.k, 'Save')

    assert.deepEqual(s.saves()[0].body, { middle_name: 'Anne' })
  })

  it('draws no Save button for a person who may only look', async () => {
    const s = await open({ canEdit: false })
    assert.equal(s.k.all('button').some((button) => textOf(button) === 'Save'), false)
    assert.match(s.k.bodyText(), /You can view this record\. Only HR can change it\./)
    assert.equal(s.saves().length, 0)
  })
})

describe('The Profile form: what is wrong with it', () => {
  it('stops a save that empties a required name, beside the box, and sends nothing', async () => {
    const s = await open()
    await typeInto(s.k, byLabel(s.k, 'First name') as Element, '')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 0)
    assert.equal(sentenceBeside(s.k, byLabel(s.k, 'First name')), 'Enter a first name.')
    assert.match(s.k.bodyText(), /Check the fields marked in red/)
  })

  it('puts the cursor on the first box that was refused, even when it is in another part', async () => {
    const s = await open()
    await typeInto(s.k, byLabel(s.k, 'First name') as Element, '')
    await openPart(s.k, 'Address')
    await press(s.k, 'Save')

    const box = byLabel(s.k, 'First name')
    assert.ok(box, 'the profile went back to the part with the refused field')
    assert.equal(s.k.w.document.activeElement, box)
  })

  it('puts the server’s sentence beside the field it names, and opens the part that holds it', async () => {
    const s = await open({
      respond: (call) => (call.method === 'PUT' ? { status: 0, message: 'The given data was invalid.', errors: { email: ['That email address is already used.'] }, __status: 422 } : undefined),
    })
    await typeInto(s.k, byLabel(s.k, 'Email') as Element, 'taken@example.test')
    await openPart(s.k, 'Address')
    await press(s.k, 'Save')

    assert.equal(s.saves().length, 1)
    const box = byLabel(s.k, 'Email')
    assert.ok(box, 'the profile went back to the part with the refused field')
    assert.equal(sentenceBeside(s.k, box), 'That email address is already used.')
    assert.equal(box.value, 'taken@example.test', 'what was typed is still there')
  })
})
