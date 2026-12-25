import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { screenKit, type Call } from '../leads/screen-kit'
import { acceptTick, conversionNotice, convertBlockedReason, runFollowUps, stageValue, wonTick } from './quote-actions'
import { EVERYTHING, menuFor, openQuote, quote, type QuoteScreen, type World } from './quote-harness'

/**
 * "Convert to order" on a quote's page (chain effort, W1), first as rules (lib/sales-orders/quote-actions.ts) and then as a person meets it: the REAL page, the REAL dialog, the real
 * sidebar hook and service client, only the network replaced.
 *
 * What a person must be able to rely on: one button on the quote that makes the order from it (the quote's lines, header and terms are copied by the server); two ticks, both on, that
 * also mark the quote Accepted and the opportunity won, each with a plain reason when it is off; the order, the quote and the opportunity written IN THAT ORDER, each by the endpoint that
 * already owns it; a failure of a follow-up said in words while the order stands; and, once the quote has its order, "Open order" instead.
 */

const path = (call: Call): string => call.path.replace(/^.*\/crm/, '/crm')
const writes = (s: QuoteScreen): string[] => s.writes().map((c) => `${c.method} ${path(c)}`)
const ORDER_ANSWER = { status: 1, message: 'Sales order created from quote.', data: { id: '88', soNo: 'SO-0088', total: 1180 } }

/** Wait (in short steps, for at most about 3 seconds) until `ok()`: the follow-ups are separate requests one after the other. */
async function until(s: QuoteScreen, ok: () => boolean, what: string) {
  const stop = Date.now() + 3000
  while (!ok()) {
    if (Date.now() > stop) assert.fail(`timed out waiting for ${what}`)
    await s.k.tick(20)
  }
}

/** The ordinary world: every write succeeds, the deal has an organization and is still open. */
function world(over: World = {}): World {
  return {
    respond: (call) => {
      if (call.method === 'POST' && call.path.endsWith('/crm/sales-orders/from-quote/7')) return ORDER_ANSWER
      if (call.method === 'PUT' && call.path.endsWith('/crm/quotes/7')) return { status: 1, message: 'Quote updated.', data: quote({ quoteStage: (call.body as { quoteStage?: string }).quoteStage ?? 'Draft' }) }
      if (call.method === 'PUT' && call.path.endsWith('/crm/opportunities/31/stage')) return { status: 1, message: 'Stage changed.', data: { id: '31', name: 'Hillcrest deal', salesStage: (call.body as { salesStage?: string }).salesStage } }
      return undefined
    },
    ...over,
  }
}

async function openConvert(over: World = {}) {
  const s = await openQuote(world(over))
  const button = s.header('button[data-convert-order]')
  assert.ok(button, 'the Convert to order button is drawn')
  await s.k.click(button)
  await s.k.tick(80)
  return s
}

async function create(s: QuoteScreen) {
  const button = s.dialogButton('Create Sales Order')
  assert.ok(button, 'the dialog has its Create Sales Order button')
  await s.k.click(button)
}

