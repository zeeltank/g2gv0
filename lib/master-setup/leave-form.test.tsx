import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, openArea, textOf, type Opened } from './kit'
import { detailFixture } from './fake-client'

/**
 * The leave rules in a fake browser: what hides when it does not apply (by month for monthly days, the carry limit unless days carry over, "runs out" for unpaid leave), the
 * examples a new leave type starts from, "More rules" and its count, and the month the year starts in. The preview is the server's, answered here by the fake from the payload.
 */

const input = (e: Opened, path: string) => e.field(path) as HTMLInputElement
const has = (e: Opened, path: string) => Array.from(e.doc().querySelectorAll('[data-field]')).some((element) => element.getAttribute('data-field') === path)
const rowWords = (e: Opened) => e.text()

describe('the leave rules: tabs and examples', () => {
  afterEach(disposeAll)

  it('draws the leave types the organisation has as tabs, and says which have no rules yet', async () => {
    const e = await openArea()
    const tabs = e.k.all('[role="tab"]')
    assert.deepEqual(tabs.map(textOf), ['Casual leave', 'Sick leave · not set', 'Earned leave · not set'])
    assert.deepEqual(tabs.map((tab) => tab.getAttribute('aria-selected')), ['true', 'false', 'false'])
    assert.equal(e.k.one('[role="tablist"]')!.getAttribute('aria-label'), 'Leave types')
  })

  it('starts a leave type with no rules from the server’s examples, labelled as examples, and fills the rules in when one is chosen', async () => {
    const e = await openArea()
    await e.press('Sick leave · not set')
    assert.match(rowWords(e), /Sick leave has no rules yet\./)
    assert.match(rowWords(e), /Start from an example/)
    assert.match(rowWords(e), /These are examples\. You can change every number\./)
    assert.match(rowWords(e), /Once a year 21 days arrive on 1 April and up to 5 carry over\./)
    assert.match(rowWords(e), /Every month 1\.75 days arrive each month and nothing carries over\./)
    assert.equal(has(e, 'leave_types.13.amount'), false, 'no rules until one is chosen')

    await e.choosing('Every month')
    assert.equal(e.radio('Every month').checked, true)
    assert.equal(input(e, 'leave_types.13.amount').value, '1.75')
    assert.match(rowWords(e), /days every month/)
    assert.equal(e.k.all('[role="tab"]').map(textOf)[1], 'Sick leave', 'the tab no longer says "not set"')
    assert.equal(e.dirty.at(-1), true, 'starting a rule is a change')
  })

  it('offers a plain start when the server lists no examples', async () => {
    const e = await openArea({ detail: detailFixture({ presets: [] }) })
    await e.press('Sick leave · not set')
    await e.press('Set rules for Sick leave')
    assert.ok(has(e, 'leave_types.13.amount'))
  })

  it('says so, instead of drawing an empty screen, when the organisation has no leave types', async () => {
    const e = await openArea({ detail: detailFixture({ pickers: { ...detailFixture().pickers, leave_types: [] }, levels: [] }) })
    assert.match(rowWords(e), /Add a leave type in Leave types and holidays first\./)
  })
})

