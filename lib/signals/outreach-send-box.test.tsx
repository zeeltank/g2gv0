import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { person } from './outreach-fixtures'
import { cleanup, outreachKit } from './outreach-screen-kit'

/**
 * The Outreach send box (Email, SMS, WhatsApp) with a saved draft: the real send dialog, the Outreach API and the GTM message calls as fakes that record every call, and `fetch` standing in
 * for the one route that delivers (`/api/crm/bulk-message`). What these tests prove: opening or picking a draft sends nothing; Send claims the draft first and refuses to dispatch when the
 * claim is refused; the text on screen (edited or not) is exactly what is dispatched, to that draft's person only; the draft is marked sent only when the channel said it sent, failed
 * otherwise; and "Save as draft" on an open draft updates it instead of making a second one.
 */

const DRAFT = { id: 901, subject: 'About the new campus', body: 'Hello Meera, we would like to talk with Riverdale about the new campus.', status: 'draft', created_at: null, sent_at: null }
const SENT_OK = { success: true, message: '1 email message(s) delivered successfully.', data: { total: 1, sent: 1, delivered: 1, submitted: 0, failed: 0, skipped: 0, results: [] } }
const SENT_FAILED = { success: false, message: 'Email delivery failed for 1 record(s).', data: { total: 1, sent: 0, delivered: 0, submitted: 0, failed: 1, skipped: 0, results: [{ error: 'SMTP mailbox profile is not configured or unavailable.' }] } }

