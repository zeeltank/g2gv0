import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure } from './my-talent-kit'
import { absent, KAVYA, MAIL_GATE_REASON, NOMAIL, NOT_ALLOWED, RAVI, TARA, fakeBulkBackend, hold, many, mountDialog, ticked } from './recruitment-bulk-kit'

/**
 * "Send email" to the ticked candidates: the REAL dialog, confirm, selector, hooks, service and API client in a fake browser; only `fetch` is a stand-in, and it
 * never sends anything: it records what it was asked to send. Every address is on the reserved `.invalid` domain.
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
  const opened = await mountDialog('email', candidates, options)
  active = opened
  return opened
}

type Opened = Awaited<ReturnType<typeof open>>
const posts = (opened: Opened) => opened.screen.calls.filter((call) => call.method === 'POST')
const subjectBox = (opened: Opened) => opened.ui.labelled('Subject') as HTMLInputElement
const messageBox = (opened: Opened) => opened.ui.labelled('Message') as HTMLTextAreaElement

async function compose(opened: Opened, subject = 'Next steps', message = 'Dear {candidate_name}, thank you for applying for {position}.') {
  await opened.ui.type(subjectBox(opened), subject)
  await opened.ui.type(messageBox(opened), message)
}

/** Writes the e-mail, asks to review it and confirms. */
async function sendIt(opened: Opened, subject?: string, message?: string) {
  await compose(opened, subject, message)
  await opened.ui.press('Review and send')
  await opened.ui.pressInAlert('Send e-mail', 120)
}

describe('opening it', () => {
  it('has a labelled subject, a labelled message, an "Insert a detail" selector and a live count, and asks the server for nothing', async () => {
    const opened = await open()
    const { ui, screen } = opened

    assert.match(ui.text(), /Send e-mail/)
    assert.match(ui.text(), /3 candidates selected\./)
    assert.ok(subjectBox(opened), 'a visible label "Subject"')
    assert.ok(messageBox(opened), 'a visible label "Message"')
    assert.deepEqual(await ui.optionsOf('Insert a detail'), ['Candidate name', 'Position', 'Company name'])
    assert.match(ui.text(), /This will go to 3 candidates\./)
    assert.match(ui.text(), /Each candidate gets their own e-mail\./)
    assert.equal(screen.calls.length, 0, 'opening it asks the server nothing')
    assert.equal(subjectBox(opened).getAttribute('maxlength'), '150')
    assert.equal(messageBox(opened).getAttribute('maxlength'), '5000')
  })

  it('the count is in words for one candidate too', async () => {
    const opened = await open(ticked(RAVI))
    assert.match(opened.ui.text(), /This will go to 1 candidate\./)
  })
})

describe('the limit', () => {
  it('50 are allowed; 51 are refused with a sentence before any request, and there is no form', async () => {
    const fine = await open(many(50))
    assert.match(fine.ui.text(), /This will go to 50 candidates\./)
    fine.screen.restore()
    await disposeAll()

    const opened = await open(many(51))
    assert.match(opened.ui.textOf(opened.k.one('[role="alert"]')), /You chose 51 candidates\. An e-mail can go to at most 50 candidates at a time\. Untick 1 and try again\./)
    assert.equal(opened.screen.calls.length, 0)
    absent(subjectBox(opened))
    absent(opened.ui.button('Review and send'))
    await opened.ui.press('Close')
    assert.equal(opened.closed.count >= 1, true)
  })

  it('nobody ticked is refused too', async () => {
    const opened = await open([])
    assert.match(opened.ui.text(), /Tick at least one candidate first\./)
    assert.equal(opened.screen.calls.length, 0)
  })
})

describe('inserting a detail', () => {
  it('puts the detail at the cursor, in place of what is selected, and keeps the cursor after it', async () => {
    const opened = await open()
    const { ui, k } = opened
    await ui.type(messageBox(opened), 'Dear , welcome.')
    messageBox(opened).focus()
    messageBox(opened).setSelectionRange(5, 5)
    await ui.choose('Insert a detail', 'Candidate name')
    assert.equal(messageBox(opened).value, 'Dear {candidate_name}, welcome.')
    assert.equal(messageBox(opened).selectionStart, 5 + '{candidate_name}'.length)

    messageBox(opened).setSelectionRange(0, 4)
    await ui.choose('Insert a detail', 'Company name')
    assert.equal(messageBox(opened).value, '{company_name} {candidate_name}, welcome.')
    void k
  })

  it('at the end of an empty message when nothing was clicked in yet', async () => {
    const opened = await open()
    await opened.ui.choose('Insert a detail', 'Position')
    assert.equal(messageBox(opened).value, '{position}')
  })
})

