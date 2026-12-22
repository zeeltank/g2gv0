import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { encashmentKit, optionsFixture, othersFixture, rowFixture, settle, textOf, typeFixture, typeInto, choose, type EncashmentKit, type EncashmentKitOptions } from './kit'
import { bannedIn, readableParts } from '../master-setup/vocabulary'

/**
 * Leave encashment, the page, in a fake browser with a fake server shaped like the contract: the "Cash in leave" card and its money line, a refused request, the empty state that
 * shows the server's reason, the two lists with their actions, a refused approval in the row it belongs to, and the words and the controls a person meets.
 *
 * The arithmetic is worked by hand where it is asserted: BASIC 30,000 over the 31 days of December is 30,000 / 31 = 967.7419 a day, so 5 days are 4,838.71 → "₹4,839" and
 * 2.5 days are 2,419.35 → "₹2,419".
 */

let current: EncashmentKit | null = null

afterEach(async () => {
  await disposeAll()
  current?.restore()
  current = null
})

const PAGE = '../../components/domain/hrms/hrit/leave-management/leave-encashment/page'

async function openPage(options: EncashmentKitOptions = {}, rounds = 10) {
  const e = await encashmentKit(options)
  current = e
  const { default: Page } = await import(PAGE)
  await e.mount(e.k.h(Page, {}), rounds)
  return e
}

const must = <T,>(value: T | null | undefined, what: string): T => {
  assert.ok(value, `could not find ${what}`)
  return value as T
}

const page = (e: EncashmentKit) => textOf(e.k.w.document.body)
const daysBox = (e: EncashmentKit) => must(e.k.one('input[inputmode="decimal"]'), 'the days box') as HTMLInputElement
const typeSelect = (e: EncashmentKit) => must(e.k.one('form select'), 'the leave type list') as HTMLSelectElement
const moneyLine = (e: EncashmentKit) => textOf(e.k.one('form p[role="status"]'))
const row = (e: EncashmentKit, id: number | string) => must(e.k.one(`[data-request="${id}"], [data-waiting="${id}"]`), `the request ${id}`)
const type = async (e: EncashmentKit, value: string) => {
  await typeInto(e.k, daysBox(e), value)
  await settle(e.k, 2, 5)
}
const press = async (e: EncashmentKit, name: string) => {
  await e.k.click(must(e.button(name), `the button "${name}"`))
  await settle(e.k, 8, 10)
}

describe('the card: what a person can cash in', () => {
  it('shows the leave types with the balance next to each name, the days that can be cashed in, and the rules in words', async () => {
    const e = await openPage()
    assert.equal(textOf(e.k.one('h1')), 'Leave encashment')
    assert.deepEqual(Array.from(typeSelect(e).options).map((option) => option.text), ['Casual leave (12 days left)', 'Earned leave (20 days left)'])
    assert.equal(typeSelect(e).value, '12')
    assert.match(page(e), /Cash in leave/)
    assert.match(page(e), /You can cash in up to 10 days\./)
    assert.match(page(e), /You must keep 2 days\./)
    assert.match(page(e), /Most 10 days at a time\./)

    await choose(e.k, typeSelect(e), '13')
    await settle(e.k, 2, 5)
    assert.match(page(e), /You can cash in up to 20 days\./)
    assert.doesNotMatch(page(e), /You must keep/, 'a leave type with nothing to keep says nothing about it')
    assert.doesNotMatch(page(e), /Most \d+ days? at a time/)
  })

  it('asks the server for what can be cashed in and for the requests, once each, with the person’s own context and no id of anyone else', async () => {
    const e = await openPage()
    assert.equal(e.to('/leave/encashments/options', 'GET').length, 1)
    assert.equal(e.to('/leave/encashments', 'GET').length, 1)
    const list = e.to('/leave/encashments', 'GET')[0]
    assert.equal(list.query.get('per_page'), '100')
    assert.equal(list.query.get('page'), '1')
    assert.equal(list.query.get('token'), 'test-token')
    assert.equal(list.query.get('sub_institute_id'), '3')
  })

  it('starts on the first leave type that has days to cash in', async () => {
    const e = await openPage({ world: { options: optionsFixture({ leave_types: [typeFixture({ can_cash_in_now: 0, balance: 2 }), typeFixture({ leave_type_id: 13, leave_type: 'Earned leave', can_cash_in_now: 4 })] }) } })
    assert.equal(typeSelect(e).value, '13')
  })

  it('says so, and does not let the button be pressed, when nothing of this leave can be cashed in now', async () => {
    const e = await openPage({ world: { options: optionsFixture({ leave_types: [typeFixture({ can_cash_in_now: 0, balance: 2 })] }) } })
    assert.match(page(e), /No days of this leave can be cashed in right now\./)
    assert.equal((e.button('Send request') as HTMLButtonElement).disabled, true)
  })
})