async function open(options: { deliver?: unknown; refuseStart?: string; channel?: 'email' | 'sms' | 'whatsapp' } = {}) {
  const s = await outreachKit({
    overrides: { personMessages: async () => ({ status: 1, data: [DRAFT, { ...DRAFT, id: 902, status: 'sent', sent_at: '2026-12-01T10:00:00+00:00' }] }) },
    respond: (call) => (call.path === '/api/crm/bulk-message' ? (options.deliver ?? SENT_OK) : undefined),
  })
  const { OutreachSendDialog } = await import('../../components/domain/signals/outreach/outreach-send')
  const gtmCalls: Array<{ call: string; args: unknown[] }> = []
  const gtm = {
    directStart: async (...args: unknown[]) => { gtmCalls.push({ call: 'directStart', args }); if (options.refuseStart) throw new Error(options.refuseStart); return { status: 1 } },
    directFinish: async (...args: unknown[]) => { gtmCalls.push({ call: 'directFinish', args }); return { status: 1 } },
    update: async (...args: unknown[]) => { gtmCalls.push({ call: 'update', args }); return { status: 1 } },
  }
  const done: string[] = []
  const props = { request: { people: [person()], channel: options.channel ?? 'email' }, service: s.service, gtm, onClose: () => {}, onDone: (text: string) => { done.push(text) } }
  await s.mount(s.k.h(OutreachSendDialog, props as never), 80)
  const dialog = () => s.dialog()!
  const deliveries = () => s.to('/api/crm/bulk-message')
  const pickDraft = async () => {
    await s.press(s.k.one('[role="combobox"][aria-label="Saved drafts"]'))
    const list = s.k.all('[role="listbox"]').filter((el) => el.getAttribute('aria-label') === 'Saved drafts').pop()!
    const option = Array.from(list.querySelectorAll('[role="option"]')).find((o) => o.textContent?.includes('About the new campus')) as HTMLElement
    assert.ok(option, 'the saved draft is offered')
    await s.k.act(async () => { option.dispatchEvent(new s.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await s.k.tick(200)
  }
  return { ...s, gtm, gtmCalls, done, dialog, deliveries, pickDraft }
}

describe('Send box: saved drafts', () => {
  afterEach(cleanup)

  it('offers only drafts that can still be sent, and opening or picking one sends nothing', async () => {
    const s = await open()
    const picker = s.k.one('[role="combobox"][aria-label="Saved drafts"]')
    assert.ok(picker, 'the picker is there')
    await s.press(picker)
    const list = s.k.all('[role="listbox"]').filter((el) => el.getAttribute('aria-label') === 'Saved drafts').pop()!
    const options = Array.from(list.querySelectorAll('[role="option"]')).map((o) => o.textContent?.trim() ?? '')
    assert.equal(options.length, 2, `a new message and the one open draft: ${options.join(' | ')}`)
    assert.ok(!options.some((o) => o.includes('(sent)')), 'a message that was already sent is not offered')
    await s.k.press('Escape', picker)
    await s.k.tick(200)
    await s.pickDraft()
    assert.equal(s.field('Subject', s.dialog())!.value, DRAFT.subject)
    assert.equal(s.field('Email Body', s.dialog())!.value, DRAFT.body)
    assert.equal(s.deliveries().length, 0, 'nothing was delivered')
    assert.deepEqual(s.gtmCalls, [], 'the draft was not claimed or changed')
  })

  it('claims the draft, sends the text on screen once to that person, then marks the draft sent', async () => {
    const s = await open()
    await s.pickDraft()
    await s.type(s.field('Email Body', s.dialog()), 'Edited: please call us back about the campus.')
    await s.press(s.button('Send Email', s.dialog()), 80)

    assert.deepEqual(s.gtmCalls.map((c) => c.call), ['directStart', 'directFinish'])
    assert.deepEqual(s.gtmCalls[0].args, [901, { channel: 'email', subject: DRAFT.subject, body: 'Edited: please call us back about the campus.' }], 'the edited text is what is stored before sending')
    assert.deepEqual(s.gtmCalls[1].args, [901, { channel: 'email', ok: true, detail: SENT_OK.message }])
    const sent = s.deliveries()
    assert.equal(sent.length, 1, 'one delivery, not two')
    const body = sent[0].body as { channel: string; relatedType: string; ids: string[]; subject: string; body: string }
    assert.deepEqual([body.channel, body.relatedType, body.ids, body.subject, body.body], ['email', 'communication', ['11'], DRAFT.subject, 'Edited: please call us back about the campus.'])
    assert.equal(s.done.length, 1)
    assert.ok(s.done[0].includes('marked as sent'), s.done[0])
  })

  it('dispatches nothing when the claim is refused (already sent or being sent)', async () => {
    const s = await open({ refuseStart: 'This message is already being sent.' })
    await s.pickDraft()
    await s.press(s.button('Send Email', s.dialog()), 80)

    assert.equal(s.deliveries().length, 0, 'nothing was dispatched')
    assert.deepEqual(s.gtmCalls.map((c) => c.call), ['directStart'])
    assert.ok(s.dialog().textContent?.includes('already being sent'))
    assert.equal(s.done.length, 0)
  })

  it('marks the draft failed, with the reason, when the channel does not deliver', async () => {
    const s = await open({ deliver: SENT_FAILED })
    await s.pickDraft()
    await s.press(s.button('Send Email', s.dialog()), 80)

    assert.deepEqual(s.gtmCalls.map((c) => c.call), ['directStart', 'directFinish'])
    assert.deepEqual(s.gtmCalls[1].args, [901, { channel: 'email', ok: false, detail: SENT_FAILED.message }])
    assert.equal(s.done.length, 0, 'not reported as sent')
    assert.ok(s.dialog().textContent?.includes('delivery failed'))
  })

  it('sending a new message never touches the stored drafts', async () => {
    const s = await open()
    await s.type(s.field('Subject', s.dialog()), 'A new subject')
    await s.type(s.field('Email Body', s.dialog()), 'A brand new message body.')
    await s.press(s.button('Send Email', s.dialog()), 80)

    assert.equal(s.deliveries().length, 1)
    assert.deepEqual(s.gtmCalls, [], 'no draft was claimed, changed or finished')
  })

  it('Save as draft on an open draft updates it instead of saving a second one', async () => {
    const s = await open()
    await s.pickDraft()
    await s.type(s.field('Email Body', s.dialog()), 'Updated text for the saved draft, long enough.')
    await s.press(s.button('Save as draft', s.dialog()), 80)

    assert.deepEqual(s.gtmCalls.map((c) => c.call), ['update'])
    assert.deepEqual(s.gtmCalls[0].args, [901, { subject: DRAFT.subject, body: 'Updated text for the saved draft, long enough.' }])
    assert.deepEqual(s.calls.writeMessages, [], 'no second draft')
    assert.equal(s.deliveries().length, 0, 'saving does not send')
  })

  it('a long saved draft is refused for SMS before anything is claimed or sent', async () => {
    const s = await open({ channel: 'sms' })
    await s.pickDraft()
    await s.type(s.k.all('textarea').pop(), 'x'.repeat(2000))
    await s.press(s.button('Send SMS', s.dialog()), 80)

    assert.equal(s.deliveries().length, 0)
    assert.deepEqual(s.gtmCalls, [])
    assert.ok(s.dialog().textContent?.includes('characters'))
  })
})
