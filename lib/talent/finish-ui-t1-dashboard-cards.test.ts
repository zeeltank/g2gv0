import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ACTION_TOP,
  QUICK_LINKS,
  actionQuery,
  actionRow,
  activityLine2,
  buildActionList,
  buildActivityRows,
  centerNote,
  fullDateTime,
  isHiringActivity,
  relativeTime,
  visibleQuickLinks,
  type DashboardTarget,
} from './dashboard-cards'
import type { TalentActionItem, TalentActivityEntry } from '../../types/talent-dashboard'

/**
 * The three cards at the foot of the Talent dashboard, as pure functions (UI rework of 25 Dec 2026, track T1): the sentences with their counts, the order, the grouping of the quick links, the rule
 * that decides who sees which link, and the line that says what the Center filter does not narrow.
 */

const row = (key: string, count: number, tone: TalentActionItem['tone'], menu: TalentActionItem['menu'], label = key): TalentActionItem => ({ key, label, count, tone, menu })

/** The six rows the server sends. */
const SERVER_ROWS: TalentActionItem[] = [
  row('requisitions', 3, 'danger', 'recruitment', 'Job Openings Closing This Week'),
  row('interviews', 1, 'warning', 'recruitment', 'Interview Feedback Pending'),
  row('offers', 2, 'danger', 'recruitment', 'Offer Approvals'),
  row('reviews', 5, 'warning', 'performance', 'Performance Reviews Pending'),
  row('onboarding', 7, 'primary', 'onboarding', 'Onboarding Tasks Pending'),
  row('clearances', 8, 'danger', 'offboarding', 'Clearances Pending'),
]

describe('My action items: one sentence per row, with the count agreeing', () => {
  it('says "1 job opening closes" and "3 job openings close", and the same for every other row', () => {
    const words = (key: string, count: number) => actionRow(row(key, count, 'neutral', 'recruitment')).title

    assert.equal(words('requisitions', 1), '1 job opening closes this week')
    assert.equal(words('requisitions', 3), '3 job openings close this week')
    assert.equal(words('interviews', 1), '1 interview is waiting for feedback')
    assert.equal(words('interviews', 4), '4 interviews are waiting for feedback')
    assert.equal(words('offers', 1), '1 offer is waiting for an answer')
    assert.equal(words('offers', 2), '2 offers are waiting for an answer')
    assert.equal(words('reviews', 1), '1 performance review has not been started')
    assert.equal(words('reviews', 5), '5 performance reviews have not been started')
    assert.equal(words('onboarding', 1), '1 onboarding task is still open')
    assert.equal(words('onboarding', 7), '7 onboarding tasks are still open')
    assert.equal(words('clearances', 1), '1 exit clearance is pending')
    assert.equal(words('clearances', 8), '8 exit clearances are pending')
  })

  it('writes a big count the way the rest of the page does', () => {
    assert.equal(actionRow(row('onboarding', 12345, 'primary', 'onboarding')).title, '12,345 onboarding tasks are still open')
  })

  it('gives every row a next step in a second line', () => {
    assert.equal(actionRow(SERVER_ROWS[0]).detail, 'Check the deadline, then extend or close')
    for (const item of SERVER_ROWS) assert.notEqual(actionRow(item).detail, '', item.key)
  })

  it('keeps the server\'s own words for a row it has no sentence for (a newer server)', () => {
    const unknown = actionRow(row('something-new', 4, 'warning', 'performance', 'Something New Pending'))

    assert.equal(unknown.title, 'Something New Pending: 4')
    assert.equal(unknown.detail, '')
  })

  it('opens the tab of the row, and nothing for a screen with one list', () => {
    assert.equal(actionQuery(row('requisitions', 1, 'danger', 'recruitment')), 'tab=job-openings')
    assert.equal(actionQuery(row('interviews', 1, 'danger', 'recruitment')), 'tab=interviews')
    assert.equal(actionQuery(row('offers', 1, 'danger', 'recruitment')), 'tab=offers')
    assert.equal(actionQuery(row('reviews', 1, 'danger', 'performance')), 'tab=reviews')
    assert.equal(actionQuery(row('onboarding', 1, 'danger', 'onboarding')), undefined)
    assert.equal(actionQuery(row('clearances', 1, 'danger', 'offboarding')), undefined)
    assert.equal(actionQuery(row('offers', 1, 'danger', 'performance')), undefined, 'a tab belongs to its own screen only')
  })
})

