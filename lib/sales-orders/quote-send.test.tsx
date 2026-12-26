import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { screenKit, type Call } from '../leads/screen-kit'
import { movesToSent, quoteEmailDefaults, sendBlockedReason, sendNotice } from './quote-actions'
import { EVERYTHING, openQuote, quote, SAVED_LINE, type QuoteScreen, type World } from './quote-harness'

/**
 * "Send quote" on a quote's page (chain effort, W1), first as rules (lib/sales-orders/quote-actions.ts) and then as a person meets it: the REAL page, the REAL e-mail dialog, the real sidebar
 * hook and service client, only the network replaced. No message leaves this test: the compose answer is made up.
 *
 * What a person must be able to rely on: a button that opens the CRM e-mail dialog with the contact's address, a subject and a plain-text summary of the quote already written (no PDF);
 * an e-mail linked to the contact first and the opportunity second; the quote marked Sent ONLY when the server says the e-mail was sent (a queued, failed or refused e-mail leaves the stage
 * alone and the notice says so); and the seven other pages that host the same dialog keep working exactly as before.
 */

const path = (call: Call): string => call.path.replace(/^.*\/crm/, '/crm')
const writes = (s: QuoteScreen): string[] => s.writes().map((c) => `${c.method} ${path(c)}`)

const email = (status: string) => ({ id: '5', legacyId: null, subject: 'Quote Q-0007: Hillcrest ERP rollout', body: 'x', toAddress: 'priya@hillcrest.example.edu', templateId: null, templateName: null, status, sentAt: null, failureReason: null, assignedTo: null, createdBy: '2', createdAt: null, updatedAt: null })

/** A world whose compose answer is `status` (and whose quote update succeeds). */
function world(status: string, message: string, over: World = {}): World {
  return {
    respond: (call) => {
      if (call.method === 'POST' && call.path.endsWith('/crm/emails/compose')) return { status: 1, message, data: email(status) }
      if (call.method === 'PUT' && call.path.endsWith('/crm/quotes/7')) return { status: 1, message: 'Quote updated.', data: quote({ quoteStage: (call.body as { quoteStage?: string }).quoteStage ?? 'Draft' }) }
      return undefined
    },
    ...over,
  }
}

async function until(s: QuoteScreen, ok: () => boolean, what: string) {
  const stop = Date.now() + 3000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await s.k.tick(20)
  }
}

async function openDialog(status: string, message: string, over: World = {}) {
  const s = await openQuote(world(status, message, over))
  const button = s.header('button[data-send-quote]')
  assert.ok(button, 'the Send quote button is drawn')
  await s.k.click(button)
  await until(s, () => s.k.one('[role="dialog"]') !== null, 'the e-mail dialog')
  await s.k.tick(40)
  return s
}

const field = (s: QuoteScreen, id: string) => s.k.one(`#${id}`) as HTMLInputElement | HTMLTextAreaElement | null

async function send(s: QuoteScreen) {
  await s.k.click(s.dialogButton('Send')!)
}