describe('the money line', () => {
  it('says what 5 days add to pay: 30,000 / 31 × 5 = 4,838.71, about ₹4,839 for December 2026', async () => {
    const e = await openPage()
    assert.equal(moneyLine(e), '')

    await type(e, '5')
    assert.equal(moneyLine(e), 'About ₹4,839 will be added to your pay for December 2026.')
    assert.equal(e.k.one('form p[role="status"]')!.getAttribute('role'), 'status', 'a screen reader hears it change')
  })

  it('follows half days: 2.5 days = 2,419.35, about ₹2,419', async () => {
    const e = await openPage()
    await type(e, '2.5')
    assert.equal(moneyLine(e), 'About ₹2,419 will be added to your pay for December 2026.')
    await type(e, '.5')
    assert.equal(moneyLine(e), 'About ₹484 will be added to your pay for December 2026.')
  })

  it('names the month the server names, and follows the leave type chosen', async () => {
    const e = await openPage({ world: { options: optionsFixture({ leave_types: [typeFixture(), typeFixture({ leave_type_id: 13, leave_type: 'Earned leave', can_cash_in_now: 20, max_days: null, keep_days: 0, per_day: 1000, payroll_month: 'Jan', payroll_year: 2027 })] }) } })
    await type(e, '3')
    assert.equal(moneyLine(e), 'About ₹2,903 will be added to your pay for December 2026.')

    await choose(e.k, typeSelect(e), '13')
    await settle(e.k, 2, 5)
    assert.equal(moneyLine(e), 'About ₹3,000 will be added to your pay for January 2027.')
  })

  it('says nothing for days that cannot be sent', async () => {
    const e = await openPage()
    for (const typed of ['0', '2.', '11']) {
      await type(e, typed)
      assert.equal(moneyLine(e), '', typed)
    }
  })
})

describe('the days box', () => {
  it('takes whole and half days only: a third digit of decimals, letters and a minus are not taken', async () => {
    const e = await openPage()
    await type(e, '2.5')
    assert.equal(daysBox(e).value, '2.5')
    await type(e, '2.55')
    assert.equal(daysBox(e).value, '2.5', 'the second decimal is not taken')
    await type(e, 'abc')
    assert.equal(daysBox(e).value, '2.5')
    await type(e, '-1')
    assert.equal(daysBox(e).value, '2.5')
  })

  it('tells a number that is not whole or half days, and one above what can be cashed in, before asking the server', async () => {
    const e = await openPage()
    await type(e, '2.3')
    assert.match(page(e), /Enter whole or half days, such as 2 or 2\.5\./)
    assert.equal(daysBox(e).getAttribute('aria-invalid'), 'true')

    await press(e, 'Send request')
    assert.equal(e.to('/leave/encashments', 'POST').length, 0, 'nothing was sent')
    assert.ok(e.k.w.document.activeElement === daysBox(e), 'focus is on the box')

    await type(e, '11')
    assert.match(page(e), /Enter 10 days or fewer\./)
    assert.doesNotMatch(page(e), /Enter whole or half days/)
    await press(e, 'Send request')
    assert.equal(e.to('/leave/encashments', 'POST').length, 0)

    await type(e, '10')
    assert.doesNotMatch(page(e), /Enter 10 days or fewer\./)
    assert.equal(daysBox(e).getAttribute('aria-invalid'), null)
  })

  it('asks for days when the button is pressed with an empty box', async () => {
    const e = await openPage()
    await press(e, 'Send request')
    assert.match(page(e), /Enter whole or half days, such as 2 or 2\.5\./)
    assert.equal(e.to('/leave/encashments', 'POST').length, 0)
  })

  it('reads the hint and the sentence with the box, so a screen reader says them when the box gets focus', async () => {
    const e = await openPage()
    await type(e, '2.3')
    const described = daysBox(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.w.document.getElementById(id))).join(' ')
    assert.match(described, /You can cash in up to 10 days\./)
    assert.match(described, /Enter whole or half days/)
  })
})