describe('My action items: which rows, in which order', () => {
  it('leaves a row with nothing to do out, and says nothing needs attention when none is left', () => {
    const none = buildActionList(SERVER_ROWS.map((item) => ({ ...item, count: 0 })))

    assert.deepEqual(none, { top: [], more: [] })
    assert.deepEqual(buildActionList([]), { top: [], more: [] })
    assert.deepEqual(buildActionList([row('offers', 0, 'danger', 'recruitment'), row('reviews', 2, 'warning', 'performance')]).top.map((entry) => entry.key), ['reviews'])
  })

  it('sorts by how worrying the tone is, then by the count, the biggest first', () => {
    const list = buildActionList(SERVER_ROWS)

    // danger: clearances 8, requisitions 3, offers 2; then warning: reviews 5, interviews 1; then primary: onboarding 7
    assert.deepEqual([...list.top, ...list.more].map((entry) => entry.key), ['clearances', 'requisitions', 'offers', 'reviews', 'interviews', 'onboarding'])
  })

  it('numbers the first three and puts the rest under "Also open"', () => {
    const list = buildActionList(SERVER_ROWS)

    assert.equal(ACTION_TOP, 3)
    assert.deepEqual(list.top.map((entry) => entry.key), ['clearances', 'requisitions', 'offers'])
    assert.deepEqual(list.more.map((entry) => entry.key), ['reviews', 'interviews', 'onboarding'])
  })

  it('breaks a tie of tone and count by the server\'s order, so the list never reshuffles', () => {
    const list = buildActionList([row('offers', 2, 'danger', 'recruitment'), row('requisitions', 2, 'danger', 'recruitment')])

    assert.deepEqual(list.top.map((entry) => entry.key), ['offers', 'requisitions'])
  })

  it('does not change the rows it was given', () => {
    const before = JSON.stringify(SERVER_ROWS)
    buildActionList(SERVER_ROWS)

    assert.equal(JSON.stringify(SERVER_ROWS), before)
  })

  it('sends each row to its own screen, with its tab', () => {
    const list = buildActionList(SERVER_ROWS)
    const by = Object.fromEntries([...list.top, ...list.more].map((entry) => [entry.key, `${entry.menu}${entry.query ? `?${entry.query}` : ''}`]))

    assert.deepEqual(by, {
      clearances: 'offboarding',
      requisitions: 'recruitment?tab=job-openings',
      offers: 'recruitment?tab=offers',
      reviews: 'performance?tab=reviews',
      interviews: 'recruitment?tab=interviews',
      onboarding: 'onboarding',
    })
  })
})

describe('My action items: what a chosen Center changes', () => {
  it('says "All centers" on the rows about hiring (a posting has no center) and "At <center>" on the rows about people', () => {
    const list = buildActionList(SERVER_ROWS, 'Adajan')
    const detail = Object.fromEntries([...list.top, ...list.more].map((entry) => [entry.key, entry.detail]))

    assert.equal(detail.requisitions, 'All centers. Check the deadline, then extend or close')
    assert.match(detail.interviews, /^All centers\. /)
    assert.match(detail.offers, /^All centers\. /)
    assert.equal(detail.reviews, 'At Adajan. Remind the reviewers, or reassign the review')
    assert.match(detail.onboarding, /^At Adajan\. /)
    assert.match(detail.clearances, /^At Adajan\. /)
  })

  it('says neither while no center is chosen', () => {
    const list = buildActionList(SERVER_ROWS, null)

    for (const entry of [...list.top, ...list.more]) assert.doesNotMatch(entry.detail, /All centers|At /, entry.key)
  })
})

