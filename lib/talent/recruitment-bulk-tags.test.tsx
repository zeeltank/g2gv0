import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure } from './my-talent-kit'
import { absent, KAVYA, NOT_ALLOWED, RAVI, TARA, fakeBulkBackend, hold, many, mountDialog, ticked } from './recruitment-bulk-kit'

/**
 * "Add tag" on the ticked candidates: the REAL dialog, hooks, service and API client in a fake browser; only `fetch` is a stand-in.
 */

let active: Awaited<ReturnType<typeof open>> | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.screen.restore()
  active = null
  await disposeAll()
})

async function open(candidates = ticked(KAVYA, RAVI, TARA), options: Parameters<typeof mountDialog>[2] = {}) {
  const opened = await mountDialog('tags', candidates, options)
  active = opened
  return opened
}

type Opened = Awaited<ReturnType<typeof open>>
const posts = (opened: Opened) => opened.screen.calls.filter((call) => call.method === 'POST')
const tagBox = (opened: Opened) => opened.ui.labelled('Add a tag') as HTMLInputElement
const chip = (opened: Opened, label: string) => opened.k.all('button').find((button) => opened.ui.textOf(button).startsWith(label))
const pressChip = async (opened: Opened, label: string) => {
  const found = chip(opened, label)
  assert.ok(found, `a button for "${label}": ${opened.ui.text().slice(0, 400)}`)
  await opened.k.click(found)
  await opened.k.tick(30)
}
const typeTag = async (opened: Opened, text: string) => {
  await opened.ui.type(tagBox(opened), text)
}
const group = (opened: Opened, name: string) => opened.k.one(`[role="group"][aria-label="${name}"]`)

describe('opening it', () => {
  it('names how many are ticked, labels the box, asks the tags in use once, and shows them with their counts', async () => {
    const opened = await open()
    const { ui, screen } = opened

    assert.match(ui.text(), /Add or remove tags/)
    assert.match(ui.text(), /3 candidates selected\./)
    assert.ok(tagBox(opened), 'a visible label "Add a tag" points at the box')
    assert.deepEqual(screen.calls.map((call) => `${call.method} ${call.path.slice(call.path.indexOf('/talent'))}`), ['GET /talent/application-tags'])
    assert.equal(screen.calls[0].search, '')
    assert.match(ui.textOf(group(opened, 'Tags already in use')), /Strong fit \(4\) Hold \(2\)/)
    assert.match(ui.text(), /Up to 40 characters: letters, numbers, spaces and - _ \/ & \./, 'the rule is said before it is broken')
    assert.equal(ui.button('Apply tags')?.hasAttribute('disabled'), true, 'nothing to apply yet')
  })

  it('offers to remove only the tags the ticked candidates have, with how many of them have each', async () => {
    const opened = await open()
    assert.match(opened.ui.textOf(group(opened, 'Tags to remove')), /Strong fit \(2 of 3\)/)
    assert.match(opened.ui.textOf(group(opened, 'Tags to remove')), /Hold \(1 of 3\)/)
    assert.ok(!opened.ui.textOf(group(opened, 'Tags to remove')).includes('Referral'))
  })

  it('says so when none of the ticked candidates has a tag', async () => {
    const opened = await open(ticked(RAVI))
    assert.match(opened.ui.text(), /This candidate has no tags\./)
    opened.screen.restore()
    await disposeAll()
    const two = await open(ticked(RAVI, { ...RAVI, id: 5199, first_name: 'Kiran' }))
    assert.match(two.ui.text(), /None of these candidates has a tag\./)
  })

  it('shows skeletons while the tags are on their way; an error with Retry that loads them; a refusal with no Retry but the box still works', async () => {
    const gate = hold(releases)
    let failing = false
    const opened = await open(ticked(KAVYA), {
      respond: async (call) => {
        if (call.path.endsWith('/talent/application-tags')) {
          await gate.promise
          return failing ? failure(500, 'The tag store is not answering.') : undefined
        }
        return undefined
      },
    })
    assert.match(opened.ui.textOf(opened.k.one('[aria-busy="true"]')), /Loading the tags in use…/)
    gate.release()
    await opened.k.tick(80)
    absent(opened.k.one('[aria-busy="true"]'))
    assert.match(opened.ui.text(), /Strong fit \(4\)/)

    opened.screen.restore()
    await disposeAll()
    failing = true
    const broken = await open(ticked(KAVYA), { respond: (call) => (call.path.endsWith('/talent/application-tags') ? failure(500, 'The tag store is not answering.') : undefined) })
    assert.match(broken.ui.text(), /The tags in use could not be loaded\. The tag store is not answering\./)
    assert.ok(broken.ui.button('Retry'))
    assert.ok(tagBox(broken), 'a tag can still be typed')

    broken.screen.restore()
    await disposeAll()
    const refused = await open(ticked(KAVYA), { backend: fakeBulkBackend({ canWrite: false }) })
    assert.match(refused.ui.text(), /You may not see the tags in use, but you can still type one\./)
    absent(refused.ui.button('Retry'))
  })
})

