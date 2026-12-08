import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  claimFailure,
  claimedMessage,
  pageAfterRefresh,
  shouldShowSupportQueue,
  ticketAge,
  ticketNumber,
  type SupportQueue,
  type SupportTicket,
} from './support-queue'

/**
 * The "Support tickets waiting for someone" panel inside My Tasks (Track F, 8 Dec 2026).
 *
 * The panel is a secondary strip on a screen people open all day, so the rules here keep it quiet (nothing when the switch is off or the queue is empty), honest (a ticket someone else
 * took says so, in a sentence, and the list is refreshed) and readable ("2 h ago" in the zone the viewer is in, not five hours off).
 */

const ticket = (overrides: Partial<SupportTicket> = {}): SupportTicket => ({
  id: 12,
  ticket_no: 'TT-12',
  title: 'Printer on floor 2 is jammed',
  priority: 'High',
  status: 'Open',
  organization: 'Greenfield School',
  created_at: '2026-12-08T07:54:49+00:00',
  ...overrides,
})

const queue = (overrides: Partial<SupportQueue> = {}): SupportQueue => ({
  enabled: true,
  tickets: [ticket()],
  meta: { total: 1, page: 1, per_page: 5 },
  ...overrides,
})

/** An ApiError, as far as these helpers read one. */
function apiError(message: string, status: number): Error & { status: number } {
  return Object.assign(new Error(message), { status })
}

describe('shouldShowSupportQueue', () => {
  it('shows the panel when the switch is on and at least one ticket waits', () => {
    assert.equal(shouldShowSupportQueue(queue()), true)
  })

  it('shows nothing when the switch is off, even with tickets in the answer', () => {
    assert.equal(shouldShowSupportQueue(queue({ enabled: false })), false)
  })

  it('shows nothing for an empty queue', () => {
    assert.equal(shouldShowSupportQueue(queue({ tickets: [] })), false)
  })

  it('shows nothing before the first answer, and for an answer of the wrong shape', () => {
    assert.equal(shouldShowSupportQueue(null), false)
    assert.equal(shouldShowSupportQueue(undefined), false)
    assert.equal(shouldShowSupportQueue({ enabled: 'yes', tickets: [ticket()] } as unknown as SupportQueue), false)
    assert.equal(shouldShowSupportQueue({ enabled: true, tickets: null } as unknown as SupportQueue), false)
  })
})

describe('ticketAge', () => {
  const now = new Date('2026-12-08T07:59:49.000Z')

  it('reads the offset the server sends, so five minutes ago is five minutes ago in every zone', () => {
    assert.equal(ticketAge('2026-12-08T07:54:49+00:00', now), '5 min ago')
    assert.equal(ticketAge('2026-12-08T13:24:49+05:30', now), '5 min ago')
  })

  it('reads an old zone-less time as UTC', () => {
    assert.equal(ticketAge('2026-12-08 07:54:49', now), '5 min ago')
  })

  it('says "just now" within a minute', () => {
    assert.equal(ticketAge('2026-12-08T07:59:30+00:00', now), 'just now')
  })

  it('says nothing for no time and for text that is not a time, instead of printing the text', () => {
    assert.equal(ticketAge(null, now), '')
    assert.equal(ticketAge(undefined, now), '')
    assert.equal(ticketAge('', now), '')
    assert.equal(ticketAge('last Tuesday', now), '')
  })
})

describe('ticketNumber', () => {
  it('uses the ticket number the person knows it by', () => {
    assert.equal(ticketNumber(ticket({ ticket_no: 'TT-12' })), 'TT-12')
  })

  it('falls back to the id when a ticket has no number', () => {
    assert.equal(ticketNumber(ticket({ ticket_no: '', id: 41 })), 'Ticket 41')
    assert.equal(ticketNumber(ticket({ ticket_no: null as unknown as string, id: 41 })), 'Ticket 41')
  })
})

describe('claimedMessage', () => {
  it('says which ticket and where it is now', () => {
    assert.equal(claimedMessage(ticket()), 'Picked up TT-12. It is now in your tasks.')
  })
})

describe('claimFailure: what a refused pick-up says, and whether the list must be refreshed', () => {
  it('409: someone else got it first, or it is closed. Say so and refresh', () => {
    const failure = claimFailure(apiError('Already taken.', 409))
    assert.match(failure.message, /taken by someone else|already closed/i)
    assert.equal(failure.refreshQueue, true)
  })

  it('404: it is gone. Say so and refresh', () => {
    const failure = claimFailure(apiError('Not found.', 404))
    assert.match(failure.message, /no longer available/i)
    assert.equal(failure.refreshQueue, true)
  })

  it('503: picking up is not switched on. A plain sentence; the list stays', () => {
    const failure = claimFailure(apiError('Linked tasks are switched off.', 503))
    assert.match(failure.message, /not switched on/i)
    assert.equal(failure.refreshQueue, false)
  })

  it('403 and 401: not allowed, not a stranger\'s ticket', () => {
    assert.match(claimFailure(apiError('x', 403)).message, /not allowed|do not have/i)
    assert.match(claimFailure(apiError('x', 401)).message, /sign in/i)
  })

  it('anything else carries the server sentence, or says it could not be done when there is none', () => {
    assert.equal(claimFailure(apiError('The database is busy.', 500)).message, 'The ticket could not be picked up: The database is busy.')
    assert.match(claimFailure(new TypeError('Failed to fetch')).message, /could not be picked up/)
    assert.match(claimFailure(undefined).message, /could not be picked up/)
    assert.equal(claimFailure(apiError('x', 500)).refreshQueue, false)
  })

  it('never shows a bare "API Error: 500" as if it were advice', () => {
    const message = claimFailure(apiError('API Error: 500 Internal Server Error', 500)).message
    assert.ok(!message.includes('API Error'), message)
  })
})

describe('pageAfterRefresh: the page to show after the last ticket on a page was picked up', () => {
  it('stays when the page still has tickets', () => {
    assert.equal(pageAfterRefresh(2, 5, 8), 2)
  })

  it('steps back to the last page that exists', () => {
    assert.equal(pageAfterRefresh(3, 5, 10), 2)
    assert.equal(pageAfterRefresh(4, 5, 1), 1)
  })

  it('is page 1 for an empty queue and for nonsense', () => {
    assert.equal(pageAfterRefresh(1, 5, 0), 1)
    assert.equal(pageAfterRefresh(2, 5, 0), 1)
    assert.equal(pageAfterRefresh(0, 5, 3), 1)
    assert.equal(pageAfterRefresh(2, 0, 3), 1)
  })
})
