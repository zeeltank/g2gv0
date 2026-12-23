import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { choose, openArea, openList, textOf, type Opened } from './kit'
import { areaFixture, areasFixture, detailFixture, levelFixture, refusal } from './fake-client'
import { bannedIn, readableParts } from './vocabulary'

/**
 * What the screens really draw, in every state a person can reach, holds none of the maker's vocabulary (engine, ledger, version, accrual, LOP, resolver, payload, effective-dated,
 * scope, tenant, id, null, JSON, API, endpoint, migration) and none of the database's: no field path, no snake_case name, no table, no number standing in for a person. The words
 * of copy.ts are checked on their own in components/domain/master-setup/copy.test.ts; this is the rest: the sentences of the server beside them, and the labels a screen reader reads.
 */

const DATABASE_WORDS = /leave_types|user_id|scope_id|scope_type|sub_institute|\btbl[a-z_]*|\b[a-z]+(?:_[a-z]+)+\b|\[object|undefined|NaN/

function check(e: Opened, where: string) {
  const parts = readableParts(e.doc().body)
  assert.ok(parts.join(' ').length > 40, `${where}: there is something to read`)

  for (const part of parts) {
    assert.deepEqual(bannedIn(part), [], `${where}: "${part.slice(0, 120)}"`)
    assert.doesNotMatch(part, DATABASE_WORDS, `${where}: "${part.slice(0, 120)}" has a database word`)
  }
}

describe('what Master setup draws holds none of the maker’s vocabulary', () => {
  afterEach(disposeAll)

  it('on the list, with every status, a hub and the module chips', async () => {
    const areas = [
      areaFixture({ key: 'a.live', title: 'Alpha' }),
      areaFixture({ key: 'a.notlive', title: 'Bravo', live: { live: false, from: null } }),
      areaFixture({ key: 'a.notset', title: 'Charlie', status: 'not_set_up', headline: null, live: { live: false, from: null }, can_edit: false }),
      areaFixture({ key: 'a.sched', title: 'Delta', status: 'scheduled', scheduled_from: '2027-06-01', live: null, module: 'talent' }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas }) })
    check(e, 'the list')
  })

  it('on the list when it fails, when it is empty, and when nobody may look', async () => {
    check(await openList({ getAreas: async () => areasFixture({ areas: [], hubs: [] }) }), 'empty')
    await disposeAll()
    check(await openList({ getAreas: async () => { throw refusal({}, 403) } }), 'no right')
    await disposeAll()
    check(await openList({ getAreas: async () => { throw new Error('boom') } }), 'failed')
  })

  it('on the area screen, for a rule in force and for one that is new', async () => {
    check(await openArea(), 'the area')
    await disposeAll()
    check(await openArea({ detail: detailFixture({ levels: [], has_organisation_policy: false }) }), 'a new rule')
  })

  it('on every leave type tab, and with every row open', async () => {
    const e = await openArea()
    await e.press('More rules none set')
    check(e, 'Casual leave with More rules open')
    await e.choosing('Keep adding')
    check(e, 'keep adding')
    await e.choosing('Allow below zero')
    check(e, 'allow below zero')
    await e.press('Sick leave · not set')
    check(e, 'a leave type with no rules')
    await e.choosing('Once a year')
    check(e, 'a leave type started from an example')
  })

  it('in the drawers: who it applies to, adding an exception, the history, turning on', async () => {
    const base = detailFixture()
    const e = await openArea({ detail: detailFixture({ levels: [...base.levels, levelFixture({ scope_type: 'department', scope_id: 5, applies_to: 'the Sales department' })] }) })

    await e.k.click(e.root().querySelector('[data-applies-chip]') as HTMLElement)
    await e.quiet()
    await e.press('Show who')
    check(e, 'who it applies to')
    await choose(e.k, e.labelled('Department'), '6')
    await e.quiet()
    check(e, 'adding an exception')

    await e.press('See history')
    check(e, 'the history')
    await e.press('See the year')
    check(e, 'the year before and after')
    await e.press('Close')

    await e.press('Turn on')
    check(e, 'turning on')
  })

  it('after a refused save, a failed save, and for a person who may only look', async () => {
    const refused = await openArea({ handlers: { saveChange: () => { throw refusal({ 'leave_types.12.amount': 'Enter days from 0 to 366.', 'leave_types.12.notice_days': 'Notice cannot be more than 365 days.' }) } } })
    await refused.typeDays('leave_types.12.amount', '24')
    await refused.quiet(100)
    await refused.press('Save')
    check(refused, 'a refused save')
    await disposeAll()

    const down = await openArea({ handlers: { saveChange: () => { throw refusal({}, 0) } } })
    await down.typeDays('leave_types.12.amount', '24')
    await down.quiet(100)
    await down.press('Save')
    check(down, 'a failed save')
    await disposeAll()

    check(await openArea({ detail: detailFixture({ can_edit: false }) }), 'only looking')
    await disposeAll()
    check(await openArea({ handlers: { getArea: () => { throw refusal({}, 403) } } }), 'no right')
  })

  it('on a phone', async () => {
    const e = await openArea({ phone: true })
    check(e, 'the phone screen')
    await e.press('Show what this does')
    check(e, 'the phone preview')
    await e.k.click(e.root().querySelector('[data-applies-chip-phone]') as HTMLElement)
    await e.quiet()
    check(e, 'the phone sheet')
    assert.match(textOf(e.k.one('[role="dialog"]')), /From when/)
  })

  it('can fail: a banned word in what is drawn is found', async () => {
    const e = await openArea({ detail: detailFixture({ title: 'Leave policy version' }) })
    assert.throws(() => check(e, 'a title with a banned word'), /version/)
  })
})