describe('the limit', () => {
  it('200 are allowed; 201 are refused with a sentence and the server is asked NOTHING', async () => {
    const fine = await open(many(200))
    assert.equal(fine.screen.calls.length, 1, 'the tags in use')
    fine.screen.restore()
    await disposeAll()

    const opened = await open(many(201))
    assert.match(opened.ui.textOf(opened.k.one('[role="alert"]')), /You chose 201 candidates\. Tags can be changed for at most 200 candidates at a time\. Untick 1 and try again\./)
    assert.equal(opened.screen.calls.length, 0)
    absent(tagBox(opened))
    absent(opened.ui.button('Apply tags'))
  })
})

describe('writing a tag, on the client, in the server\'s words', () => {
  const sentence = {
    chars: 'The tag "Hot!" can only contain letters, numbers, spaces and - _ / & .',
    long: `The tag "${'a'.repeat(40)}..." is longer than 40 characters.`,
  }

  it('a mark that is not allowed is said beside the box, nothing is added and nothing is sent', async () => {
    const opened = await open()
    await typeTag(opened, 'Hot!')
    await opened.ui.press('Add')
    assert.equal(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === sentence.chars), true)
    absent(group(opened, 'Tags to add'), 'nothing was added')
    assert.equal(posts(opened).length, 0)
    assert.equal(tagBox(opened).getAttribute('aria-invalid'), 'true')
  })

  it('41 characters is refused with the count; 40 is added', async () => {
    const opened = await open()
    await typeTag(opened, 'a'.repeat(41))
    await opened.ui.press('Add')
    assert.equal(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === sentence.long), true)

    await typeTag(opened, 'a'.repeat(40))
    await opened.ui.press('Add')
    assert.match(opened.ui.textOf(group(opened, 'Tags to add')), /a{40}/)
    assert.equal(tagBox(opened).value, '', 'the box is empty again')
  })

  it('Enter in the box adds the tag; a second copy (whatever its capitals) is refused', async () => {
    const opened = await open()
    await typeTag(opened, 'Referral')
    await opened.k.press('Enter', tagBox(opened))
    assert.match(opened.ui.textOf(group(opened, 'Tags to add')), /Referral/)
    await typeTag(opened, ' referral ')
    await opened.k.press('Enter', tagBox(opened))
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'That tag is already in the list to add.'))
    assert.equal(opened.k.all('[aria-label="Tags to add"] li').length, 1)
  })

  it('the Add button is off while the box is empty, and Apply with only spaces in the box does nothing', async () => {
    const opened = await open()
    assert.equal(opened.ui.button('Add')?.hasAttribute('disabled'), true)
    await typeTag(opened, '   ')
    assert.equal(opened.ui.button('Add')?.hasAttribute('disabled'), true)
    assert.equal(opened.ui.button('Apply tags')?.hasAttribute('disabled'), true)
  })

  it('a tag picked from those in use is added to the list and leaves the suggestions', async () => {
    const opened = await open()
    await pressChip(opened, 'Hold')
    assert.match(opened.ui.textOf(group(opened, 'Tags to add')), /Hold/)
    assert.ok(!opened.ui.textOf(group(opened, 'Tags already in use')).includes('Hold'))
    assert.match(opened.ui.textOf(group(opened, 'Tags already in use')), /Strong fit \(4\)/)
  })

  it('the same tag cannot be both added and removed', async () => {
    const opened = await open()
    await pressChip(opened, 'Hold (1 of 3)') // marks it to be removed
    await typeTag(opened, 'hold')
    await opened.ui.press('Add')
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'That tag is marked to be removed. Unmark it first.'))
    absent(group(opened, 'Tags to add'))

    const removing = opened.k.all('button').find((button) => button.getAttribute('aria-pressed') === 'true')
    assert.ok(removing, 'the tag is still marked to be removed')
  })

  it('no more than 10 tags can be added at once (the most a candidate can have)', async () => {
    const opened = await open()
    for (let index = 1; index <= 10; index += 1) {
      await typeTag(opened, `Tag ${index}`)
      await opened.ui.press('Add', 20)
    }
    assert.equal(opened.k.all('[aria-label="Tags to add"] li').length, 10)
    await typeTag(opened, 'One too many')
    await opened.ui.press('Add')
    assert.ok(opened.k.all('[role="alert"]').some((node) => /at most 10 tags at a time/.test(opened.ui.textOf(node))))
    assert.equal(opened.k.all('[aria-label="Tags to add"] li').length, 10)
  })

  it('a tag in the list to add can be taken back out again', async () => {
    const opened = await open()
    await typeTag(opened, 'Referral')
    await opened.ui.press('Add')
    const take = opened.k.one('button[aria-label="Do not add Referral"]')
    assert.ok(take, 'a labelled button to take it out')
    await opened.k.click(take)
    await opened.k.tick(20)
    absent(group(opened, 'Tags to add'))
    assert.equal(opened.ui.button('Apply tags')?.hasAttribute('disabled'), true)
  })
})