describe('the rules of Convert to order', () => {
  it('"Mark quote Accepted" is on, unless the quote already is Accepted or the person may not edit quotes', () => {
    assert.deepEqual(acceptTick({ stage: 'Draft', canEditQuote: true, acceptedWord: 'Accepted' }), { visible: true, checked: true, disabled: false, label: 'Mark quote Accepted', hint: null })
    const already = acceptTick({ stage: ' accepted ', canEditQuote: true, acceptedWord: 'Accepted' })
    assert.equal(already.disabled, true)
    assert.equal(already.checked, false)
    assert.equal(already.hint, 'This quote is already Accepted.')
    const noRight = acceptTick({ stage: 'Sent', canEditQuote: false, acceptedWord: 'Accepted' })
    assert.deepEqual([noRight.disabled, noRight.checked, noRight.hint], [true, false, 'You do not have the right to edit quotes.'])
    assert.equal(acceptTick({ stage: null, canEditQuote: true, acceptedWord: 'Agreed' }).label, 'Mark quote Agreed', 'the picklist\'s own word')
  })

  it('"Mark opportunity <won stage>" carries the organisation\'s own won stage and is on only for an open deal that has an organization and that the person may edit', () => {
    const open = { organizationId: '58', salesStage: 'Proposal/Quotation' }
    const on = wonTick({ hasOpportunity: true, canEditOpportunity: true, deal: open, wonStage: 'Closed Won', lostStage: 'Closed Lost' })
    assert.deepEqual(on, { visible: true, checked: true, disabled: false, label: 'Mark opportunity Closed Won', hint: null })
    assert.equal(wonTick({ hasOpportunity: true, canEditOpportunity: true, deal: open, wonStage: 'Deal Won', lostStage: 'Deal Lost' }).label, 'Mark opportunity Deal Won')

    const off = (args: Partial<Parameters<typeof wonTick>[0]>) => wonTick({ hasOpportunity: true, canEditOpportunity: true, deal: open, wonStage: 'Closed Won', lostStage: 'Closed Lost', ...args })
    assert.equal(off({ hasOpportunity: false }).visible, false, 'a quote with no opportunity has no such tick')
    assert.match(off({ canEditOpportunity: false }).hint ?? '', /right to edit opportunities/)
    assert.match(off({ deal: undefined }).hint ?? '', /Reading the opportunity/)
    assert.match(off({ deal: null }).hint ?? '', /could not be read/)
    assert.match(off({ deal: { organizationId: null, salesStage: 'Proposal/Quotation' } }).hint ?? '', /no organization yet/)
    assert.equal(off({ deal: { organizationId: '58', salesStage: 'closed won' } }).hint, 'This opportunity is already Closed Won.')
    assert.equal(off({ deal: { organizationId: '58', salesStage: 'Closed Lost' } }).hint, 'This opportunity is already Closed Lost.')
    assert.equal(off({ deal: { organizationId: '58', salesStage: 'Deal Lost' }, lostStage: 'Deal Lost' }).hint, 'This opportunity is already Deal Lost.')
    for (const stop of [off({ canEditOpportunity: false }), off({ deal: null }), off({ deal: { organizationId: null, salesStage: 'Prospecting' } })]) {
      assert.equal(stop.disabled, true)
      assert.equal(stop.checked, false)
    }
  })

  it('says why a quote cannot be turned into an order in the words the server answers with', () => {
    assert.equal(convertBlockedReason('Rejected', 3), 'A rejected quote cannot be turned into an order.')
    assert.equal(convertBlockedReason(' expired', 3), 'An expired quote cannot be turned into an order. Change its stage first.')
    assert.equal(convertBlockedReason('Draft', 0), 'This quote has no line items, so there is nothing to order. Add the products first.')
    assert.equal(convertBlockedReason('Draft', null), null, 'while the lines are being read, nothing is said')
    for (const stage of ['Draft', 'Sent', 'Accepted', 'Revised', null, 'Created']) assert.equal(convertBlockedReason(stage, 2), null, String(stage))
  })

  it('runs the ticked follow-ups in order (the quote, then the opportunity), only when ticked, and one failing does not stop the other', async () => {
    const log: string[] = []
    const actions = { acceptQuote: async () => { log.push('quote') }, winOpportunity: async () => { log.push('deal') } }
    const words = { acceptedWord: 'Accepted', wonStage: 'Closed Won' }

    assert.deepEqual(await runFollowUps({ accept: true, win: true }, actions, words), { done: ['The quote is now Accepted.', 'The opportunity is now Closed Won.'], failed: [] })
    assert.deepEqual(log, ['quote', 'deal'])

    log.length = 0
    assert.deepEqual(await runFollowUps({ accept: false, win: false }, actions, words), { done: [], failed: [] })
    assert.deepEqual(log, [], 'nothing ticked, nothing called')

    log.length = 0
    const refused = await runFollowUps({ accept: true, win: true }, { acceptQuote: async () => { throw new Error('You do not have the right to edit quotes') }, winOpportunity: actions.winOpportunity }, words)
    assert.deepEqual(refused.failed, ['The quote could not be marked Accepted: You do not have the right to edit quotes.'])
    assert.deepEqual(refused.done, ['The opportunity is now Closed Won.'], 'the opportunity still ran')
    assert.deepEqual(log, ['deal'])

    const both = await runFollowUps({ accept: true, win: true }, { acceptQuote: async () => { throw new Error('') }, winOpportunity: async () => { throw 'plain text' } }, words)
    assert.deepEqual(both.failed, ['The quote could not be marked Accepted: the server gave no reason.', 'The opportunity could not be marked Closed Won: the server gave no reason.'])
  })

  it('joins what the server said, what was done and what failed into one notice', () => {
    assert.equal(conversionNotice('Sales order created from quote.', { done: ['The quote is now Accepted.'], failed: ['The opportunity could not be marked Closed Won: no.'] }),
      'Sales order created from quote. The quote is now Accepted. The opportunity could not be marked Closed Won: no.')
    assert.equal(conversionNotice(' Sales order created from quote. ', { done: [], failed: [] }), 'Sales order created from quote.')
  })

  it('reads a stage word from the organisation\'s own picklist, else uses the plain word', () => {
    assert.equal(stageValue([{ value: 'Agreed' }, { value: 'sent' }], 'Sent'), 'sent')
    assert.equal(stageValue([{ value: 'Agreed' }], 'Accepted'), 'Accepted')
    assert.equal(stageValue(undefined, 'Accepted'), 'Accepted')
  })
})