describe('sending the request', () => {
  it('sends the leave type and the days, says it was sent, clears the form and shows the request in the list', async () => {
    const e = await openPage()
    await type(e, '5')
    await press(e, 'Send request')

    const sent = e.to('/leave/encashments', 'POST')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].body?.leave_type_id, 12)
    assert.equal(sent[0].body?.days, 5)
    assert.equal('reason' in (sent[0].body ?? {}), false, 'no reason typed, none sent')
    assert.equal(sent[0].body?.token, 'test-token')

    assert.match(page(e), /Your request to cash in leave was sent\./)
    assert.equal(daysBox(e).value, '', 'the form is ready for the next one')
    assert.equal(moneyLine(e), '')
    assert.equal(e.to('/leave/encashments/options', 'GET').length, 2, 'the balance is read again')
    assert.equal(e.to('/leave/encashments', 'GET').length, 2, 'and the list')
    assert.match(textOf(row(e, 100)), /5 days of Casual leave/)
    assert.match(textOf(row(e, 100)), /Waiting/)
  })

  it('sends half days and the reason, trimmed', async () => {
    const e = await openPage()
    await type(e, '2.5')
    await typeInto(e.k, must(e.k.one('form input[type="text"]:not([inputmode])'), 'the reason box'), '  Medical bills ')
    await settle(e.k, 2, 5)
    await press(e, 'Send request')

    const body = e.to('/leave/encashments', 'POST')[0].body
    assert.equal(body?.days, 2.5)
    assert.equal(body?.reason, 'Medical bills')
  })

  it('shows the server’s sentence next to the days, keeps what was typed, and puts focus on the box', async () => {
    const sentence = 'You can cash in up to 8 days. Two days are already waiting for a decision.'
    const e = await openPage({ world: { refuseRequest: { message: sentence, errors: { days: [sentence] } } } })
    await type(e, '9')
    await press(e, 'Send request')

    assert.equal(e.to('/leave/encashments', 'POST').length, 1)
    assert.match(page(e), /You can cash in up to 8 days\. Two days are already waiting for a decision\./)
    assert.equal(daysBox(e).getAttribute('aria-invalid'), 'true')
    assert.equal(daysBox(e).value, '9', 'what was typed is kept')
    assert.ok(e.k.w.document.activeElement === daysBox(e))
    const described = daysBox(e).getAttribute('aria-describedby')!.split(' ').map((id) => textOf(e.k.w.document.getElementById(id))).join(' ')
    assert.match(described, /Two days are already waiting/)
    assert.doesNotMatch(page(e), /Your request to cash in leave was sent/)
    assert.equal(e.to('/leave/encashments', 'GET').length, 1, 'nothing changed, so nothing is read again')

    await type(e, '8')
    assert.doesNotMatch(page(e), /Two days are already waiting/, 'a new number starts again')
  })

  it('shows a sentence of its own, never a status code, when the request does not get through', async () => {
    const e = await openPage()
    await type(e, '5')
    const original = globalThis.fetch
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    await press(e, 'Send request')
    globalThis.fetch = original

    assert.match(page(e), /The server could not be reached\. Check your connection and try again\./)
    assert.equal(daysBox(e).getAttribute('aria-invalid'), null, 'it is not about the days')
    assert.ok(e.k.one('[role="alert"]'), 'announced at once')
  })

  it('is busy while it sends: the button says so and nothing can be pressed twice', async () => {
    const e = await openPage()
    await type(e, '5')

    let open: () => void = () => {}
    e.world.gate = new Promise<void>((resolve) => { open = resolve })
    await e.k.click(must(e.button('Send request'), 'Send request'))
    await settle(e.k, 2, 5)
    assert.ok(e.button('Sending…'), 'the button says what it is doing')
    assert.equal((e.button('Sending…') as HTMLButtonElement).disabled, true)
    assert.equal(daysBox(e).disabled, true, 'the boxes wait too')

    open()
    await settle(e.k, 8, 10)
    assert.equal(e.to('/leave/encashments', 'POST').length, 1)
    assert.ok(e.button('Send request'), 'ready again')
    assert.equal(daysBox(e).disabled, false)
  })
})