describe('applying', () => {
  it('sends exactly the ids, what is added and what is removed; then says what changed, and the candidates left alone by name', async () => {
    const opened = await open(ticked(KAVYA, RAVI, TARA), {
      respond: (call) => (call.method === 'POST' ? { __status: 200, status: 1, message: 'ok', data: { updated: 2, skipped: [{ application_id: 5102, reason: 'This candidate already has the most tags allowed.' }] } } : undefined),
    })
    const { ui } = opened
    await pressChip(opened, 'Hold (1 of 3)')
    await typeTag(opened, 'Referral')
    await ui.press('Add')
    await pressChip(opened, 'Strong fit (4)') // from the suggestions: adds
    await ui.press('Apply tags', 100)

    const sent = posts(opened)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].path.slice(sent[0].path.indexOf('/talent')), '/talent/applications/bulk/tags')
    assert.deepEqual(sent[0].body, { application_ids: [5101, 5102, 5103], add: ['Referral', 'Strong fit'], remove: ['Hold'] })
    assert.equal(sent[0].search, '')

    assert.match(ui.text(), /Tags changed for 2 candidates\. Added: Referral, Strong fit\. Removed: Hold\./)
    assert.match(ui.text(), /Ravi Menon: This candidate already has the most tags allowed\./)
    assert.ok(ui.button('Close'))
    absent(ui.button('Apply tags'))
  })

  it('what is still typed in the box when Apply is pressed counts: it is checked, added and sent, not dropped', async () => {
    const opened = await open(ticked(KAVYA))
    await typeTag(opened, ' Fast track ')
    await opened.ui.press('Apply tags', 100)
    assert.deepEqual(posts(opened)[0].body, { application_ids: [5101], add: ['Fast track'] })
  })

  it('and if what is typed breaks the rule, Apply says so and sends nothing', async () => {
    const opened = await open(ticked(KAVYA))
    await pressChip(opened, 'Hold (1 of 1)')
    await typeTag(opened, 'Bad#tag')
    await opened.ui.press('Apply tags')
    assert.equal(posts(opened).length, 0)
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'The tag "Bad#tag" can only contain letters, numbers, spaces and - _ / & .'))
  })

  it('only removing is a request with `remove` and no `add`', async () => {
    const opened = await open(ticked(KAVYA))
    await pressChip(opened, 'Hold (1 of 1)')
    await opened.ui.press('Apply tags', 100)
    assert.deepEqual(posts(opened)[0].body, { application_ids: [5101], remove: ['Hold'] })
  })

  it('a second press while the first is on its way sends ONE request', async () => {
    const gate = hold(releases)
    const opened = await open(ticked(KAVYA), {
      respond: async (call) => {
        if (call.method === 'POST') await gate.promise
        return undefined
      },
    })
    const { ui, k } = opened
    await typeTag(opened, 'Referral')
    await ui.press('Add')
    const apply = ui.button('Apply tags')!
    await k.act(async () => {
      apply.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
      apply.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await k.tick(40)
    assert.equal(posts(opened).length, 1)
    assert.equal(ui.button('Applying…')?.hasAttribute('disabled'), true)

    gate.release()
    await k.tick(100)
    assert.equal(posts(opened).length, 1)
    assert.match(ui.text(), /Tags changed for 1 candidate\./)
  })
})