describe('the leave rules: each row hides what does not apply', () => {
  afterEach(disposeAll)

  it('takes "pro rata by month" away from days that arrive monthly, and moves the choice to the full amount', async () => {
    const e = await openArea()
    assert.equal(e.radio('Pro rata by month').checked, true)
    assert.ok(e.radio('Pro rata by day'))

    await e.choosing('Every month')
    assert.throws(() => e.radio('Pro rata by month'), /could not find/)
    assert.equal(e.radio('Full amount').checked, true)
    assert.ok(e.radio('Pro rata by day'), 'by day stays')
    assert.match(rowWords(e), /days every month/)
    assert.equal(has(e, 'cycle_start_month'), false, 'the month the year starts in is for yearly days')

    await e.choosing('Once a year')
    assert.equal(e.radio('Pro rata by month').checked === false, true)
    assert.ok(e.radio('Pro rata by month'), 'it is back for yearly days')
  })

  it('shows the carry limit only when days carry over, the maximum only for "keep adding", and the expiry for both', async () => {
    const e = await openArea()
    assert.equal(e.radio('Carry over').checked, true)
    assert.ok(has(e, 'leave_types.12.carry_cap'))
    assert.equal(has(e, 'leave_types.12.max_balance'), false)
    assert.ok(has(e, 'leave_types.12.carry_expiry_months'))
    assert.equal(input(e, 'leave_types.12.carry_cap').value, '5')

    await e.choosing('Expire')
    assert.equal(has(e, 'leave_types.12.carry_cap'), false)
    assert.equal(has(e, 'leave_types.12.max_balance'), false)
    assert.equal(has(e, 'leave_types.12.carry_expiry_months'), false, 'nothing carries over, so nothing can expire later')

    await e.choosing('Keep adding')
    assert.equal(has(e, 'leave_types.12.carry_cap'), false)
    assert.ok(has(e, 'leave_types.12.max_balance'))
    assert.ok(has(e, 'leave_types.12.carry_expiry_months'))
    assert.equal(input(e, 'leave_types.12.max_balance').value, '', 'a maximum is something the person has to say')

    await e.choosing('Carry over')
    assert.equal(input(e, 'leave_types.12.carry_cap').value, '5', 'the number they had is still there')
  })

  it('takes "when days run out" away from leave that is not paid, and shows the limit below zero only when it is allowed', async () => {
    const e = await openArea()
    assert.match(rowWords(e), /When days run out/)
    assert.equal(has(e, 'leave_types.12.negative_limit'), false)

    await e.choosing('Allow below zero')
    assert.ok(has(e, 'leave_types.12.negative_limit'))
    await e.choosing('Block the request')
    assert.equal(has(e, 'leave_types.12.negative_limit'), false)

    await e.k.click(e.field('leave_types.12.paid'))
    await e.quiet()
    assert.doesNotMatch(rowWords(e), /When days run out/)
    assert.throws(() => e.radio('Extra days unpaid'), /could not find/)
    assert.match(rowWords(e), /Days taken are not paid\./)

    await e.k.click(e.field('leave_types.12.paid'))
    await e.quiet()
    assert.match(rowWords(e), /When days run out/, 'back for paid leave')
  })

  it('draws the month the year starts in as a list of the server’s months while the rules are not in use, and as words once they are', async () => {
    const e = await openArea()
    const select = e.field('cycle_start_month') as HTMLSelectElement
    assert.deepEqual(Array.from(select.options).map((option) => option.text), ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'])
    assert.equal(select.value, '4')
    assert.match(rowWords(e), /Everyone gets/)
    assert.match(rowWords(e), /days on 1/)

    await e.k.unmount()
    const live = await openArea({ detail: detailFixture({ live: { live: true, from: '2026-04-01' } }) })
    assert.equal(has(live, 'cycle_start_month'), false, 'the year cannot move once the rules are in use')
    assert.match(live.text(), /days on 1 April/)
  })
})

describe('the leave rules: More rules', () => {
  afterEach(disposeAll)

  it('folds the rare rules away with the count of how many are set, and opens them in place', async () => {
    const e = await openArea()
    assert.match(e.text(), /More rules none set/)
    assert.equal(has(e, 'leave_types.12.notice_days'), false)

    await e.press('More rules none set')
    for (const key of ['eligibility_after_months', 'min_days', 'max_days', 'notice_days', 'half_day', 'backdate_days']) assert.ok(has(e, `leave_types.12.${key}`), key)

    await e.typeDays('leave_types.12.notice_days', '2')
    assert.match(e.text(), /More rules 1 set/)
    assert.equal(e.named('More rules 1 set')!.getAttribute('aria-expanded'), 'true')
  })

  it('reads days with at most two decimals and keeps what is half typed in the box without sending it on', async () => {
    const e = await openArea()
    await e.typeDays('leave_types.12.amount', '24')
    assert.equal(input(e, 'leave_types.12.amount').value, '24')

    await e.typeDays('leave_types.12.amount', '24.')
    assert.equal(input(e, 'leave_types.12.amount').value, '24.')

    await e.typeDays('leave_types.12.amount', '24.555')
    assert.equal(input(e, 'leave_types.12.amount').value, '24.', 'a third decimal is not taken')

    await e.typeDays('leave_types.12.amount', '')
    assert.equal(input(e, 'leave_types.12.amount').value, '', 'the box may be empty while the person types')

    await e.k.act(async () => {
      input(e, 'leave_types.12.amount').dispatchEvent(new e.k.w.FocusEvent('focusout', { bubbles: true }))
      input(e, 'leave_types.12.amount').dispatchEvent(new e.k.w.FocusEvent('blur'))
    })
    await e.quiet()
    assert.equal(input(e, 'leave_types.12.amount').value, '24', 'on leaving the box it shows the rule’s number again')
  })

  it('lets a limit be empty where "no limit" is an answer', async () => {
    const e = await openArea()
    await e.press('More rules none set')
    await e.typeDays('leave_types.12.max_days', '10')
    assert.equal(input(e, 'leave_types.12.max_days').value, '10')
    await e.typeDays('leave_types.12.max_days', '')
    assert.equal(input(e, 'leave_types.12.max_days').getAttribute('placeholder'), 'No limit')
    assert.match(e.text(), /More rules none set/, 'emptied again, so none is set')
  })

  it('chooses a month from the list', async () => {
    const e = await openArea()
    await choose(e.k, e.field('cycle_start_month'), '1')
    await e.quiet()
    assert.equal((e.field('cycle_start_month') as HTMLSelectElement).value, '1')
    assert.equal(e.dirty.at(-1), true)
  })
})