describe('when nothing can be cashed in', () => {
  it('shows the server’s reason as the page instead of a blank card, and no form', async () => {
    const e = await openPage({ world: { options: optionsFixture({ leave_types: [], reason: 'No leave can be cashed in yet.' }) } })
    assert.match(page(e), /Nothing to cash in yet/)
    assert.match(page(e), /No leave can be cashed in yet\./)
    assert.equal(e.k.all('form').length, 0)
    assert.doesNotMatch(page(e), /Cash in leave/)
    assert.doesNotMatch(page(e), /Your requests/, 'no requests, nothing to list')
  })

  it('shows the reason for an organisation that has not turned leave policy on, in the server’s words', async () => {
    const e = await openPage({ world: { options: optionsFixture({ engine_on: false, leave_types: [], reason: 'Leave policy is not turned on for your organisation.' }) } })
    assert.match(page(e), /Leave policy is not turned on for your organisation\./)
    assert.equal(e.k.all('form').length, 0)
  })

  it('still shows the requests a person made before, and has a sentence of its own when the server gave no reason', async () => {
    const e = await openPage({ world: { options: optionsFixture({ leave_types: [], reason: null }), rows: [rowFixture({ id: 4, status: 'approved', amount: 4839, payroll_month: 'Dec', payroll_year: 2026 })] } })
    assert.match(page(e), /No leave can be cashed in yet\./)
    assert.match(page(e), /Your requests/)
    assert.match(textOf(row(e, 4)), /3 days of Casual leave/)
  })
})

describe('your requests', () => {
  it('says there are none yet, under the card', async () => {
    const e = await openPage()
    assert.match(page(e), /Your requests/)
    assert.match(page(e), /You have not asked to cash in any leave yet\./)
  })

  it('shows each request with its leave type, days, status as a word and an icon, the day asked and, once approved, the amount and the month', async () => {
    const e = await openPage({
      world: {
        rows: [
          rowFixture({ id: 1, days: 3 }),
          rowFixture({ id: 2, status: 'approved', days: 5, amount: 4839, payroll_month: 'Dec', payroll_year: 2026, created_at: '2026-12-18 09:00:00' }),
          rowFixture({ id: 3, status: 'rejected', days: 2, decision_note: 'Not this month', reason: 'Trip' }),
          rowFixture({ id: 4, status: 'cancelled', days: 1 }),
        ],
      },
    })
    assert.deepEqual(
      [1, 2, 3, 4].map((id) => textOf(row(e, id).querySelector('span.rounded-full'))),
      ['Waiting', 'Approved', 'Rejected', 'Cancelled'],
    )
    for (const id of [1, 2, 3, 4]) assert.ok(row(e, id).querySelector('span.rounded-full svg[aria-hidden="true"]'), `request ${id} has an icon beside the word`)
    assert.match(textOf(row(e, 1)), /3 days of Casual leave Asked on 20 Dec 2026/)
    assert.match(textOf(row(e, 2)), /5 days of Casual leave Asked on 18 Dec 2026 ₹4,839 · Paid with December 2026 pay/)
    assert.match(textOf(row(e, 3)), /Reason: Trip/)
    assert.match(textOf(row(e, 3)), /Note: Not this month/)
    assert.doesNotMatch(textOf(row(e, 1)), /₹/, 'no amount until it is approved')
  })

  it('shows the newest first', async () => {
    const e = await openPage({ world: { rows: [rowFixture({ id: 1 }), rowFixture({ id: 3 }), rowFixture({ id: 2 })] } })
    assert.deepEqual(e.k.all('[data-request]').map((item) => item.getAttribute('data-request')), ['3', '2', '1'])
  })

  it('offers Cancel on a waiting request only, and takes it back with the right call', async () => {
    const e = await openPage({ world: { rows: [rowFixture({ id: 1 }), rowFixture({ id: 2, status: 'approved', amount: 100 }), rowFixture({ id: 3, status: 'rejected' }), rowFixture({ id: 4, status: 'cancelled' })] } })
    assert.deepEqual(e.k.all('[data-request] button').map((item) => item.getAttribute('aria-label')), ['Cancel the request for 3 days of Casual leave'])
    assert.equal(textOf(e.k.one('[data-request="1"] button')), 'Cancel')

    await press(e, 'Cancel the request for 3 days of Casual leave')
    const sent = e.to('/leave/encashments/1/cancel', 'POST')
    assert.equal(sent.length, 1)
    assert.match(page(e), /Your request was cancelled\./)
    assert.equal(textOf(row(e, 1).querySelector('span.rounded-full')), 'Cancelled')
    assert.equal(row(e, 1).querySelectorAll('button').length, 0, 'nothing left to cancel')
    assert.equal(e.to('/leave/encashments/options', 'GET').length, 2, 'what can be cashed in is read again: the days are back')
  })

  it('shows the sentence in the request’s own row when the cancel is refused, and leaves it waiting', async () => {
    const e = await openPage({ world: { rows: [rowFixture({ id: 1 })], refuseCancel: 'This request has already been decided.' } })
    await press(e, 'Cancel the request for 3 days of Casual leave')
    assert.match(textOf(row(e, 1)), /This request has already been decided\./)
    assert.ok(row(e, 1).querySelector('[role="alert"]'))
    assert.equal(textOf(row(e, 1).querySelector('span.rounded-full')), 'Waiting')
    assert.doesNotMatch(page(e), /Your request was cancelled/)
    assert.equal((e.button('Cancel the request for 3 days of Casual leave') as HTMLButtonElement).disabled, false, 'it can be tried again')
  })
})