describe('when it does not work', () => {
  it('a 422 is ONE sentence with no field name: a sentence about tags is shown beside the box, in the server\'s words, and the lists are kept', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(422, 'The same tag cannot be added and removed in one go.') : undefined),
    })
    const { ui, k } = opened
    await typeTag(opened, 'Reserved')
    await ui.press('Add')
    await ui.press('Apply tags', 100)

    const beside = k.all('[role="alert"]').filter((node) => ui.textOf(node) === 'The same tag cannot be added and removed in one go.')
    assert.equal(beside.length, 1, 'said once, not twice')
    assert.ok(ui.besideBox(beside[0], tagBox(opened)), 'in the field of the box')
    assert.match(ui.textOf(group(opened, 'Tags to add')), /Reserved/, 'the list to add is kept')
    assert.equal(posts(opened).length, 1)
  })

  it('a sentence about the number of candidates is said on top of the dialog, not beside the box', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(422, 'Choose at most 200 candidates at a time.') : undefined),
    })
    await typeTag(opened, 'Reserved')
    await opened.ui.press('Add')
    await opened.ui.press('Apply tags', 100)
    const alert = opened.k.all('[role="alert"]').find((node) => opened.ui.textOf(node) === 'Choose at most 200 candidates at a time.')
    assert.ok(alert)
    assert.ok(!opened.ui.besideBox(alert, tagBox(opened)), 'on top: not in the field of the box')
  })

  it('a server that names the field (a Laravel errors map) is believed too', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(422, 'The given data was invalid.', { 'add.0': ['That tag is reserved.'] }) : undefined),
    })
    await typeTag(opened, 'Reserved')
    await opened.ui.press('Add')
    await opened.ui.press('Apply tags', 100)
    const beside = opened.k.all('[role="alert"]').find((node) => opened.ui.textOf(node) === 'That tag is reserved.')
    assert.ok(beside)
    assert.ok(opened.ui.besideBox(beside, tagBox(opened)))
  })

  it('a 403 says the person may not do this, and keeps what they chose', async () => {
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(403, NOT_ALLOWED) : undefined) })
    await typeTag(opened, 'Referral')
    await opened.ui.press('Add')
    await opened.ui.press('Apply tags', 100)
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'You do not have permission to change tags.'))
    assert.match(opened.ui.textOf(group(opened, 'Tags to add')), /Referral/)
  })

  it('a server error is shown, and Apply tags works again', async () => {
    let failing = true
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' && failing ? failure(500, 'The server fell over.') : undefined) })
    await typeTag(opened, 'Referral')
    await opened.ui.press('Add')
    await opened.ui.press('Apply tags', 100)
    assert.ok(opened.k.all('[role="alert"]').some((node) => /The server fell over\./.test(opened.ui.textOf(node))))

    failing = false
    await opened.ui.press('Apply tags', 100)
    assert.equal(posts(opened).length, 2)
    assert.match(opened.ui.text(), /Tags changed for 1 candidate\./)
  })
})
