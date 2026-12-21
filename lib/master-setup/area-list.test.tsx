import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { openList, textOf } from './kit'
import { areaFixture, areasFixture, refusal } from './fake-client'

/**
 * The central list in a fake browser with a fake server: one grouped list, a sentence row for each area with one status chip (a word, an icon and a border, never colour alone),
 * module chips only when there is something to narrow, and the screens that already do a job linked and never copied.
 */

const rowOf = (e: Awaited<ReturnType<typeof openList>>, key: string) => e.root().querySelector(`li[data-area="${key}"]`) as HTMLElement
const chipOf = (row: HTMLElement) => row.querySelector('[data-chip]') as HTMLElement

describe('the Master setup list: a row for each area', () => {
  afterEach(disposeAll)

  it('reads a row aloud as: the name, the status, the setting as the server’s sentence, "+N more", and the small facts', async () => {
    const e = await openList()
    const row = rowOf(e, 'leave.policy')
    assert.ok(row, 'a row for the area')
    assert.equal(textOf(row.querySelector('button')), 'Leave policy')
    assert.equal(textOf(chipOf(row)), 'On from 1 Apr 2027')
    assert.match(textOf(row), /Everyone gets 21 days on 1 April each year\. \+2 more/)
    assert.deepEqual(Array.from(row.querySelectorAll('ul li')).map(textOf), ['Changed by Anita on 12 Dec', '2 exceptions'])
  })

  it('says the status in a word, with an icon beside it, for every status an area can have', async () => {
    const areas = [
      areaFixture({ key: 'a.live', title: 'Alpha', status: 'customised', live: { live: true, from: '2027-04-01' } }),
      areaFixture({ key: 'a.notlive', title: 'Bravo', status: 'customised', live: { live: false, from: null } }),
      areaFixture({ key: 'a.notset', title: 'Charlie', status: 'not_set_up', live: { live: false, from: null }, headline: null, more: 0, changed: null, overrides: 0 }),
      areaFixture({ key: 'a.sched', title: 'Delta', status: 'scheduled', live: null, scheduled_from: '2027-06-01' }),
      areaFixture({ key: 'a.custom', title: 'Echo', status: 'customised', live: null }),
      areaFixture({ key: 'a.default', title: 'Foxtrot', status: 'not_set_up', live: null, headline: null, more: 0, changed: null, overrides: 0 }),
    ]
    const e = await openList({ getAreas: async () => areasFixture({ areas, hubs: [] }) })
    const words = areas.map((area) => textOf(chipOf(rowOf(e, area.key))))
    assert.deepEqual(words, ['On from 1 Apr 2027', 'Not turned on', 'Not set up', 'Scheduled from 1 Jun 2027', 'Customised', 'Not set up'])

    for (const area of areas) {
      const chip = chipOf(rowOf(e, area.key))
      assert.ok(chip.querySelector('svg[aria-hidden="true"]'), `${area.title}: an icon beside the word`)
      assert.ok(chip.className.includes('border'), `${area.title}: a border`)
      assert.ok(textOf(chip).length > 3, `${area.title}: the word is the meaning, not the colour`)
    }
  })

  it('says what an area is for until a rule is set, so a row never reads as an empty box', async () => {
    const e = await openList({ getAreas: async () => areasFixture({ areas: [areaFixture({ status: 'not_set_up', headline: null, more: 0, overrides: 0, changed: null, live: { live: false, from: null } })], hubs: [] }) })
    const row = rowOf(e, 'leave.policy')
    assert.match(textOf(row), /How many days of leave people get/)
    assert.ok(row.querySelector('ul') === null, 'no facts to list')
  })

  it('says a change that is coming for an area that is already live, and says when a person may only look', async () => {
    const e = await openList({
      getAreas: async () => areasFixture({ areas: [areaFixture({ status: 'scheduled', scheduled_from: '2027-06-01', overrides: 0, can_edit: false })], hubs: [] }),
    })
    assert.deepEqual(Array.from(rowOf(e, 'leave.policy').querySelectorAll('ul li')).map(textOf), ['Changed by Anita on 12 Dec', 'Next change on 1 Jun 2027', 'View only'])
  })

  it('opens the area when its row is pressed', async () => {
    const e = await openList()
    await e.k.click(rowOf(e, 'leave.policy').querySelector('button') as HTMLElement)
    assert.deepEqual(e.opened, ['leave.policy'])
  })

  it('draws a small year in the row only when the server sends one', async () => {
    const without = await openList()
    assert.ok(rowOf(without, 'leave.policy').querySelector('svg[role="img"]') === null)
    await disposeAll()

    const months = ['2026-04', '2026-05', '2026-06']
    const withStrip = await openList({ getAreas: async () => areasFixture({ areas: [areaFixture({ strip: months.map((month, index) => ({ month, balance: index * 2 })) })] }) })
    const strip = rowOf(withStrip, 'leave.policy').querySelector('svg[role="img"]')
    assert.ok(strip, 'the strip is there')
    assert.equal(strip?.getAttribute('aria-label'), 'Balance through the year for Leave policy')
  })
})