describe('waiting for you', () => {
  const approver = () => ({ rows: [rowFixture({ id: 1 }), othersFixture({ id: 7 }), othersFixture({ id: 8, user_id: 50, employee_name: 'Ravi Menon', department: null, days: 1.5, reason: null, leave_type: 'Earned leave' }), othersFixture({ id: 9, status: 'approved' })] })

  it('shows other people’s waiting requests with Approve and Reject, and not their decided ones or the approver’s own', async () => {
    const e = await openPage({ world: approver() })
    assert.match(page(e), /Waiting for you/)
    assert.deepEqual(e.k.all('[data-waiting]').map((item) => item.getAttribute('data-waiting')), ['8', '7'])
    assert.match(textOf(row(e, 7)), /Priya Shah, Sales 5 days of Casual leave Asked on 20 Dec 2026 Reason: Family function/)
    assert.match(textOf(row(e, 8)), /^Ravi Menon 1\.5 days of Earned leave/)
    assert.deepEqual(
      e.k.all('[data-waiting="7"] button').map((item) => item.getAttribute('aria-label')),
      ['Approve 5 days of Casual leave for Priya Shah', 'Reject 5 days of Casual leave for Priya Shah'],
    )
    assert.equal(textOf(e.k.one('[data-waiting="7"] button')), 'Approve')
    assert.equal(e.k.all('[data-request="1"] button').map((item) => textOf(item)).join(','), 'Cancel', 'the approver’s own request can be cancelled, never approved')
    assert.equal(e.k.all('[data-request="9"]').length, 0, 'someone else’s request is not under "Your requests"')
  })

  it('is not on the page when no one else has a request waiting', async () => {
    const e = await openPage({ world: { rows: [rowFixture({ id: 1 }), othersFixture({ id: 9, status: 'approved' })] } })
    assert.doesNotMatch(page(e), /Waiting for you/)
    assert.equal(e.k.all('[data-waiting]').length, 0)
  })

  it('approves with the decision call, says so with the sentence about the pay, and the request leaves the list', async () => {
    const note = 'Payroll counts a month with no attendance or leave as zero days, so this may show as zero in December.'
    const e = await openPage({ world: { ...approver(), approvalNote: note } })
    await press(e, 'Approve 5 days of Casual leave for Priya Shah')

    const sent = e.to('/leave/encashments/7/decision', 'POST')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].body?.status, 'approved')
    assert.equal(sent[0].body?.token, 'test-token')
    assert.match(page(e), /Approved for Priya Shah\. Payroll counts a month with no attendance or leave as zero days/)
    assert.equal(e.k.all('[data-waiting="7"]').length, 0)
    assert.equal(e.k.all('[data-waiting="8"]').length, 1, 'the others are still waiting')
  })

  it('rejects with the same call and the other word', async () => {
    const e = await openPage({ world: approver() })
    await press(e, 'Reject 5 days of Casual leave for Priya Shah')

    const sent = e.to('/leave/encashments/7/decision', 'POST')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].body?.status, 'rejected')
    assert.match(page(e), /Rejected for Priya Shah\./)
    assert.equal(e.k.all('[data-waiting="7"]').length, 0)
  })

  it('shows a refused approval in the server’s sentence, in the row it belongs to, and leaves the request waiting', async () => {
    const locked = 'Payroll for December 2026 and January 2027 is locked. Ask payroll to reopen a month.'
    const e = await openPage({ world: { ...approver(), refuseDecision: locked } })
    await press(e, 'Approve 5 days of Casual leave for Priya Shah')

    assert.match(textOf(row(e, 7)), /Payroll for December 2026 and January 2027 is locked\. Ask payroll to reopen a month\./)
    assert.ok(row(e, 7).querySelector('[role="alert"]'), 'announced at once')
    assert.doesNotMatch(textOf(row(e, 8)), /locked/, 'only that row')
    assert.equal(e.k.all('[data-waiting="7"]').length, 1)
    assert.doesNotMatch(page(e), /Approved for/)
    assert.equal((e.button('Approve 5 days of Casual leave for Priya Shah') as HTMLButtonElement).disabled, false, 'it can be tried again')
  })

  it('clears a row’s sentence when that row is tried again', async () => {
    const e = await openPage({ world: { ...approver(), refuseDecision: 'Payroll is locked.' } })
    await press(e, 'Approve 5 days of Casual leave for Priya Shah')
    assert.match(textOf(row(e, 7)), /Payroll is locked\./)

    e.world.refuseDecision = null
    await press(e, 'Approve 5 days of Casual leave for Priya Shah')
    assert.equal(e.k.all('[data-waiting="7"]').length, 0)
    assert.doesNotMatch(page(e), /Payroll is locked/)
  })
})

