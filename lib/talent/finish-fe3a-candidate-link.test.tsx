/**
 * THE CANDIDATE LINK OF A DRAFT OFFER COUNTS AS SENT (finish run D13, 24 Dec 2026, track FE-3a).
 *
 * Making the candidate link for a DRAFT offer now sets the offer to `sent` and starts its 14 days, like a mailed offer. The real Recruitment screen on its Offers tab, with only
 * `fetch` replaced. Pinned: a draft offer is asked about first, in one plain sentence, and nothing is made until the person says yes; after the link is made the offers are asked for
 * again so the status chip changes; an offer that is already sent keeps its old behaviour (no question, no sentence); a refusal comes back in the server's own words and nothing is
 * refreshed.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { failure, myTalentScreen, type Call } from './my-talent-kit'
import { fakeBulkBackend, helpers } from './recruitment-bulk-kit'

let active: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SENTENCE = 'Making this link marks the offer as sent and starts its 14 days.'
const DRAFT = { id: 901, application_id: 5101, job_id: 3, status: 'draft', candidate_name: 'Kavya Iyer', position: 'Mathematics Teacher', salary: 800000, start_date: '2027-01-18', reportmanager: null, created_at: '2026-12-20 10:00:00' }
const SENT = { id: 902, application_id: 5102, job_id: 3, status: 'sent', candidate_name: 'Ravi Menon', position: 'Mathematics Teacher', salary: 700000, start_date: '2027-01-18', reportmanager: null, created_at: '2026-12-19 10:00:00' }
const MADE = { status: 1, message: 'Candidate link created.', data: { url: 'https://erp.invalid/offer/abc123', expires_at: '2027-01-07', email_sent: false, email_error: null } }

async function openOffers(linkAnswer: (offerId: string) => unknown = () => MADE) {
  const backend = fakeBulkBackend()
  /** What the server holds: a draft handed over by link becomes sent. */
  const state = { draftIsSent: false }
  const screen = await myTalentScreen({
    role: 'administrator',
    pathname: '/module/talent-management/recruitment',
    respond: (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/offers')) return { message: 'ok', data: [{ ...DRAFT, status: state.draftIsSent ? 'sent' : 'draft' }, SENT] }
      const link = /\/talent-offers\/(\d+)\/candidate-link$/.exec(call.path)
      if (call.method === 'POST' && link) {
        const answer = linkAnswer(link[1])
        if ((answer as { status?: unknown }).status === 1 && link[1] === '901') state.draftIsSent = true
        return answer
      }
      return backend.respond(call)
    },
  })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 150, 'administrator')
  const ui = await helpers(screen)
  const { k } = screen
  const tab = k.all('[role="tab"]').find((node) => textOf(node) === 'Offers')
  assert.ok(tab, 'the Offers tab is drawn')
  await k.click(tab)
  await k.tick(60)

  /** The text of every question and notice on the page: a closing question and the notice that follows it can be there together for a moment. */
  const alerts = () => k.all('[role="alertdialog"]').map((node) => textOf(node))
  const links = () => screen.calls.filter((call) => call.method === 'POST' && /\/candidate-link$/.test(call.path))
  const offerLists = () => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/offers')).length
  const row = (name: string) => k.all('tbody tr').find((candidate) => textOf(candidate).includes(name))
  const pickLinkItem = async (name: string) => {
    const trigger = k.all('button').find((button) => button.getAttribute('aria-label') === `Actions for the offer to ${name}`)
    assert.ok(trigger, `the offer to ${name} has its menu`)
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    const item = k.all('[role="menuitem"]').find((candidate) => textOf(candidate) === 'Send / copy candidate link')
    assert.ok(item, 'the menu offers the candidate link')
    await k.click(item)
    await k.tick(60)
  }
  return { screen, k, ui, alerts, links, offerLists, row, pickLinkItem, state }
}

describe('the candidate link of a DRAFT offer', () => {
  it('asks first, in one plain sentence, and makes nothing until the person says yes', async () => {
    const o = await openOffers()
    await o.pickLinkItem('Kavya Iyer')

    assert.equal(o.alerts().length, 1, 'a question is asked')
    assert.ok(o.alerts()[0].includes(SENTENCE), o.alerts()[0])
    assert.ok(o.alerts()[0].includes('Kavya Iyer'), 'it names the candidate')
    assert.equal(o.links().length, 0, 'nothing has been made yet')
  })

  it('makes no link when the person says no', async () => {
    const o = await openOffers()
    await o.pickLinkItem('Kavya Iyer')
    const no = o.k.all('[role="alertdialog"] button').find((node) => textOf(node) === 'Cancel')
    assert.ok(no)
    await o.k.click(no)
    await o.k.tick(60)

    assert.equal(o.links().length, 0)
    assert.equal(o.state.draftIsSent, false)
  })

  it('makes the link when the person says yes, asks for the offers again, and the status chip then says Sent', async () => {
    const o = await openOffers()
    const before = o.offerLists()
    assert.match(textOf(o.row('Kavya Iyer')), /Draft/, 'the offer starts as a draft')

    await o.pickLinkItem('Kavya Iyer')
    await o.ui.pressInAlert('Make link', 120)
    await o.k.tick(120)

    assert.equal(o.links().length, 1)
    assert.ok(o.links()[0].path.endsWith('/talent-offers/901/candidate-link'))
    assert.ok(o.offerLists() > before, 'the offers were asked for again')
    assert.match(textOf(o.row('Kavya Iyer')), /Sent/, 'the chip changed')
    assert.ok(o.alerts().some((text) => text.includes('https://erp.invalid/offer/abc123')), 'and the link is shown, to be copied')
  })

  it('shows the server\'s own sentence for a refusal and refreshes nothing', async () => {
    const waiting = 'This offer is waiting for approval, so it cannot be sent yet.'
    const o = await openOffers(() => failure(422, waiting))
    const before = o.offerLists()

    await o.pickLinkItem('Kavya Iyer')
    await o.ui.pressInAlert('Make link', 120)
    await o.k.tick(60)

    assert.equal(o.links().length, 1)
    assert.ok(o.alerts().some((text) => text.includes(waiting)), 'the server\'s sentence is shown')
    assert.equal(o.offerLists(), before, 'nothing changed, so nothing was asked for again')
  })
})

describe('the candidate link of an offer that is already SENT', () => {
  it('is made at once, with no question and no sentence about marking it as sent', async () => {
    const o = await openOffers()
    const before = o.offerLists()

    await o.pickLinkItem('Ravi Menon')
    await o.k.tick(80)

    assert.equal(o.links().length, 1, 'the link was made without asking')
    assert.ok(o.links()[0].path.endsWith('/talent-offers/902/candidate-link'))
    assert.ok(!o.alerts().some((text) => text.includes(SENTENCE)), 'the sentence is for a draft')
    assert.ok(o.alerts().some((text) => text.includes('https://erp.invalid/offer/abc123')), 'the link is shown')
    assert.ok(o.offerLists() > before, 'and the offers are asked for again')
  })
})