describe('the words of a quote\'s e-mail', () => {
  const header = { quoteNo: 'Q-0007', subject: 'Hillcrest ERP rollout', currency: 'INR', total: 1180, validTill: '2027-01-31' }
  const lines = [
    { description: 'ScholarClone ERP', quantity: 2, unitPrice: 500, lineTotal: 1000 },
    { description: null, quantity: 1.5, unitPrice: 120, lineTotal: 180 },
  ]

  it('starts from a plain-text summary: a greeting, the items, the total, the date it is valid till and a closing line', () => {
    const { subject, body } = quoteEmailDefaults(header, 'Priya Sharma', lines)
    assert.equal(subject, 'Quote Q-0007: Hillcrest ERP rollout')
    assert.equal(body, [
      'Hello Priya Sharma,', '',
      'Here is our quote Q-0007 - Hillcrest ERP rollout.', '',
      'Items', '- 2 x ScholarClone ERP at INR 500.00 = INR 1,000.00', '- 1.5 x Item at INR 120.00 = INR 180.00', '',
      'Total: INR 1,180.00', 'Valid till: 2027-01-31', '',
      'Please reply to this e-mail if you would like to go ahead, or if you have any questions.',
    ].join('\n'))
  })

  it('copes with a quote that has no number, no contact name, no currency, no date and no lines, and keeps the subject within the server\'s 255 characters', () => {
    const bare = quoteEmailDefaults({ quoteNo: null, subject: 'A'.repeat(300), currency: null, total: 0, validTill: null }, null, [])
    assert.equal(bare.subject.length, 255)
    assert.ok(bare.subject.startsWith('Quote: AAAA'))
    assert.ok(bare.body.startsWith('Hello,\n\nHere is our quote - '))
    assert.ok(!bare.body.includes('Items'))
    assert.ok(!bare.body.includes('Valid till'))
    assert.ok(bare.body.includes('Total: 0.00'))
  })

  it('moves a quote to Sent only from the stages before Sent', () => {
    for (const stage of ['Draft', 'draft', ' Revised ', '', null]) assert.equal(movesToSent(stage), true, String(stage))
    for (const stage of ['Sent', 'Accepted', 'Rejected', 'Expired', 'Created', 'On hold']) assert.equal(movesToSent(stage), false, stage)
  })

  it('says why Send quote is switched off: no contact, or no lines', () => {
    assert.equal(sendBlockedReason(null, 3), 'This quote has no contact to send it to. Edit the quote and choose one.')
    assert.equal(sendBlockedReason('12', 0), 'This quote has no line items, so there is nothing to send. Add the products first.')
    assert.equal(sendBlockedReason('12', null), null, 'while the lines are being read, nothing is said')
    assert.equal(sendBlockedReason('12', 2), null)
  })

  it('writes the notice from the server\'s answer: the stage is only said to have moved when the e-mail was sent', () => {
    assert.equal(sendNotice('Sent.', 'Sent', 'moved', 'Sent'), 'Sent. The quote is now Sent.')
    assert.equal(sendNotice('Sent.', 'Sent', 'unchanged', 'Sent'), 'Sent.')
    assert.equal(sendNotice('Sent.', 'Sent', 'move-failed', 'Sent', 'Not allowed'), 'Sent. The quote could not be marked Sent: Not allowed.')
    assert.equal(sendNotice('Email queued.', 'Queued', 'unchanged', 'Sent'), 'Email queued. The quote was not marked Sent, because the e-mail has not been sent.')
    assert.equal(sendNotice('The email could not be sent: x', 'Failed', 'unchanged', 'Sent'), 'The email could not be sent: x The quote was not marked Sent, because the e-mail has not been sent.')
    assert.equal(sendNotice('Nothing', undefined, 'unchanged', 'Sent'), 'Nothing The quote was not marked Sent, because the e-mail has not been sent.')
  })
})