describe('loading, failing and signing in again', () => {
  it('draws a skeleton while the first read is out, then the page', async () => {
    let open: () => void = () => {}
    const e = await openPage({ world: { gate: new Promise<void>((resolve) => { open = resolve }) } }, 2)
    const skeleton = e.k.one('[role="status"][aria-label="Loading leave encashment…"]')
    assert.ok(skeleton, 'a skeleton is on screen while the server has not answered')
    assert.match(page(e), /Leave encashment/, 'the title is already there')
    assert.equal(e.k.all('form').length, 0)

    open()
    await settle(e.k, 8, 10)
    assert.equal(e.k.one('[aria-label="Loading leave encashment…"]'), null)
    assert.equal(e.k.all('form').length, 1)
  })

  it('says it could not load, with a way to try again, and loads once the server answers', async () => {
    const e = await openPage({ world: { optionsStatus: 500 } })
    assert.match(page(e), /Leave encashment could not be loaded/)
    assert.match(page(e), /That did not work\. Try again in a moment\./)
    assert.equal(e.k.all('form').length, 0)
    assert.doesNotMatch(page(e), /500|Server Error|The server failed/)

    e.world.optionsStatus = 200
    await press(e, 'Try again')
    assert.equal(e.k.all('form').length, 1)
    assert.doesNotMatch(page(e), /could not be loaded/)
  })

  it('shows "no access" in a sentence, with nothing to retry, when the server refuses the person', async () => {
    const e = await openPage({ world: { listStatus: 403 } })
    assert.match(page(e), /You do not have access to this\. Ask your administrator\./)
    assert.equal(e.button('Try again'), null)
  })

  it('asks to sign in again when the session has ended', async () => {
    const e = await openPage({ world: { optionsStatus: 401 } })
    assert.match(page(e), /Your session has ended\. Sign in again to continue\./)
    const link = e.k.all('a').find((anchor) => textOf(anchor) === 'Sign in again')
    assert.equal(link?.getAttribute('href'), '/login')
  })
})

