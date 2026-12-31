import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import type { SendEmailBody, SendEmailResponse } from '../../services/signals/outreach-types'
import { person } from './outreach-fixtures'
import { cleanup, outreachKit } from './outreach-screen-kit'

/**
 * The "Add booking button" helper of the two places an Outreach e-mail is written: the Write message dialog and the send box. It adds the line `Book a 15-minute call | {{booking_link}}`
 * on a line of its own at the end of the text, once, and says in one sentence what each person gets. It adds nothing but text: no draft is saved and nothing is sent by pressing it.
 */

const LINE = 'Book a 15-minute call | {{booking_link}}'
const HELP = 'Each person gets their own link to pick a time; the call goes on the Outreach calendar and they get a confirmation e-mail.'
const BODY = 'Hello Meera, we would like to talk with Riverdale about the new campus.'

describe('the booking button in the Write message dialog', () => {
  afterEach(cleanup)

  async function open() {
    const s = await outreachKit()
    const { WriteMessageDialog } = await import('../../components/domain/signals/outreach/write-message-dialog')
    await s.mount(s.k.h(WriteMessageDialog, { people: [person()], open: true, service: s.service, ...s.messageDeps, onOpenChange: () => {} }))
    const dialog = () => s.dialog()!
    const message = () => s.field('Message', dialog()) as HTMLTextAreaElement
    const note = () => dialog().querySelector('[data-booking-note]')!.textContent
    return { ...s, dialog, message, note, add: () => s.press(s.button('Add booking button', dialog()), 40) }
  }

  it('offers the button with one sentence of help, and says nothing until it is pressed', async () => {
    const s = await open()
    assert.ok(s.button('Add booking button', s.dialog()), 'the button is there')
    assert.ok(s.dialog().textContent!.includes(HELP), 'the help sentence is there')
    assert.equal(s.note(), '')
    assert.equal(s.dialog().querySelector('[data-booking-note]')!.getAttribute('aria-live'), 'polite')
  })

  it('adds the line on its own line at the end of the message, and says so', async () => {
    const s = await open()
    await s.type(s.message(), BODY)
    await s.add()
    assert.equal(s.message().value, `${BODY}\n\n${LINE}`)
    assert.match(s.note()!, /Booking button added/)
  })

  it('adds it to an empty message as the only line', async () => {
    const s = await open()
    await s.add()
    assert.equal(s.message().value, LINE)
  })

  it('adds it once: pressing it again changes nothing and says it is already there', async () => {
    const s = await open()
    await s.type(s.message(), BODY)
    await s.add()
    const once = s.message().value
    await s.add()
    assert.equal(s.message().value, once)
    assert.equal(s.message().value.split(LINE).length - 1, 1, 'one line, not two')
    assert.equal(s.note(), 'The booking button is already in this message.')
  })

  it('saves the line with the draft, and pressing the button saves or sends nothing by itself', async () => {
    const s = await open()
    await s.type(s.field('Subject', s.dialog()), 'About the new campus')
    await s.type(s.message(), BODY)
    await s.add()
    assert.equal(s.calls.writeMessages.length, 0, 'nothing saved yet')
    await s.press(s.button('Save draft', s.dialog()), 60)
    assert.equal(s.calls.writeMessages.length, 1)
    assert.equal(s.calls.writeMessages[0].body, `${BODY}\n\n${LINE}`)
  })
})

describe('the booking button in the send box', () => {
  afterEach(cleanup)

  const answer = (): SendEmailResponse => ({ status: 1, message: '1 email sent.', data: { sent: 1, failed: 0, skipped: 0, results: [] } })

  async function open(options: { gated?: boolean; channel?: 'email' | 'sms' } = {}) {
    const s = await outreachKit()
    const sent: SendEmailBody[] = []
    const service = options.gated === false ? s.service : { ...s.service, sendEmail: async (body: SendEmailBody) => { sent.push(body); return answer() } }
    const { OutreachSendDialog } = await import('../../components/domain/signals/outreach/outreach-send')
    const props = { request: { people: [person()], channel: options.channel ?? 'email' }, service, onClose: () => {}, onDone: () => {} }
    await s.mount(s.k.h(OutreachSendDialog, props as never), 80)
    const dialog = () => s.dialog()!
    const body = () => s.field('Email Body', dialog()) as HTMLTextAreaElement
    const note = () => dialog().querySelector('[data-booking-note]')?.textContent
    return { ...s, sent, dialog, body, note, add: () => s.press(s.button('Add booking button', dialog()), 40) }
  }

  it('offers the button with its sentence of help next to the formatting hint', async () => {
    const s = await open()
    assert.ok(s.button('Add booking button', s.dialog()))
    assert.ok(s.dialog().textContent!.includes(HELP))
    assert.ok(s.dialog().textContent!.includes('To format it'), 'the formatting hint is still there')
  })

  it('adds the line once at the end of the e-mail, and sends it as written', async () => {
    const s = await open()
    await s.type(s.field('Subject', s.dialog()), 'About the new campus')
    await s.type(s.body(), BODY)
    await s.add()
    assert.equal(s.body().value, `${BODY}\n\n${LINE}`)
    assert.match(s.note()!, /Booking button added/)
    await s.add()
    assert.equal(s.body().value, `${BODY}\n\n${LINE}`, 'a second press changes nothing')
    assert.equal(s.note(), 'The booking button is already in this message.')
    assert.equal(s.sent.length, 0, 'nothing was sent by pressing it')
    await s.press(s.button('Send Email', s.dialog()), 80)
    assert.equal(s.sent.length, 1)
    assert.equal(s.sent[0].body, `${BODY}\n\n${LINE}`, 'the server receives the line, to fill with each person\'s own link')
  })

  it('is left out where {{booking_link}} would not be filled in: SMS, and a server without the gated send', async () => {
    const sms = await open({ channel: 'sms' })
    assert.equal(sms.button('Add booking button', sms.dialog()), undefined)
    await cleanup()
    const plain = await open({ gated: false })
    assert.equal(plain.button('Add booking button', plain.dialog()), undefined)
    assert.ok(!plain.dialog().textContent!.includes(HELP))
  })
})