describe('reviewing and sending', () => {
  it('both boxes must hold something: each says what is missing beside itself, and nothing is asked', async () => {
    const opened = await open()
    await opened.ui.press('Review and send')
    const alerts = opened.k.all('[role="alert"]').map((node) => opened.ui.textOf(node))
    assert.ok(alerts.includes('Write a subject.'))
    assert.ok(alerts.includes('Write a message.'))
    absent(opened.ui.alertDialog(), 'no confirm until it is complete')
    assert.equal(posts(opened).length, 0)

    await opened.ui.type(subjectBox(opened), 'Hello')
    assert.equal(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'Write a subject.'), false, 'the sentence goes when the person starts writing')
  })

  it('THE CONFIRM GATES THE SEND: it says "one by one" and "cannot be undone", names the count, and nothing is sent before it is accepted', async () => {
    const opened = await open()
    await compose(opened)
    await opened.ui.press('Review and send')

    const confirm = opened.ui.alertDialog()
    assert.ok(confirm, 'a confirm is asked')
    assert.match(opened.ui.textOf(confirm), /Send this e-mail to 3 candidates\?/)
    assert.match(opened.ui.textOf(confirm), /It is sent to each candidate one by one, and it cannot be undone\./)
    assert.equal(posts(opened).length, 0, 'nothing has been sent')

    await opened.ui.pressInAlert('Cancel')
    absent(opened.ui.alertDialog())
    assert.equal(posts(opened).length, 0, 'cancelling sends nothing')
    assert.equal(subjectBox(opened).value, 'Next steps', 'and the text is still there')
    assert.equal(opened.backend.state.mails.length, 0)
  })

  it('sends exactly the ids, the subject and the message, then lists EVERY candidate in words with a summary', async () => {
    const opened = await open(ticked(KAVYA, RAVI, NOMAIL), { backend: fakeBulkBackend({ applications: [KAVYA, RAVI, NOMAIL] }) })
    await sendIt(opened)

    const sent = posts(opened)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].path.slice(sent[0].path.indexOf('/talent')), '/talent/applications/bulk/email')
    assert.deepEqual(sent[0].body, { application_ids: [5101, 5102, 5104], subject: 'Next steps', body: 'Dear {candidate_name}, thank you for applying for {position}.' })
    assert.equal(sent[0].search, '')

    const { ui, k } = opened
    assert.match(ui.text(), /Sent to 2 of 3 candidates\. 1 not sent\./)
    const rows = k.all('ul[aria-label="What happened to each candidate"] li').map((row) => ui.textOf(row))
    assert.deepEqual(rows, ['Kavya Iyer Sent', 'Ravi Menon Sent', 'Nila Verma Not sent: No valid e-mail address.'])
    assert.ok(ui.button('Close'))
    absent(ui.button('Review and send'), 'the form is gone: it is done')
    assert.ok(!ui.text().includes('5104'), 'names, never ids')
  })

  it('a candidate whose mail could not be sent is said so in plain words, with the short reason', async () => {
    const opened = await open(ticked(KAVYA, RAVI), {
      respond: (call) =>
        call.method === 'POST'
          ? {
              __status: 200,
              status: 1,
              message: 'ok',
              data: {
                batch_id: 'b',
                counts: { sent: 1, not_sent: 0, failed: 1 },
                mail_open: true,
                results: [
                  { application_id: 5101, name: 'Kavya Iyer', result: 'sent', reason: null },
                  { application_id: 5102, name: 'Ravi Menon', result: 'failed', reason: 'The e-mail service did not accept it.' },
                ],
              },
            }
          : undefined,
    })
    await sendIt(opened)
    const rows = opened.k.all('ul[aria-label="What happened to each candidate"] li').map((row) => opened.ui.textOf(row))
    assert.deepEqual(rows, ['Kavya Iyer Sent', 'Ravi Menon Could not be sent: The e-mail service did not accept it.'])
    assert.match(opened.ui.text(), /Sent to 1 of 2 candidates\. 1 could not be sent\./)
  })

  it('WHEN THE ORGANISATION\'S E-MAIL IS OFF: nothing is reported as sent, the dialog says so plainly, and the subject and the message are kept', async () => {
    const opened = await open(ticked(KAVYA, RAVI), { backend: fakeBulkBackend({ mailOpen: false }) })
    await sendIt(opened, 'Interview invitation', 'Hello {candidate_name}, please come on Monday.')

    const { ui, k } = opened
    assert.equal(posts(opened).length, 1, 'the server was asked, and answered')
    assert.equal(opened.backend.state.mails.length, 0, 'and nothing went out')
    const alert = k.all('[role="alert"]').find((node) => ui.textOf(node).startsWith("Your organisation's e-mail is switched off, so nothing was sent."))
    assert.ok(alert, 'the sentence is on the page')
    assert.equal(/\bSent\b/.test(ui.text().replace("Your organisation's e-mail is switched off, so nothing was sent.", '')), false, 'nothing says "Sent"')
    assert.equal(k.all('ul[aria-label="What happened to each candidate"]').length, 0, 'no list of results')
    assert.equal(subjectBox(opened).value, 'Interview invitation', 'the subject is kept')
    assert.equal(messageBox(opened).value, 'Hello {candidate_name}, please come on Monday.', 'the message is kept')
    assert.ok(ui.button('Review and send'), 'and it can be sent again')
    absent(ui.alertDialog())
  })

  it('a double press of the confirm sends ONE request, and the confirm stays until the answer', async () => {
    const gate = hold(releases)
    const opened = await open(ticked(KAVYA), {
      respond: async (call) => {
        if (call.method === 'POST') await gate.promise
        return undefined
      },
    })
    const { ui, k } = opened
    await compose(opened)
    await ui.press('Review and send')
    const confirmButton = ui.inAlert('Send e-mail')!
    await k.act(async () => {
      confirmButton.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
      confirmButton.dispatchEvent(new k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await k.tick(40)
    assert.equal(posts(opened).length, 1)
    assert.match(ui.textOf(ui.alertDialog()), /Working…/)
    assert.equal(opened.backend.state.mails.length, 0, 'still on its way')

    gate.release()
    await k.tick(100)
    assert.equal(posts(opened).length, 1)
    assert.equal(opened.backend.state.mails.length, 1)
    assert.match(ui.text(), /Sent to 1 of 1 candidate\./)
  })
})

describe('when it does not work', () => {
  it('a 422 is ONE sentence with no field name: an unknown detail is shown beside the message, in the server\'s words, and the text is kept', async () => {
    const opened = await open()
    await sendIt(opened, 'Hello', 'Dear {candidate_nmae}, welcome.')
    const { ui, k } = opened

    const sentence = 'These details are not known: {candidate_nmae}. You can use {candidate_name}, {position} and {company_name}.'
    const beside = k.all('[role="alert"]').filter((node) => ui.textOf(node) === sentence)
    assert.equal(beside.length, 1, 'said once, not twice')
    assert.ok(ui.besideBox(beside[0], messageBox(opened)), 'in the field of the message')
    assert.ok(!ui.besideBox(beside[0], subjectBox(opened)), 'and not in the subject')
    assert.equal(messageBox(opened).value, 'Dear {candidate_nmae}, welcome.', 'the text is kept')
    assert.equal(subjectBox(opened).value, 'Hello')
    absent(ui.alertDialog())
    assert.equal(opened.backend.state.mails.length, 0)
  })

  it('a sentence about the subject is shown beside the subject; one about the number of candidates is said on top', async () => {
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(422, 'The subject cannot contain line breaks.') : undefined) })
    await sendIt(opened)
    const beside = opened.k.all('[role="alert"]').find((node) => opened.ui.textOf(node) === 'The subject cannot contain line breaks.')
    assert.ok(beside)
    assert.ok(opened.ui.besideBox(beside, subjectBox(opened)), 'in the field of the subject')
    assert.ok(!opened.ui.besideBox(beside, messageBox(opened)), 'and not in the message')

    opened.screen.restore()
    await disposeAll()
    const top = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(422, 'Choose at most 50 candidates at a time.') : undefined) })
    await sendIt(top)
    const alert = top.k.all('[role="alert"]').find((node) => top.ui.textOf(node) === 'Choose at most 50 candidates at a time.')
    assert.ok(alert)
    assert.ok(!top.ui.besideBox(alert, subjectBox(top)) && !top.ui.besideBox(alert, messageBox(top)), 'on top: in neither field')
  })

  it('a server that names the field (a Laravel errors map) is believed too', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) => (call.method === 'POST' ? failure(422, 'The given data was invalid.', { subject: ['The subject is not allowed.'] }) : undefined),
    })
    await sendIt(opened)
    const beside = opened.k.all('[role="alert"]').find((node) => opened.ui.textOf(node) === 'The subject is not allowed.')
    assert.ok(opened.ui.besideBox(beside, subjectBox(opened)))
  })

  it('when the e-mails went out but the record could not be saved, the person is told', async () => {
    const opened = await open(ticked(KAVYA), {
      respond: (call) =>
        call.method === 'POST'
          ? { __status: 200, status: 1, message: 'ok', data: { batch_id: 'b', counts: { sent: 1, not_sent: 0, failed: 0 }, mail_open: true, logged: false, results: [{ application_id: 5101, name: 'Kavya Iyer', result: 'sent', reason: null }] } }
          : undefined,
    })
    await sendIt(opened)
    assert.match(opened.ui.text(), /Sent to 1 of 1 candidate\./)
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'The e-mails went out, but the record of them could not be saved. Tell your administrator.'))
  })

  it('a 403 says the person may not send e-mail to candidates', async () => {
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(403, NOT_ALLOWED) : undefined) })
    await sendIt(opened)
    assert.ok(opened.k.all('[role="alert"]').some((node) => opened.ui.textOf(node) === 'You do not have permission to send e-mail to candidates.'))
    assert.equal(subjectBox(opened).value, 'Next steps')
  })

  it('too many sends in a minute (429) says to wait, and does not say that e-mails may have gone out', async () => {
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(429, 'Too Many Attempts.') : undefined) })
    await sendIt(opened)
    const text = opened.k.all('[role="alert"]').map((node) => opened.ui.textOf(node)).join(' | ')
    assert.match(text, /You are doing that too often\. Wait a minute and try again\./)
    assert.ok(!/may already have gone out/.test(text))
  })

  it('a server error says some e-mails may already have gone out, so the person checks before sending again; the text is kept', async () => {
    const opened = await open(ticked(KAVYA), { respond: (call) => (call.method === 'POST' ? failure(500, 'The mail server fell over.') : undefined) })
    await sendIt(opened)
    const alert = opened.k.all('[role="alert"]').find((node) => /The mail server fell over\./.test(opened.ui.textOf(node)))
    assert.ok(alert)
    assert.match(opened.ui.textOf(alert), /Some e-mails may already have gone out, so check before you send again\./)
    assert.equal(messageBox(opened).value, 'Dear {candidate_name}, thank you for applying for {position}.')
    assert.ok(opened.ui.button('Review and send'), 'and it can be tried again')
  })

  it('a dropped connection is said to be unreachable, with the same care about what may have gone out', async () => {
    const opened = await open(ticked(KAVYA))
    await compose(opened)
    await opened.ui.press('Review and send')
    const real = globalThis.fetch
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    try {
      await opened.ui.pressInAlert('Send e-mail', 100)
    } finally {
      globalThis.fetch = real
    }
    const alert = opened.k.all('[role="alert"]').find((node) => /The server could not be reached\./.test(opened.ui.textOf(node)))
    assert.ok(alert)
    assert.match(opened.ui.textOf(alert), /may already have gone out/)
  })

  it('a message with no address behind it is "Not sent" and never "Sent"', async () => {
    const opened = await open(ticked(NOMAIL), { backend: fakeBulkBackend({ applications: [NOMAIL] }) })
    await sendIt(opened)
    assert.match(opened.ui.text(), /Sent to 0 of 1 candidate\. 1 not sent\./)
    assert.match(opened.ui.text(), /Nila Verma Not sent: No valid e-mail address\./)
    assert.equal(MAIL_GATE_REASON.length > 0, true)
  })
})