describe('the words and the controls', () => {
  const DATABASE_WORDS = /leave_types|user_id|leave_type_id|scope_id|sub_institute|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

  function check(e: EncashmentKit, where: string) {
    const parts = readableParts(e.k.w.document.body)
    assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

    for (const part of parts) {
      assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
      assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
    }
  }

  it('holds none of the maker’s vocabulary and none of the database’s, in every state a person can reach', async () => {
    const rows = { rows: [rowFixture({ id: 1 }), rowFixture({ id: 2, status: 'approved', amount: 4839, payroll_month: 'Dec', payroll_year: 2026 }), rowFixture({ id: 3, status: 'rejected', decision_note: 'No' }), rowFixture({ id: 4, status: 'cancelled' }), othersFixture({ id: 7 })] }
    const e = await openPage({ world: rows })
    check(e, 'the page')
    await type(e, '2.3')
    check(e, 'a number that is not days')
    await type(e, '5')
    check(e, 'the money line')
    await press(e, 'Approve 5 days of Casual leave for Priya Shah')
    check(e, 'after an approval')
    await disposeAll()
    current?.restore()

    const empty = await openPage({ world: { options: optionsFixture({ leave_types: [], reason: 'No leave can be cashed in yet.' }) } })
    check(empty, 'the empty state')
    await disposeAll()
    current?.restore()

    const failed = await openPage({ world: { optionsStatus: 500 } })
    check(failed, 'the error')
    await disposeAll()
    current?.restore()

    const refused = await openPage({ world: { refuseRequest: { message: 'You can cash in up to 8 days.', errors: { days: ['You can cash in up to 8 days.'] } } } })
    await type(refused, '9')
    await press(refused, 'Send request')
    check(refused, 'a refused request')
  })

  it('can fail: a banned word in what is drawn is found', async () => {
    const e = await openPage({ world: { options: optionsFixture({ leave_types: [], reason: 'The leave engine has no ledger for you.' }) } })
    assert.throws(() => check(e, 'a reason with banned words'), /engine/)
  })

  it('gives every control a name, and every box a label', async () => {
    const e = await openPage({ world: { rows: [rowFixture({ id: 1 }), othersFixture({ id: 7 })] } })
    const document = e.k.w.document

    for (const control of e.k.all('button')) assert.ok((control.getAttribute('aria-label') ?? textOf(control)).length > 0, 'a button has a name')
    for (const control of e.k.all('form input, form select')) {
      const id = control.getAttribute('id')
      assert.ok(id && document.querySelector(`label[for="${id}"]`), `the box ${id} has a label`)
    }
    // A button that names a person's request starts with the word it shows, so a voice command for the word finds it.
    for (const control of e.k.all('button[aria-label]')) assert.ok(control.getAttribute('aria-label')!.startsWith(textOf(control).split(' ')[0].replace('…', '')), control.getAttribute('aria-label')!)
    assert.ok(e.k.all('[aria-live="polite"]').length >= 2, 'the sentence about the days and about a row are announced when they change')
  })

  it('keeps every box and button at 40 pixels, and stacks on a phone: two columns only from the small breakpoint up', async () => {
    const e = await openPage({ world: { rows: [rowFixture({ id: 1 }), othersFixture({ id: 7 })] } })

    for (const control of e.k.all('form input, form select, form button[type="submit"], [data-request] button, [data-waiting] button')) {
      assert.match(control.className, /(^|\s)h-10(\s|$)/, `${control.tagName} is 40 pixels high`)
    }
    const grid = must(e.k.one('form > div.grid'), 'the card grid')
    assert.match(grid.className, /sm:grid-cols-2/)
    assert.doesNotMatch(grid.className.replace(/sm:grid-cols-2/g, ''), /grid-cols-/, 'one column until the small breakpoint')
    for (const item of e.k.all('[data-request], [data-waiting]')) {
      assert.match(item.className, /flex-col/)
      assert.match(item.className, /sm:flex-row/)
    }
  })
})

describe('the source of the page keeps to the rules of the words', () => {
  const DIR = path.join(process.cwd(), 'components', 'domain', 'hrms', 'hrit', 'leave-management', 'leave-encashment')
  const files = () => {
    const out: string[] = []
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name))
        else if (/\.tsx?$/.test(entry.name)) out.push(path.join(dir, entry.name))
      }
    }
    walk(DIR)
    return out
  }

  it('has no sentence of its own in its JSX text: every word is in copy.ts', () => {
    const stray = (source: string) => [...source.matchAll(/>\s*([A-Z][a-z]+(?: [a-z]+)+[.?]?)\s*</g)].map((match) => match[1])
    assert.deepEqual(stray('<p className="x">Add your own questions</p>'), ['Add your own questions'], 'the check can fail')

    assert.ok(files().length >= 4)
    for (const file of files()) assert.deepEqual(stray(readFileSync(file, 'utf8')), [], `${path.basename(file)} has sentences outside copy.ts`)
  })

  it('keeps colour, type and decoration to the product’s own tokens', () => {
    for (const file of files()) {
      const code = readFileSync(file, 'utf8')
      assert.doesNotMatch(code, /gradient|shadow-\[|drop-shadow|blur-|animate-pulse|animate-ping|uppercase|tracking-wide|tracking-wider|tracking-widest/i, `${path.basename(file)} has decoration`)
      assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(/, `${path.basename(file)} names a colour`)
      assert.doesNotMatch(code, /\p{Extended_Pictographic}/u, `${path.basename(file)} has an emoji`)
    }
  })
})