describe('Recent activity: the rows', () => {
  const NOW = new Date('2026-12-21T12:00:00').getTime()
  const entry = (id: string, type: TalentActivityEntry['type'], over: Partial<TalentActivityEntry> = {}): TalentActivityEntry => ({
    id, type, text: `text of ${id}`, context: null, tone: 'neutral', at: '2026-12-21 10:00:00', ...over,
  })

  it('words the time as it always has: just now, minutes, hours, days, then the day', () => {
    assert.equal(relativeTime('2026-12-21 11:59:40', NOW), 'just now')
    assert.equal(relativeTime('2026-12-21 11:30:00', NOW), '30m ago')
    assert.equal(relativeTime('2026-12-21 10:00:00', NOW), '2h ago')
    assert.equal(relativeTime('2026-12-16 12:00:00', NOW), '5d ago')
    assert.match(relativeTime('2026-08-01 12:00:00', NOW), /^01 Aug$/)
    assert.equal(relativeTime(null, NOW), '')
    assert.equal(relativeTime('not a date', NOW), '')
  })

  it('has the whole date and time for the hover text, and nothing for a row with no time', () => {
    assert.match(fullDateTime('2026-12-21 10:30:00'), /21 Dec 2026/)
    assert.match(fullDateTime('2026-12-21 10:30:00'), /10:30/)
    assert.equal(fullDateTime(null), '')
    assert.equal(fullDateTime('nonsense'), '')
  })

  it('writes line 2 as "Module - context", and the module alone when the context only repeats it', () => {
    assert.equal(activityLine2({ type: 'application', context: 'Mathematics Teacher' }), 'Recruitment - Mathematics Teacher')
    assert.equal(activityLine2({ type: 'offer', context: 'Accountant' }), 'Recruitment - Accountant')
    assert.equal(activityLine2({ type: 'performance', context: 'Performance' }), 'Performance', 'not "Performance - Performance"')
    assert.equal(activityLine2({ type: 'mobility', context: 'Mobility' }), 'Mobility')
    assert.equal(activityLine2({ type: 'offboarding', context: 'Offboarding' }), 'Offboarding')
    assert.equal(activityLine2({ type: 'onboarding', context: 'Teacher' }), 'Onboarding - Teacher')
    assert.equal(activityLine2({ type: 'onboarding', context: null }), 'Onboarding')
    assert.equal(activityLine2({ type: 'onboarding', context: '   ' }), 'Onboarding')
  })

  it('shows the newest first, each row opening the screen of its module', () => {
    const rows = buildActivityRows([
      entry('old', 'offboarding', { at: '2026-12-01 09:00:00' }),
      entry('new', 'application', { at: '2026-12-21 11:00:00' }),
      entry('mid', 'mobility', { at: '2026-12-10 09:00:00' }),
    ], { now: NOW })

    assert.deepEqual(rows.map((r) => r.id), ['new', 'mid', 'old'])
    assert.deepEqual(rows.map((r) => r.target), ['recruitment', 'mobility-succession', 'offboarding'] satisfies DashboardTarget[])
    assert.equal(rows[0].time, '1h ago')
    assert.match(rows[0].timeTitle, /21 Dec 2026/)
  })

  it('keeps the order of the server for rows with the same time', () => {
    const rows = buildActivityRows([entry('a', 'application'), entry('b', 'offer'), entry('c', 'performance')], { now: NOW })

    assert.deepEqual(rows.map((r) => r.id), ['a', 'b', 'c'])
  })

  it('gives a done row and a worrying row a word for a screen reader, and an ordinary row none', () => {
    const rows = buildActivityRows([
      entry('done', 'application', { tone: 'success' }),
      entry('bad', 'offboarding', { tone: 'danger' }),
      entry('plain', 'onboarding', { tone: 'neutral' }),
      entry('info', 'offer', { tone: 'primary' }),
    ], { now: NOW })
    const word = Object.fromEntries(rows.map((r) => [r.id, r.srText]))

    assert.equal(word.done, 'Completed.')
    assert.equal(word.bad, 'Needs attention.')
    assert.equal(word.plain, '')
    assert.equal(word.info, '')
  })

  it('drops the two hiring sources while a center is chosen, and keeps them otherwise', () => {
    const all = [entry('app', 'application'), entry('offer', 'offer'), entry('perf', 'performance'), entry('onb', 'onboarding'), entry('mob', 'mobility'), entry('exit', 'offboarding')]

    assert.deepEqual(buildActivityRows(all, { centerChosen: true, now: NOW }).map((r) => r.id).sort(), ['exit', 'mob', 'onb', 'perf'])
    assert.equal(buildActivityRows(all, { centerChosen: false, now: NOW }).length, 6)
    assert.equal(buildActivityRows(all, { now: NOW }).length, 6)
    assert.equal(isHiringActivity({ type: 'application' }), true)
    assert.equal(isHiringActivity({ type: 'mobility' }), false)
  })

  it('is empty for no rows', () => {
    assert.deepEqual(buildActivityRows([]), [])
  })
})