describe('a quote\'s page: Send quote', () => {
  afterEach(async () => { await disposeAll() })

  it('is drawn for a person who may compose e-mails, and not for one who may only look at them', async () => {
    const s = await openQuote(world('Sent', 'Sent.'))
    assert.equal(s.header('button[data-send-quote]')?.textContent?.trim(), 'Send quote')
    s.restore()
    await disposeAll()

    const viewOnly = await openQuote(world('Sent', 'Sent.', { grants: { ...EVERYTHING, emails: ['view'] } }))
    absent(viewOnly.header('button[data-send-quote]'), 'view alone cannot compose')
    viewOnly.restore()
    await disposeAll()

    const none = await openQuote(world('Sent', 'Sent.', { grants: { ...EVERYTHING, emails: [] } }))
    absent(none.header('button[data-send-quote]'), 'no row, no button')
    none.restore()
  })

  it('is switched off, with the reason, for a quote with no contact and for a quote with no lines', async () => {
    const noContact = await openQuote(world('Sent', 'Sent.', { quote: { contactId: null, contactName: null } }))
    const a = noContact.header('button[data-send-quote]') as HTMLButtonElement
    assert.equal(a.disabled, true)
    assert.equal(a.getAttribute('title'), 'This quote has no contact to send it to. Edit the quote and choose one.')
    noContact.restore()
    await disposeAll()

    const noLines = await openQuote(world('Sent', 'Sent.', { lines: [] }))
    const b = noLines.header('button[data-send-quote]') as HTMLButtonElement
    assert.equal(b.disabled, true)
    assert.equal(b.getAttribute('title'), 'This quote has no line items, so there is nothing to send. Add the products first.')
    noLines.restore()
  })

  it('opens the e-mail dialog with the contact\'s address, the subject and the summary already written, and sends nothing yet', async () => {
    const s = await openDialog('Sent', 'Sent.')
    assert.equal((field(s, 'email-to') as HTMLInputElement).value, 'priya@hillcrest.example.edu')
    assert.equal((field(s, 'email-subject') as HTMLInputElement).value, 'Quote Q-0007: Hillcrest ERP rollout')
    const body = (field(s, 'email-body') as HTMLTextAreaElement).value
    assert.ok(body.startsWith('Hello Priya Sharma,'), body)
    assert.ok(body.includes('- 2 x ScholarClone ERP at INR 500.00 = INR 1,000.00'), body)
    assert.ok(body.includes('Total: INR 1,180.00'), body)
    assert.ok(s.calls.some((c) => c.method === 'GET' && c.path.endsWith('/crm/contacts/12')), 'the contact was read for the address')
    assert.deepEqual(writes(s), [], 'nothing is sent by opening the dialog')
    s.restore()
  })

  it('sends it linked to the CONTACT first and the OPPORTUNITY second, and marks the quote Sent only because the server says Sent', async () => {
    const s = await openDialog('Sent', 'Sent.')
    await send(s)
    await until(s, () => writes(s).length >= 2, 'the e-mail and the stage change')
    await s.k.tick(60)

    assert.deepEqual(writes(s), ['POST /crm/emails/compose', 'PUT /crm/quotes/7'])
    const sent = s.writes()[0].body as Record<string, unknown>
    assert.equal(sent.linkedType, 'CONTACT')
    assert.equal(sent.linkedId, '12')
    assert.deepEqual(sent.alsoLinked, { linkedType: 'OPPORTUNITY', linkedId: '31' })
    assert.equal(sent.toAddress, 'priya@hillcrest.example.edu')
    assert.equal(sent.subject, 'Quote Q-0007: Hillcrest ERP rollout')
    assert.equal((s.writes()[1].body as { quoteStage: string }).quoteStage, 'Sent')
    const text = s.k.bodyText()
    assert.ok(text.includes('Sent. The quote is now Sent.'), text)
    assert.ok(text.includes('Sent · Q-0007'), 'the page\'s own stage line moved too')
    s.restore()
  })

  it('a queued e-mail (sending is off) does NOT move the quote: the server\'s words are shown and the stage is left alone', async () => {
    const s = await openDialog('Queued', 'Email queued.')
    await send(s)
    await until(s, () => writes(s).length >= 1, 'the e-mail')
    await s.k.tick(80)

    assert.deepEqual(writes(s), ['POST /crm/emails/compose'], 'no stage change')
    const text = s.k.bodyText()
    assert.ok(text.includes('Email queued. The quote was not marked Sent, because the e-mail has not been sent.'), text)
    assert.ok(text.includes('Draft · Q-0007'), 'the quote is still a Draft')
    s.restore()
  })

  it('a failed or refused e-mail does not move the quote either', async () => {
    for (const [status, message] of [['Failed', 'The email could not be sent: no route to host'], ['Queued', 'Outbound email is disabled for this organisation (G2G_NOTIFY_EMAIL is off and this tenant is not in G2G_NOTIFY_EMAIL_TENANTS).']]) {
      const s = await openDialog(status, message)
      await send(s)
      await until(s, () => writes(s).length >= 1, 'the e-mail')
      await s.k.tick(80)
      assert.deepEqual(writes(s), ['POST /crm/emails/compose'], status)
      assert.ok(s.k.bodyText().includes(message), 'the server\'s own words are shown')
      assert.ok(s.k.bodyText().includes('The quote was not marked Sent'), status)
      s.restore()
      await disposeAll()
    }
  })

  it('a quote that is already Sent or Accepted keeps its stage when its e-mail goes out again', async () => {
    for (const quoteStage of ['Sent', 'Accepted']) {
      const s = await openDialog('Sent', 'Sent.', { quote: { quoteStage } })
      await send(s)
      await until(s, () => writes(s).length >= 1, 'the e-mail')
      await s.k.tick(80)
      assert.deepEqual(writes(s), ['POST /crm/emails/compose'], quoteStage)
      assert.ok(s.k.bodyText().includes(`${quoteStage} · Q-0007`))
      s.restore()
      await disposeAll()
    }
  })

  it('says so when the e-mail went out but the quote could not be marked Sent', async () => {
    const s = await openDialog('Sent', 'Sent.', {
      respond: (call) => {
        if (call.method === 'POST' && call.path.endsWith('/crm/emails/compose')) return { status: 1, message: 'Sent.', data: email('Sent') }
        if (call.method === 'PUT' && call.path.endsWith('/crm/quotes/7')) return { status: 0, message: 'You do not have the right to edit quotes.', __status: 403 }
        return undefined
      },
    })
    await send(s)
    await until(s, () => writes(s).length >= 2, 'the e-mail and the stage change')
    await s.k.tick(60)
    assert.ok(s.k.bodyText().includes('Sent. The quote could not be marked Sent: You do not have the right to edit quotes.'), s.k.bodyText())
    assert.ok(s.k.bodyText().includes('Draft · Q-0007'))
    s.restore()
  })

  it('a quote with no opportunity is linked to its contact alone', async () => {
    const s = await openDialog('Sent', 'Sent.', { quote: { opportunityId: null, opportunityName: null } })
    await send(s)
    await until(s, () => writes(s).length >= 1, 'the e-mail')
    const sent = s.writes()[0].body as Record<string, unknown>
    assert.equal('alsoLinked' in sent, false)
    assert.equal(sent.linkedType, 'CONTACT')
    s.restore()
  })

  it('when the server refuses the e-mail the dialog stays open with the reason and the quote is not touched', async () => {
    const s = await openDialog('Sent', 'Sent.', {
      respond: (call) => (call.method === 'POST' && call.path.endsWith('/crm/emails/compose') ? { status: 0, message: 'The second linked record was not found.', __status: 422 } : undefined),
    })
    await send(s)
    await s.k.tick(80)
    assert.ok(s.k.bodyText().includes('The second linked record was not found.'))
    assert.ok(s.k.one('[role="dialog"]'), 'still open')
    assert.deepEqual(writes(s), ['POST /crm/emails/compose'])
    s.restore()
  })

  it('opens with the address empty when the contact has none, so a person can type one', async () => {
    const s = await openDialog('Sent', 'Sent.', { contact: { email: null } })
    assert.equal((field(s, 'email-to') as HTMLInputElement).value, '')
    s.restore()
  })

  it('reads the saved lines for the summary even when the page\'s own list is empty of detail', async () => {
    const s = await openDialog('Sent', 'Sent.', { lines: [{ ...SAVED_LINE, description: 'Support plan', quantity: 3, unitPrice: 100, lineTotal: 300 }] })
    assert.ok((field(s, 'email-body') as HTMLTextAreaElement).value.includes('- 3 x Support plan at INR 100.00 = INR 300.00'))
    s.restore()
  })
})