describe('a quote\'s page: Convert to order', () => {
  afterEach(async () => { await disposeAll() })

  it('draws the button for a person who may add sales orders, "Open order" for a quote that has its order, and neither for a person with no sales order right', async () => {
    const s = await openQuote(world())
    assert.equal(s.header('button[data-convert-order]')?.textContent?.trim(), 'Convert to order')
    absent(s.header('button[data-open-order]'), 'no Open order before there is an order')
    s.restore()
    await disposeAll()

    const has = await openQuote(world({ quote: { salesOrderId: '41' } }))
    assert.equal(has.header('button[data-open-order]')?.textContent?.trim(), 'Open order')
    absent(has.header('button[data-convert-order]'), 'a quote that has its order is not converted again')
    await has.k.click(has.header('button[data-open-order]')!)
    assert.equal(has.router.written.at(-1), '/module/crm/sales/sales-orders/41', 'it opens the order the quote answered with')
    has.restore()
    await disposeAll()

    const viewOnly = await openQuote(world({ grants: { ...EVERYTHING, orders: ['view'] } }))
    absent(viewOnly.header('button[data-convert-order]'), 'view alone cannot add an order')
    viewOnly.restore()
    await disposeAll()

    const none = await openQuote(world({ grants: { ...EVERYTHING, orders: [] }, quote: { salesOrderId: '41' } }))
    absent(none.header('button[data-convert-order]'), 'no row, no button')
    absent(none.header('button[data-open-order]'), 'and no way to open an order the person may not see')
    none.restore()
  })

  it('opens the "from quote" dialog with both ticks on; Create makes the order, then accepts the quote, then wins the opportunity, then opens the order', async () => {
    const s = await openConvert()
    assert.ok(s.k.bodyText().includes('Create Sales Order from Quote'), 'the existing conversion dialog')
    assert.equal(s.tickBox('accept')?.checked, true, 'the accept tick starts on')
    assert.equal(s.tickBox('won')?.checked, true, 'the won tick starts on')
    assert.ok(s.tick('accept')!.textContent!.includes('Mark quote Accepted'))
    assert.ok(s.tick('won')!.textContent!.includes('Mark opportunity Closed Won'))
    assert.deepEqual(writes(s), [], 'nothing is written until Create is pressed')

    await create(s)
    await until(s, () => s.router.written.length > 0, 'the order to be opened')

    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7', 'PUT /crm/quotes/7', 'PUT /crm/opportunities/31/stage'], 'the three writes, in this order, each by the endpoint that owns it')
    assert.equal((s.writes()[1].body as { quoteStage: string }).quoteStage, 'Accepted')
    assert.equal((s.writes()[2].body as { salesStage: string }).salesStage, 'Closed Won')
    assert.equal(s.router.written.at(-1), '/module/crm/sales/sales-orders/88')
    s.restore()
  })

  it('unticking both makes only the order, and the order is still opened', async () => {
    const s = await openConvert()
    await s.k.click(s.tickBox('accept')!)
    await s.k.click(s.tickBox('won')!)
    assert.equal(s.tickBox('accept')?.checked, false)
    assert.equal(s.tickBox('won')?.checked, false)
    await create(s)
    await until(s, () => s.router.written.length > 0, 'the order to be opened')
    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7'])
    assert.equal(s.router.written.at(-1), '/module/crm/sales/sales-orders/88')
    s.restore()
  })

  it('the won tick and the stage it writes are the organisation\'s own won stage, never the literal', async () => {
    const s = await openConvert({ pipeline: { won: 'Deal Won', lost: 'Deal Lost' } })
    assert.ok(s.tick('won')!.textContent!.includes('Mark opportunity Deal Won'), s.tick('won')!.textContent!)
    await create(s)
    await until(s, () => s.router.written.length > 0, 'the order to be opened')
    assert.equal((s.writes().find((c) => path(c).endsWith('/stage'))!.body as { salesStage: string }).salesStage, 'Deal Won')
    s.restore()
  })

  it('a deal with no organization, a deal already closed and a deal that cannot be read each leave the won tick off, with the reason, and write nothing to the opportunity', async () => {
    const cases: Array<[World, RegExp]> = [
      [{ deal: { organizationId: null, salesStage: 'Proposal/Quotation' } }, /no organization yet/],
      [{ deal: { organizationId: '58', salesStage: 'Closed Won' } }, /already Closed Won/],
      [{ deal: { organizationId: '58', salesStage: 'Closed Lost' } }, /already Closed Lost/],
      [{ deal: null }, /could not be read/],
    ]
    for (const [over, reason] of cases) {
      const s = await openConvert(over)
      const box = s.tickBox('won')
      assert.ok(box, 'the tick is drawn, so the reason can be read')
      assert.equal(box.disabled, true)
      assert.equal(box.checked, false)
      assert.match(s.tick('won')!.textContent!, reason)
      await create(s)
      await until(s, () => s.router.written.length > 0, 'the order to be opened')
      assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7', 'PUT /crm/quotes/7'], 'the order and the quote only')
      s.restore()
      await disposeAll()
    }
  })

  it('a quote with no opportunity has no won tick; a quote that is already Accepted has its accept tick off and is not written again', async () => {
    const bare = await openConvert({ quote: { opportunityId: null, opportunityName: null } })
    absent(bare.tick('won'), 'no opportunity, no tick')
    assert.ok(bare.tick('accept'))
    bare.restore()
    await disposeAll()

    const accepted = await openConvert({ quote: { quoteStage: 'Accepted' } })
    assert.equal(accepted.tickBox('accept')?.disabled, true)
    assert.match(accepted.tick('accept')!.textContent!, /already Accepted/)
    await create(accepted)
    await until(accepted, () => accepted.router.written.length > 0, 'the order to be opened')
    assert.deepEqual(writes(accepted), ['POST /crm/sales-orders/from-quote/7', 'PUT /crm/opportunities/31/stage'], 'the quote is not touched')
    accepted.restore()
  })

  it('a person who may not edit quotes or opportunities has those ticks off with the reason, and only the order is made', async () => {
    const s = await openConvert({ grants: { ...EVERYTHING, quotes: ['view'], opportunities: ['view'] } })
    assert.equal(s.tickBox('accept')?.disabled, true)
    assert.match(s.tick('accept')!.textContent!, /right to edit quotes/)
    assert.equal(s.tickBox('won')?.disabled, true)
    assert.match(s.tick('won')!.textContent!, /right to edit opportunities/)
    assert.equal(s.calls.some((c) => c.path.includes('/crm/opportunities/31') || c.path.endsWith('/crm/opportunities/pipeline')), false, 'the deal is not even read without the right to change it')
    await create(s)
    await until(s, () => s.router.written.length > 0, 'the order to be opened')
    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7'])
    s.restore()
  })

  it('when a follow-up is refused the order stands, the person stays on the quote, the refusal is said in words and the other follow-up still ran', async () => {
    const s = await openConvert({
      respond: (call) => {
        if (call.method === 'POST' && call.path.endsWith('/crm/sales-orders/from-quote/7')) return ORDER_ANSWER
        if (call.method === 'PUT' && call.path.endsWith('/crm/quotes/7')) return { status: 0, message: 'You do not have the right to edit quotes.', __status: 403 }
        if (call.method === 'PUT' && call.path.endsWith('/crm/opportunities/31/stage')) return { status: 1, message: 'Stage changed.', data: { id: '31', salesStage: 'Closed Won' } }
        return undefined
      },
    })
    await create(s)
    await until(s, () => s.writes().length >= 3, 'all three writes')
    await s.k.tick(60)

    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7', 'PUT /crm/quotes/7', 'PUT /crm/opportunities/31/stage'])
    assert.equal(s.router.written.length, 0, 'the person is not sent away from the words')
    const text = s.k.bodyText()
    assert.ok(text.includes('Sales order created from quote.'), 'the order was made, and the page says so')
    assert.ok(text.includes('The quote could not be marked Accepted: You do not have the right to edit quotes.'), 'the refusal is in words')
    assert.ok(text.includes('The opportunity is now Closed Won.'), 'the other follow-up is reported')
    assert.equal(s.header('button[data-open-order]')?.textContent?.trim(), 'Open order', 'the header now offers the order that exists')
    absent(s.header('button[data-convert-order]'), 'and no second conversion')
    s.restore()
  })

  it('when the server says the quote already has its order (422) the dialog closes, the quote is read again for its order and the header offers Open order', async () => {
    const s = await openConvert({
      respond: (call) => {
        if (call.method === 'POST' && call.path.endsWith('/crm/sales-orders/from-quote/7')) return { status: 0, message: 'This Quote already has Sales Order SO-0041. Cancel or delete it to make a new one.', __status: 422 }
        if (call.method === 'GET' && call.path.endsWith('/crm/quotes/7')) return { status: 1, message: '', data: quote({ salesOrderId: '41' }) }
        return undefined
      },
    })
    await create(s)
    await until(s, () => s.calls.some((c) => c.method === 'GET' && c.path.endsWith('/crm/quotes/7')), 'the quote to be read again for its order')
    await s.k.tick(80)

    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7'], 'nothing else was written')
    absent(s.k.one('[role="dialog"]'), 'the dialog is closed')
    assert.ok(s.k.bodyText().includes('This quote already has a sales order.'))
    assert.equal(s.header('button[data-open-order]')?.textContent?.trim(), 'Open order')
    await s.k.click(s.header('button[data-open-order]')!)
    assert.equal(s.router.written.at(-1), '/module/crm/sales/sales-orders/41')
    s.restore()
  })

  it('a 422 that is another rule (no order exists) keeps the dialog open with the words of the server and claims no order', async () => {
    const s = await openConvert({
      respond: (call) => {
        if (call.method === 'POST' && call.path.endsWith('/crm/sales-orders/from-quote/7')) return { status: 0, message: 'This quote has no line items, so there is nothing to order. Add the products first.', __status: 422 }
        if (call.method === 'GET' && call.path.endsWith('/crm/quotes/7')) return { status: 1, message: '', data: quote({ salesOrderId: null }) }
        return undefined
      },
    })
    await create(s)
    await s.k.tick(120)
    assert.ok(s.k.bodyText().includes('This quote has no line items, so there is nothing to order.'))
    assert.ok(s.k.one('[role="dialog"]'), 'the dialog is still open')
    assert.ok(!s.k.bodyText().includes('already has a sales order'), 'no order is claimed')
    absent(s.header('button[data-open-order]'), 'and no Open order button appears')
    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7'])
    s.restore()
  })

  it('any other refusal keeps the dialog open with the server\'s words and writes nothing more', async () => {
    const s = await openConvert({
      respond: (call) => (call.method === 'POST' && call.path.endsWith('/crm/sales-orders/from-quote/7') ? { status: 0, message: 'You do not have the right to add sales orders.', __status: 403 } : undefined),
    })
    await create(s)
    await s.k.tick(80)
    assert.ok(s.k.bodyText().includes('You do not have the right to add sales orders.'))
    assert.ok(s.k.one('[role="dialog"]'), 'the dialog is still open')
    assert.deepEqual(writes(s), ['POST /crm/sales-orders/from-quote/7'])
    assert.equal(s.router.written.length, 0)
    s.restore()
  })

  it('switches the button off, and says why, for a Rejected quote, an Expired quote and a quote with no line items', async () => {
    for (const [over, words] of [
      [{ quote: { quoteStage: 'Rejected' } }, 'A rejected quote cannot be turned into an order.'],
      [{ quote: { quoteStage: 'Expired' } }, 'An expired quote cannot be turned into an order. Change its stage first.'],
      [{ lines: [] }, 'This quote has no line items, so there is nothing to order. Add the products first.'],
    ] as Array<[World, string]>) {
      const s = await openQuote(world(over))
      const button = s.header('button[data-convert-order]') as HTMLButtonElement | null
      assert.ok(button)
      assert.equal(button.disabled, true)
      assert.equal(button.getAttribute('title'), words)
      s.restore()
      await disposeAll()
    }
  })

  it('does not ask the server for anything more when it opens, and nothing at all about the deal until the button is pressed', async () => {
    const s = await openQuote(world())
    assert.equal(s.calls.some((c) => c.path.includes('/crm/opportunities') || c.path.includes('/crm/sales-orders') || c.path.includes('/crm/contacts/')), false)
    s.restore()
  })
})