describe('the Master setup list: groups, chips and what is set up elsewhere', () => {
  afterEach(disposeAll)

  const two = () =>
    areasFixture({
      areas: [areaFixture(), areaFixture({ key: 'talent.probation', module: 'talent', title: 'Probation' })],
      hubs: [
        { key: 'hrms.leave-types', module: 'hrms', title: 'Leave types and holidays', purpose: 'The kinds of leave and the days off', href: '/module/hrit-solutions/leave-configuration' },
        { key: 'talent.workflows', module: 'talent', title: 'Approvals', purpose: 'Who approves what', href: '/platform-services/workflow' },
      ],
    })

  it('puts the areas under their module and draws module chips only when two modules have an area', async () => {
    const e = await openList({ getAreas: async () => two() })
    assert.deepEqual(Array.from(e.root().querySelectorAll('h2')).map(textOf), ['HRMS', 'Talent', 'Also set up elsewhere'])
    const chips = Array.from(e.root().querySelectorAll('[role="group"] button')) as HTMLElement[]
    assert.deepEqual(chips.map(textOf), ['All', 'HRMS', 'Talent'])
    assert.deepEqual(chips.map((chip) => chip.getAttribute('aria-pressed')), ['true', 'false', 'false'])
    assert.ok(chips[0].querySelector('svg'), 'the pressed chip has a tick as well as a border')

    await disposeAll()
    const one = await openList()
    assert.ok(one.root().querySelector('[role="group"]') === null, 'one module: nothing to narrow')
    assert.equal(Array.from(one.root().querySelectorAll('h2')).map(textOf).join('|'), 'Also set up elsewhere', 'and no module heading either')
  })

  it('narrows the list, and the links, to the module a chip names', async () => {
    const e = await openList({ getAreas: async () => two() })
    await e.press('Talent')
    assert.ok(rowOf(e, 'talent.probation'))
    assert.ok(rowOf(e, 'leave.policy') === null)
    assert.deepEqual(Array.from(e.root().querySelectorAll('a')).map(textOf), ['Approvals Who approves what'])
    const pressed = (Array.from(e.root().querySelectorAll('[role="group"] button')) as HTMLElement[]).filter((chip) => chip.getAttribute('aria-pressed') === 'true')
    assert.deepEqual(pressed.map(textOf), ['Talent'])
  })

  it('links the screens that already do the job, and never copies them', async () => {
    const e = await openList({ getAreas: async () => areasFixture() })
    const link = e.root().querySelector('a') as HTMLAnchorElement
    assert.equal(link.getAttribute('href'), '/module/hrit-solutions/leave-configuration')
    assert.match(textOf(link), /^Leave types and holidays The kinds of leave/)
    assert.equal(e.root().querySelectorAll('li[data-area]').length, 1, 'the hub is a link, not a row of an area')
  })

  it('pins a module’s own page to that module: it asks the server for it and draws no chips', async () => {
    const e = await openList({ getAreas: async (module) => (module === 'hrms' ? areasFixture() : areasFixture({ areas: [], hubs: [] })) }, { moduleKey: 'hrms' })
    assert.deepEqual(e.fake.callsTo('getAreas')[0].args, ['hrms'])
    assert.ok(rowOf(e, 'leave.policy'))
    assert.ok(e.root().querySelector('[role="group"]') === null)
  })
})

describe('the Master setup list: nothing, a failure, and no right', () => {
  afterEach(disposeAll)

  it('says one plain sentence and gives a way on when there is nothing for this person', async () => {
    const e = await openList({ getAreas: async () => areasFixture({ areas: [], hubs: [] }) })
    assert.match(e.text(), /Nothing to set up here yet/)
    assert.match(e.text(), /No settings are open to you on this page yet\./)
    assert.equal((e.root().querySelector('a') as HTMLAnchorElement).getAttribute('href'), '/platform-services')
  })

  it('still shows the screens set up elsewhere when no area is built for this person', async () => {
    const e = await openList({ getAreas: async () => areasFixture({ areas: [] }) })
    assert.match(e.text(), /Nothing here is ready to set up on this screen yet\./)
    assert.match(e.text(), /Leave types and holidays/)
  })

  it('says the plain sentence for a person who may not look, without a status code, and offers no retry', async () => {
    const e = await openList({ getAreas: async () => { throw refusal({}, 403) } })
    assert.match(e.text(), /You do not have access to this\. Ask your administrator\./)
    assert.ok(!/403|forbidden|refused/i.test(e.text()))
    assert.ok(e.named('Try again') === null)
  })

  it('says a failed read in words, and reads again when asked', async () => {
    let attempts = 0
    const e = await openList({
      getAreas: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('boom')
        return areasFixture()
      },
    })
    assert.match(e.text(), /That did not work\. Try again in a moment\./)
    await e.press('Try again')
    assert.ok(rowOf(e, 'leave.policy'))
    assert.equal(attempts, 2)
  })

  it('sends a signed-out person to sign in again', async () => {
    const e = await openList({ getAreas: async () => { throw refusal({}, 401) } })
    assert.match(e.text(), /Your session has ended\. Sign in again to continue\./)
    assert.equal((e.named('Sign in again') as HTMLAnchorElement).getAttribute('href'), '/login')
  })
})