describe('the e-mail dialog on the pages that already host it', () => {
  afterEach(async () => { await disposeAll() })

  it('still starts empty, sends without a second link, and tells its host the message (and the saved e-mail, which a host may ignore)', async () => {
    const heard: Array<{ message: string; status: string | undefined }> = []
    const screen = await screenKit({
      pathname: '/module/crm/marketing/leads/41',
      respond: (call: Call) => {
        if (call.method === 'POST' && call.path.endsWith('/crm/emails/compose')) return { status: 1, message: 'Email queued.', data: email('Queued') }
        if (call.method === 'GET' && call.path.endsWith('/crm/email-templates')) return { status: 1, message: '', data: { items: [], pagination: { current_page: 1, last_page: 1, per_page: 100, total: 0 } } }
        return undefined
      },
    })
    const { SendEmailDialog } = await import('../../components/domain/crm/send-email-dialog')
    await screen.mount(screen.k.h(SendEmailDialog, {
      isOpen: true, onClose: () => undefined, linkedType: 'LEAD', linkedId: '41', defaultToAddress: 'asha@hillcrest.example.edu',
      onSent: (message: string, saved?: { status: string | null }) => { heard.push({ message, status: saved?.status ?? undefined }) },
    }), 80)

    assert.equal((screen.k.one('#email-subject') as HTMLInputElement).value, '', 'no default subject')
    assert.equal((screen.k.one('#email-body') as HTMLTextAreaElement).value, '', 'no default body')
    assert.equal((screen.k.one('#email-to') as HTMLInputElement).value, 'asha@hillcrest.example.edu')

    const set = async (el: HTMLElement | null, value: string) => {
      const proto = el instanceof screen.k.w.HTMLTextAreaElement ? screen.k.w.HTMLTextAreaElement.prototype : screen.k.w.HTMLInputElement.prototype
      await screen.k.act(async () => {
        Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
        el!.dispatchEvent(new screen.k.w.Event('input', { bubbles: true }))
      })
    }
    await set(screen.k.one('#email-subject'), 'Hello')
    await set(screen.k.one('#email-body'), 'Body text')
    await screen.k.click(screen.k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === 'Send')!)
    await screen.k.tick(80)

    const compose = screen.calls.find((c) => c.method === 'POST' && c.path.endsWith('/crm/emails/compose'))
    assert.ok(compose, 'the email was composed')
    assert.equal('alsoLinked' in (compose.body as Record<string, unknown>), false, 'no second link unless the host asked for one')
    assert.equal((compose.body as Record<string, unknown>).linkedType, 'LEAD')
    assert.deepEqual(heard, [{ message: 'Email queued.', status: 'Queued' }])
    screen.restore()
  })
})