describe('the Sales Orders list: Create from Quote', () => {
  afterEach(async () => { await disposeAll() })

  it('asks only for the quotes that have no order yet', async () => {
    const screen = await screenKit({
      pathname: '/module/crm/sales/sales-orders',
      respond: (call: Call) => {
        if (call.method === 'GET' && call.path.endsWith('/crm/quotes')) return { status: 1, message: '', data: { items: [{ id: '7', subject: 'Hillcrest ERP rollout', quoteNo: 'Q-0007' }], pagination: { current_page: 1, last_page: 1, per_page: 100, total: 1 } } }
        if (call.method === 'GET' && call.path.endsWith('/crm/sales-orders')) return { status: 1, message: '', data: { items: [], pagination: { current_page: 1, last_page: 1, per_page: 20, total: 0 } } }
        return undefined
      },
    })
    screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuFor(EVERYTHING) }))
    const { SalesOrderListView } = await import('../../components/domain/crm/sales-order-list-view')
    await screen.mount(screen.k.h(SalesOrderListView, {}), 60)
    assert.equal(screen.calls.some((c) => c.path.endsWith('/crm/quotes')), false, 'no quote list is read until the picker opens')

    await screen.k.click(screen.k.withText('Create from Quote')!)
    await screen.k.tick(80)

    const asked = screen.calls.filter((c) => c.method === 'GET' && c.path.endsWith('/crm/quotes'))
    assert.equal(asked.length, 1)
    assert.equal(asked[0].query.get('without_order'), '1', 'quotes that already have an order are not offered')
    assert.ok(screen.k.bodyText().includes('A quote that already has its order is not listed.'))
    screen.restore()
  })
})
