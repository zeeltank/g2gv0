import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure } from './my-talent-kit'
import { absent, KAVYA, NOT_ALLOWED, RAVI, TARA, fakeBulkBackend, hold, many, mountDialog, ticked } from './recruitment-bulk-kit'

/**
 * "Assign recruiter" on the ticked candidates: the REAL dialog, selector, confirm, hooks, service and API client in a fake browser; only `fetch` is a stand-in.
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
  const opened = await mountDialog('recruiter', candidates, options)
  active = opened
  return opened
}

const ASSIGN = '/talent/applications/bulk/recruiter'
const bulkWrites = (opened: Awaited<ReturnType<typeof open>>) => opened.screen.calls.filter((call) => call.method === 'POST')

describe('opening it', () => {
  it('names how many are ticked, asks the roster once, and offers Nobody and each person by name and role: no ids', async () => {
    const opened = await open()
    const { ui, screen } = opened

    assert.match(ui.text(), /Assign recruiter/)
    assert.match(ui.text(), /3 candidates selected\./)
    assert.deepEqual(screen.calls.map((call) => `${call.method} ${call.path.slice(call.path.indexOf('/talent'))}`), ['GET /talent/recruiters'])
    assert.equal(screen.calls[0].search, '', 'no subject in the address')

    const label = opened.k.all('label').find((candidate) => ui.textOf(candidate) === 'Recruiter')
    assert.ok(label, 'a visible label')
    assert.deepEqual(await ui.optionsOf('Recruiter'), ['Nobody (remove the recruiter)', 'Asha Rao (Recruiter)', 'Meera Shah (HR Manager)'])
    assert.ok(!ui.text().includes('7041'), 'no user id on screen')
    assert.equal(ui.button('Assign recruiter')?.hasAttribute('disabled'), true, 'nothing chosen, so nothing to assign')
  })

  it('says "1 candidate" for one', async () => {
    const { ui } = await open(ticked(RAVI))
    assert.match(ui.text(), /1 candidate selected\./)
  })

  it('shows a skeleton while the roster is on its way, then the selector', async () => {
    const gate = hold(releases)
    const { ui, k } = await open(ticked(KAVYA), {
      respond: async (call) => {
        if (call.path.endsWith('/talent/recruiters')) {
          await gate.promise
        }
        return undefined
      },
    })
    assert.match(ui.textOf(k.one('[aria-busy="true"]')), /Loading the recruiters…/)
    assert.equal(k.all('button[role="combobox"]').length, 0, 'no selector yet')
    gate.release()
    await k.tick(80)
    assert.equal(k.all('button[role="combobox"]').length, 1)
    absent(k.one('[aria-busy="true"]'))
  })

  it('a roster that cannot be loaded says so with Retry, and Retry loads it', async () => {
    let failing = true
    const { ui, k, screen } = await open(ticked(KAVYA), {
      respond: (call) => (call.path.endsWith('/talent/recruiters') && failing ? failure(500, 'The roster is not answering.') : undefined),
    })
    const alert = k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(ui.textOf(alert), /The list of recruiters could not be loaded\. The roster is not answering\./)
    assert.equal(k.all('button[role="combobox"]').length, 0)

    failing = false
    await ui.press('Retry', 100)
    assert.equal(k.all('button[role="combobox"]').length, 1, 'the retry loaded it')
    assert.equal(screen.calls.filter((call) => call.path.endsWith('/talent/recruiters')).length, 2)
  })

  it('a refused roster (403) says the person may not do this, and offers no Retry', async () => {
    const { ui } = await open(ticked(KAVYA), { backend: fakeBulkBackend({ canWrite: false }) })
    assert.match(ui.text(), /You do not have permission to assign recruiters\./)
    absent(ui.button('Retry'), 'asking again cannot change a refusal')
  })

  it('an empty roster still lets the person remove a recruiter, and says why the list is short', async () => {
    const { ui } = await open(ticked(KAVYA), { respond: (call) => (call.path.endsWith('/talent/recruiters') ? { status: 1, message: 'ok', data: [] } : undefined) })
    assert.match(ui.text(), /No one is on the hiring team as a recruiter yet\./)
    assert.deepEqual(await ui.optionsOf('Recruiter'), ['Nobody (remove the recruiter)'])
  })

  it('prints whatever role the server gives, so a role the organisation made reads as it was named', async () => {
    const { ui } = await open(ticked(KAVYA), {
      respond: (call) => (call.path.endsWith('/talent/recruiters')
        ? { status: 1, message: 'ok', data: [{ user_id: 7050, name: 'Nisha Rao', role: 'Talent partner' }, { user_id: 7051, name: 'Om Das', role: 'Interviewer' }] }
        : undefined),
    })
    assert.deepEqual(await ui.optionsOf('Recruiter'), ['Nobody (remove the recruiter)', 'Nisha Rao (Talent partner)', 'Om Das (Interviewer)'])
  })
})

describe('the limit', () => {
  it('200 are allowed (the roster is asked); 201 are refused with a sentence, and the server is asked NOTHING', async () => {
    const fine = await open(many(200))
    assert.equal(fine.screen.calls.length, 1, 'the roster')
    assert.equal(fine.ui.text().includes('at most 200'), false)
    fine.screen.restore()
    await disposeAll()

    const opened = await open(many(201))
    const alert = opened.k.one('[role="alert"]')
    assert.ok(alert)
    assert.match(opened.ui.textOf(alert), /You chose 201 candidates\. A recruiter can be assigned to at most 200 candidates at a time\. Untick 1 and try again\./)
    assert.equal(opened.screen.calls.length, 0, 'no request at all, not even the roster')
    assert.equal(opened.k.all('button[role="combobox"]').length, 0)
    absent(opened.ui.button('Assign recruiter'))
    await opened.ui.press('Close')
    assert.equal(opened.closed.count >= 1, true)
  })

  it('nobody ticked is refused too', async () => {
    const opened = await open([])
    assert.match(opened.ui.text(), /Tick at least one candidate first\./)
    assert.equal(opened.screen.calls.length, 0)
  })
})

describe('assigning', () => {
  it('asks first, with the count and the name; nothing is sent until the confirm; then sends exactly the ids and the person', async () => {
    const opened = await open()
    const { ui, screen, backend } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')

    const confirm = ui.alertDialog()
    assert.ok(confirm, 'a confirm is asked')
    assert.match(ui.textOf(confirm), /Assign Asha Rao to 3 candidates\?/)
    assert.equal(bulkWrites(opened).length, 0, 'nothing is sent before the confirm')

    await ui.pressInAlert('Assign recruiter', 100)
    const sent = bulkWrites(opened)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].path.slice(sent[0].path.indexOf('/talent')), ASSIGN)
    assert.deepEqual(sent[0].body, { application_ids: [5101, 5102, 5103], recruiter_id: 7041 })
    assert.equal(sent[0].search, '')
    assert.equal(screen.calls.filter((call) => call.method === 'POST').length, 1)
    assert.deepEqual(backend.state.applications.map((row) => row.recruiter_name), ['Asha Rao', 'Asha Rao', 'Asha Rao'])

    assert.match(ui.text(), /Asha Rao is now the recruiter for 3 candidates\./)
    assert.ok(ui.button('Close'))
    absent(ui.button('Assign recruiter'), 'the form is gone: it is done')
  })

  it('Cancel in the confirm sends nothing and keeps the choice', async () => {
    const opened = await open()
    const { ui } = opened
    await ui.choose('Recruiter', 'Meera Shah (HR Manager)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Cancel')

    absent(ui.alertDialog())
    assert.equal(bulkWrites(opened).length, 0)
    assert.match(ui.textOf(opened.k.one('button[role="combobox"]')), /Meera Shah/)
  })

  it('Nobody takes the recruiter off: the confirm says so, and `recruiter_id: null` is sent', async () => {
    const opened = await open(ticked(RAVI))
    const { ui, backend } = opened
    await ui.choose('Recruiter', 'Nobody (remove the recruiter)')
    await ui.press('Assign recruiter')
    assert.match(ui.textOf(ui.alertDialog()), /Remove the recruiter from 1 candidate\?/)
    await ui.pressInAlert('Remove recruiter', 100)

    assert.deepEqual(bulkWrites(opened)[0].body, { application_ids: [5102], recruiter_id: null })
    assert.equal(backend.state.applications[1].recruiter_name, null)
    assert.match(ui.text(), /The recruiter was removed from 1 candidate\./)
  })

  it('says which candidates were left alone, by name and with the reason', async () => {
    const opened = await open(ticked(KAVYA, RAVI), {
      respond: (call) => (call.method === 'POST' ? { __status: 200, status: 1, message: 'ok', data: { updated: 1, skipped: [{ application_id: 5102, reason: 'Already hired.' }] } } : undefined),
    })
    const { ui } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)

    assert.match(ui.text(), /Asha Rao is now the recruiter for 1 candidate\./)
    assert.match(ui.text(), /Left as they were \(1\)/)
    assert.match(ui.text(), /Ravi Menon: Already hired\./)
    assert.ok(!ui.text().includes('5102'), 'a name, never an id')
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
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    const confirmButton = ui.inAlert('Assign recruiter')!
    // Both presses land before React has drawn the disabled button: the guard is not the button.
    await k.act(async () => {
      confirmButton.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
      confirmButton.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await k.tick(40)
    assert.equal(bulkWrites(opened).length, 1, 'one request')
    assert.match(ui.textOf(ui.alertDialog()), /Working…/, 'the confirm says it is working')
    assert.equal(ui.inAlert('Working…')?.hasAttribute('disabled'), true)

    gate.release()
    await k.tick(100)
    assert.equal(bulkWrites(opened).length, 1)
    assert.match(ui.text(), /Asha Rao is now the recruiter for 1 candidate\./)
  })
})

describe('when it does not work', () => {
  it('a 422 is ONE sentence with no field name: what it says about the person is shown under the selector, in the server\'s words, and nothing is lost', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(422, 'Choose an active Recruiter or HR Manager from your hiring team.') : undefined),
    })
    const { ui, k } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)

    absent(ui.alertDialog(), 'the confirm is closed')
    const beside = k.all('[role="alert"]').filter((node) => ui.textOf(node) === 'Choose an active Recruiter or HR Manager from your hiring team.')
    assert.equal(beside.length, 1, 'said once, not twice')
    assert.ok(ui.besideBox(beside[0], k.one('button[role="combobox"]')), 'in the same field as the selector')
    assert.match(ui.textOf(k.one('button[role="combobox"]')), /Asha Rao/, 'the choice is still there')
    assert.ok(ui.button('Assign recruiter'), 'and the person can try again')
  })

  it('a sentence about the candidates is said on top, not under the selector', async () => {
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(422, 'Choose at most 200 candidates at a time.') : undefined) })
    const { ui, k } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)
    const alert = k.all('[role="alert"]').find((node) => ui.textOf(node) === 'Choose at most 200 candidates at a time.')
    assert.ok(alert)
    assert.ok(!ui.besideBox(alert, k.one('button[role="combobox"]')), 'on top: not in the selector field')
  })

  it('a server that names the field (a Laravel errors map) is believed too', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(422, 'The given data was invalid.', { recruiter_id: ['That person is not a recruiter in your organisation.'] }) : undefined),
    })
    const { ui, k } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)
    const beside = k.all('[role="alert"]').find((node) => ui.textOf(node) === 'That person is not a recruiter in your organisation.')
    assert.ok(ui.besideBox(beside, k.one('button[role="combobox"]')))
  })

  it('a 403 says the person may not do this', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(403, NOT_ALLOWED) : undefined),
    })
    const { ui, k } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)
    assert.match(ui.textOf(k.all('[role="alert"]')[0]), /You do not have permission to assign recruiters\./)
  })

  it('a server error is shown, the choice is kept, and pressing Assign again works', async () => {
    let failing = true
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' && failing ? failure(500, 'The server fell over.') : undefined),
    })
    const { ui, k } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)
    assert.match(ui.textOf(k.all('[role="alert"]')[0]), /The server fell over\./)
    assert.equal(bulkWrites(opened).length, 1)

    failing = false
    await ui.press('Assign recruiter')
    await ui.pressInAlert('Assign recruiter', 100)
    assert.equal(bulkWrites(opened).length, 2)
    assert.match(ui.text(), /Asha Rao is now the recruiter for 1 candidate\./)
  })

  it('a dropped connection says the connection could not be reached', async () => {
    const opened = await open(ticked(KAVYA), { backend: fakeBulkBackend() })
    const { ui, k, screen } = opened
    await ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    const real = globalThis.fetch
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    try {
      await ui.press('Assign recruiter')
      await ui.pressInAlert('Assign recruiter', 100)
    } finally {
      globalThis.fetch = real
    }
    assert.match(ui.textOf(k.all('[role="alert"]')[0]), /The server could not be reached\./)
    assert.equal(screen.calls.filter((call) => call.method === 'POST').length, 0, 'nothing reached the stand-in')
  })
})
