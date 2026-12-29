import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  EMPTY_FILTERS, calendarQuery, clearAll, clearScope, hasAnyFilter, hasScope, platformsInScope, postsQuery, pruneAccounts, queryKey,
  targetInScope, toggleAccount, togglePlatform, toggleStatus,
} from './workspace-filters'

describe('choosing what the workspace shows', () => {
  it('keeps one scope at a time: the last click wins', () => {
    const facebook = togglePlatform(EMPTY_FILTERS, 'facebook_page')
    assert.deepEqual(facebook.platforms, ['facebook_page'])
    const account = toggleAccount(facebook, 7)
    assert.deepEqual(account.connectorIds, [7])
    assert.deepEqual(account.platforms, [], 'choosing an account drops the network choice')
    const linkedin = togglePlatform(account, 'linkedin')
    assert.deepEqual(linkedin.platforms, ['linkedin'])
    assert.deepEqual(linkedin.connectorIds, [], 'choosing a network drops the account choice')
  })

  it('adds a second choice of the same kind and takes it off again', () => {
    const two = toggleAccount(toggleAccount(EMPTY_FILTERS, 1), 2)
    assert.deepEqual(two.connectorIds, [1, 2])
    assert.deepEqual(toggleAccount(two, 1).connectorIds, [2])
    const statuses = toggleStatus(toggleStatus(EMPTY_FILTERS, 'failed'), 'needs_check')
    assert.deepEqual(statuses.statuses, ['failed', 'needs_check'])
    assert.deepEqual(toggleStatus(statuses, 'failed').statuses, ['needs_check'])
  })

  it('clears the scope without touching the status filter or the search', () => {
    const state = { ...togglePlatform(EMPTY_FILTERS, 'linkedin'), statuses: ['failed' as const], q: 'open day', sort: 'schedule' as const }
    const cleared = clearScope(state)
    assert.deepEqual([cleared.platforms, cleared.connectorIds], [[], []])
    assert.deepEqual(cleared.statuses, ['failed'])
    assert.equal(cleared.q, 'open day')
    const all = clearAll(state)
    assert.deepEqual([all.platforms, all.statuses, all.q, all.tab], [[], [], '', ''])
    assert.equal(all.sort, 'schedule', 'the sort is a preference, not a filter')
  })

  it('knows what is narrowing each view', () => {
    assert.equal(hasAnyFilter(EMPTY_FILTERS, 'calendar'), false)
    assert.equal(hasAnyFilter({ ...EMPTY_FILTERS, statuses: ['failed'] }, 'calendar'), true)
    assert.equal(hasAnyFilter({ ...EMPTY_FILTERS, statuses: ['failed'] }, 'posts'), false, 'the status filter belongs to the calendar')
    assert.equal(hasAnyFilter({ ...EMPTY_FILTERS, tab: 'failed' }, 'posts'), true)
    assert.equal(hasAnyFilter({ ...EMPTY_FILTERS, tab: 'failed' }, 'calendar'), false, 'the status tab belongs to the posts view')
    assert.equal(hasAnyFilter({ ...EMPTY_FILTERS, q: '   ' }, 'posts'), false, 'blank search is no search')
    assert.equal(hasAnyFilter({ ...EMPTY_FILTERS, q: 'x' }, 'posts'), true)
    assert.equal(hasAnyFilter(toggleAccount(EMPTY_FILTERS, 3), 'posts'), true)
    assert.equal(hasScope(EMPTY_FILTERS), false)
  })

  it('drops an account that is no longer connected, and changes nothing when all are still there', () => {
    const state = toggleAccount(toggleAccount(EMPTY_FILTERS, 1), 2)
    assert.deepEqual(pruneAccounts(state, [2, 3]).connectorIds, [2])
    assert.ok(pruneAccounts(state, [1, 2]) === state, 'the same object, so nothing refetches')
  })
})

describe('which accounts of a post fall inside the scope', () => {
  const targets = [
    { platform: 'facebook_page' as const, connector_id: 1 },
    { platform: 'linkedin' as const, connector_id: 2 },
    { platform: 'linkedin' as const, connector_id: 3 },
  ]

  it('matches everything when nothing is chosen', () => {
    assert.deepEqual(platformsInScope(targets, EMPTY_FILTERS), ['facebook_page', 'linkedin'])
  })

  it('matches by network or by account, and lists a network once', () => {
    assert.deepEqual(platformsInScope(targets, { platforms: ['linkedin'], connectorIds: [] }), ['linkedin'])
    assert.deepEqual(platformsInScope(targets, { platforms: [], connectorIds: [1, 3] }), ['facebook_page', 'linkedin'])
    assert.deepEqual(platformsInScope(targets, { platforms: [], connectorIds: [3] }), ['linkedin'])
    assert.deepEqual(platformsInScope(targets, { platforms: ['instagram_business'], connectorIds: [] }), [])
    assert.equal(targetInScope(targets[0], { platforms: ['linkedin'], connectorIds: [] }), false)
  })
})

describe('the questions asked of the server', () => {
  it('sends the calendar range as instants and leaves out every empty filter', () => {
    const range = { from: new Date(Date.UTC(2026, 11, 27, 18, 30)), to: new Date(Date.UTC(2027, 1, 7, 18, 29)) }
    assert.deepEqual(calendarQuery(range, EMPTY_FILTERS), { from: '2026-12-27T18:30:00.000Z', to: '2027-02-07T18:29:00.000Z' })
    const filtered = calendarQuery(range, { ...toggleAccount(EMPTY_FILTERS, 4), statuses: ['failed', 'needs_check'] })
    assert.deepEqual(filtered.connectorIds, [4])
    assert.deepEqual(filtered.statuses, ['failed', 'needs_check'])
    assert.equal('platforms' in filtered, false)
  })

  it('asks for a page of posts with the tab, the search and the sort', () => {
    const query = postsQuery({ ...EMPTY_FILTERS, tab: 'scheduled', q: '  open day ', sort: 'schedule', platforms: ['linkedin'] }, 3)
    assert.deepEqual(query, { status: 'scheduled', platforms: ['linkedin'], q: 'open day', sort: 'schedule', page: 3, perPage: 20 })
  })

  it('gives two filter states that ask the same thing the same key, whatever order the choices were made in', () => {
    const a = postsQuery(toggleAccount(toggleAccount(EMPTY_FILTERS, 1), 2), 1)
    const b = postsQuery(toggleAccount(toggleAccount(EMPTY_FILTERS, 2), 1), 1)
    assert.equal(queryKey(a), queryKey(b))
    assert.notEqual(queryKey(a), queryKey(postsQuery(toggleAccount(EMPTY_FILTERS, 1), 1)))
    assert.notEqual(queryKey(a), queryKey(postsQuery(toggleAccount(toggleAccount(EMPTY_FILTERS, 1), 2), 2)), 'a different page is a different question')
  })
})