describe('Quick links: seven shortcuts in three groups', () => {
  const everything = () => true

  it('has seven shortcuts, and "Post a job" is no longer a second way to open the requisition form', () => {
    assert.equal(QUICK_LINKS.length, 7)
    assert.equal(QUICK_LINKS.some((link) => /post a job/i.test(link.label)), false)
    assert.equal(QUICK_LINKS.filter((link) => /action=job/.test(link.query)).length, 1)
  })

  it('shows an HR administrator the create shortcuts, grouped Hiring, People, Performance', () => {
    const groups = visibleQuickLinks({ canOpen: everything, isHrAdmin: true })

    assert.deepEqual(groups.map((g) => g.group), ['Hiring', 'People', 'Performance'])
    assert.deepEqual(groups.map((g) => g.rows.map((r) => r.label)), [
      ['Create requisition', 'Add candidate', 'Schedule interview'],
      ['Start an onboarding journey', 'Post an internal job', 'Record an exit'],
      ['Launch a review cycle'],
    ])
  })

  it('uses the ?action= contract of the screens, and tab= where a screen has tabs', () => {
    const query = Object.fromEntries(visibleQuickLinks({ canOpen: everything, isHrAdmin: true }).flatMap((g) => g.rows).map((r) => [r.key, `${r.target}?${r.query}`]))

    assert.deepEqual(query, {
      requisition: 'recruitment?tab=requisitions&action=job',
      candidate: 'recruitment?tab=candidates&action=candidate',
      interview: 'recruitment?tab=interviews&action=interview',
      journey: 'onboarding?action=new-journey',
      'internal-job': 'mobility-succession?action=create-job',
      exit: 'offboarding?action=create-case',
      cycle: 'performance?action=create-cycle',
    })
  })

  it('shows anyone else "Open <screen>" instead, one row per screen and no action in the address', () => {
    const groups = visibleQuickLinks({ canOpen: everything, isHrAdmin: false })

    assert.deepEqual(groups.map((g) => g.rows.map((r) => r.label)), [
      ['Open Recruitment'],
      ['Open Onboarding', 'Open Mobility', 'Open Offboarding'],
      ['Open Performance'],
    ])
    for (const r of groups.flatMap((g) => g.rows)) assert.equal(r.query, undefined, r.label)
  })

  it('leaves out a shortcut to a screen the person\'s menu does not hold, and a group that is left with nothing', () => {
    const noRecruitment = visibleQuickLinks({ canOpen: (target) => target !== 'recruitment', isHrAdmin: true })

    assert.deepEqual(noRecruitment.map((g) => g.group), ['People', 'Performance'])

    const onlyPerformance = visibleQuickLinks({ canOpen: (target) => target === 'performance', isHrAdmin: false })
    assert.deepEqual(onlyPerformance.map((g) => g.rows.map((r) => r.label)), [['Open Performance']])
  })

  it('is empty when the person may open none of the screens', () => {
    assert.deepEqual(visibleQuickLinks({ canOpen: () => false, isHrAdmin: true }), [])
    assert.deepEqual(visibleQuickLinks({ canOpen: () => false, isHrAdmin: false }), [])
  })
})

describe('The Center filter\'s note', () => {
  it('says the hiring figures are for all centers and that people with no center are left out, naming the chosen center', () => {
    const note = centerNote({ id: 3, name: 'Adajan' })

    assert.match(note ?? '', /^The Center filter does not apply to hiring figures: /)
    assert.match(note ?? '', /open positions, candidates, the hiring pipeline, interviews and offers are for all centers/)
    assert.match(note ?? '', /the people at Adajan/)
    assert.match(note ?? '', /people with no center are left out/)
  })

  it('is no note at all while no center is chosen', () => {
    assert.equal(centerNote(null), null)
    assert.equal(centerNote(undefined), null)
  })
})
