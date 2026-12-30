import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { classifyIntelligenceError } from '../../services/intelligence/errors'
import type { Insight, InsightSeverity, InsightsData, InsightsMeta } from '../../services/intelligence/types'
import { ALL_ROLES } from '../../types/role'
import {
  attentionEmpty, attentionFailureSentence, attentionView, BUSY_SENTENCE, dayAfter, fingerprint, headlineSources, isCompleted, isLookupFingerprint, lastChecked, MANAGEMENT_AUDIENCES,
  pickAttention, showingLine, showsAttentionCard, taskDraft, TASK_SOURCE_LINE,
} from './attention'
import { insight, insightsData, META } from './fixtures'

/** One finding of one detector, keyed the way the server keys them (detector, subject, tenant, scope, bucket, day). */
function finding(detector: string, severity: InsightSeverity, subject = 'main', over: Partial<Insight> = {}): Insight {
  return insight({
    key: `${detector}:${subject}:t6:organization0::2026-12-30`,
    detector,
    severity,
    title: `${detector} ${subject}`,
    what_happened: `What happened for ${detector} ${subject}.`,
    audience: 'organization',
    ...over,
  })
}

const detectorsOf = (list: readonly Insight[]) => list.map((item) => item.detector)
const keysOf = (list: readonly Insight[]) => list.map((item) => item.key)

describe('showsAttentionCard: who is given the card on the dashboard', () => {
  it('is every role except the plain employee, whose scope is their own and who would only pay a call for a card that draws nothing', () => {
    for (const role of ALL_ROLES) assert.equal(showsAttentionCard(role), role !== 'employee', role)

    assert.equal(ALL_ROLES.length, 9, 'all nine roles are asked')
    assert.deepEqual(ALL_ROLES.filter((role) => !showsAttentionCard(role)), ['employee'], 'the employee is the only one left out')
  })

  it('gives no card to nobody, to an empty word, and to a word that is not one of the nine roles (it is treated as the plain employee)', () => {
    for (const role of [null, undefined, '', 'superuser', 'admin', 'Administrator', ' hr_manager']) assert.equal(showsAttentionCard(role), false, String(role))
  })
})

describe('pickAttention', () => {
  it('shows nothing for an empty answer, and for a limit of nothing', () => {
    assert.deepEqual(pickAttention([]), [])
    assert.deepEqual(pickAttention([finding('a', 'high')], 0), [])
    assert.deepEqual(pickAttention([finding('a', 'high')], -3), [])
  })

  it('keeps management findings only: what is about the person is for their own widget', () => {
    const list = [finding('a', 'high', 'main', { audience: 'self' }), finding('b', 'high', 'main', { audience: 'team' }), finding('c', 'attention', 'main', { audience: 'department' }), finding('d', 'attention')]

    assert.deepEqual(detectorsOf(pickAttention(list)), ['b', 'c', 'd'])
    assert.deepEqual(MANAGEMENT_AUDIENCES, ['team', 'department', 'organization'])
    assert.deepEqual(pickAttention([finding('a', 'critical', 'main', { audience: 'self' })]), [], 'a person with only findings about themselves has nothing for this card')
  })

  it('takes the best finding of each detector first: five copies of one detector become five different detectors when others exist', () => {
    const list = [
      finding('tasks', 'high', 'overdue'), finding('tasks', 'high', 'blocked'), finding('tasks', 'attention', 'reopened'), finding('tasks', 'attention', 'stale'), finding('tasks', 'attention', 'idle'),
      finding('deals', 'attention'), finding('scheduler', 'attention'), finding('ai', 'attention'), finding('signals', 'attention'),
    ]

    const picked = pickAttention(list)

    assert.deepEqual(detectorsOf(picked), ['tasks', 'deals', 'scheduler', 'ai', 'signals'], 'one of each, not five of the first')
    assert.equal(picked[0].key, list[0].key, 'the best of the tasks is the first the service listed')
    assert.equal(picked.filter((item) => item.detector === 'tasks').length, 1)
  })

  it('cuts at the limit: with more detectors than places, the first detectors in the given order win', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((detector) => finding(detector, 'attention'))

    assert.deepEqual(detectorsOf(pickAttention(list)), ['a', 'b', 'c', 'd', 'e'])
    assert.deepEqual(detectorsOf(pickAttention(list, 3)), ['a', 'b', 'c'])
  })

  it('fills the free places with the remaining findings, in the order the service gave them', () => {
    const list = [finding('tasks', 'high', 'overdue'), finding('tasks', 'high', 'blocked'), finding('deals', 'attention', 'quiet'), finding('deals', 'attention', 'stale'), finding('tasks', 'attention', 'idle'), finding('tasks', 'attention', 'late')]

    const picked = pickAttention(list)

    // first pass: tasks/overdue and deals/quiet; fill: the next three that are left, in order (tasks/blocked, deals/stale, tasks/idle)
    assert.deepEqual(keysOf(picked), [list[0].key, list[1].key, list[2].key, list[3].key, list[4].key])
    assert.equal(picked.length, 5)
    assert.ok(!keysOf(picked).includes(list[5].key), 'the sixth is cut')
  })

  it('lists what it picked in the order the service gave, so a milder finding is never above a more urgent one', () => {
    const list = [finding('a', 'high', 'one'), finding('a', 'high', 'two'), finding('b', 'attention', 'one')]

    assert.deepEqual(keysOf(pickAttention(list)), keysOf(list), 'a/one, a/two (a fill), b/one: still the service order, not first-pass-then-fill')
  })

  it('never sorts by anything but the given order, and never changes a finding or its numbers', () => {
    // Given in "wrong" order on purpose: the service's order is the only order there is.
    const list = [finding('x', 'info', 'one', { what_happened: '3 of 4 tasks.' }), finding('y', 'critical', 'one', { what_happened: '12 deals.' })]

    const picked = pickAttention(list)

    assert.deepEqual(detectorsOf(picked), ['x', 'y'])
    assert.equal(picked[0], list[0], 'the same finding, not a copy')
    assert.equal(picked[1].what_happened, '12 deals.')
  })

  it('does not change the list it was given', () => {
    const list = [finding('a', 'high'), finding('b', 'attention')]
    const before = keysOf(list)

    pickAttention(list)

    assert.deepEqual(keysOf(list), before)
  })
})

describe('fingerprint', () => {
  it('strips the day a key ends with and keeps the rest', () => {
    assert.equal(fingerprint('hr.task_workflow:overdue:t6:organization0::2026-12-30'), 'hr.task_workflow:overdue:t6:organization0:')
    assert.equal(fingerprint('platform.ai_usage:refused:t6:2026-12-30'), 'platform.ai_usage:refused:t6')
    assert.equal(fingerprint('commercial.deal_health:gtm:t6:2027-01-02'), 'commercial.deal_health:gtm:t6')
  })

  it('is the same on two days, and different for two findings', () => {
    assert.equal(fingerprint('hr.task_workflow:overdue:t6:organization0::2026-12-30'), fingerprint('hr.task_workflow:overdue:t6:organization0::2026-12-31'))
    assert.notEqual(fingerprint('hr.task_workflow:overdue:t6:organization0::2026-12-30'), fingerprint('hr.task_workflow:blocked:t6:organization0::2026-12-30'))
  })

  it('leaves a key with no day at the end exactly as it is', () => {
    assert.equal(fingerprint('hr.certification_expiry:org'), 'hr.certification_expiry:org')
    assert.equal(fingerprint('hr.certification_expiry:org:2026-11'), 'hr.certification_expiry:org:2026-11', 'a month is not a day')
    assert.equal(fingerprint('a:2026-12-30:b'), 'a:2026-12-30:b', 'a day in the middle is part of the name')
    assert.equal(fingerprint(''), '')
  })

  it('makes a fingerprint the lookup accepts, for the keys the detectors build', () => {
    for (const key of ['hr.task_workflow:overdue:t6:organization0::2026-12-30', 'platform.ai_usage:quota:t6:2026-12-30', 'hr.certification_expiry:expiry:t6:team28:30:2026-12-30', 'cross.learning_gap:x:t1:self5::2026-01-01']) {
      assert.ok(isLookupFingerprint(fingerprint(key)), key)
    }
    for (const bad of ['', '123', 'no colon here', "a:b'c", 'a:b c', 'a,b:c', '../x:y', `${'a'.repeat(90)}:b`]) assert.equal(isLookupFingerprint(bad), false, bad)
  })
})

describe('headlineSources', () => {
  it('is the distinct source of the metric evidence, in the server\'s words, at most two', () => {
    const one = finding('a', 'high', 'main', {
      evidence: [
        { kind: 'metric', label: 'Open tasks past their due date', value: 12, unit: 'tasks', source: 'Tasks' },
        { kind: 'metric', label: 'Open tasks in total', value: 40, unit: 'tasks', source: 'Tasks' },
        { kind: 'metric', label: 'Reopened', value: 3, source: 'Task status changes' },
        { kind: 'metric', label: 'Other', value: 1, source: 'People records' },
        { kind: 'window', label: 'Window', from: '2026-12-01', to: '2026-12-30' },
        { kind: 'entity', label: 'Task', entity_type: 'task', entity_id: 91 },
      ],
    })

    assert.deepEqual(headlineSources(one), ['Tasks', 'Task status changes'])
  })

  it('is empty when the server named no source, and never makes one up', () => {
    assert.deepEqual(headlineSources(finding('a', 'high', 'main', { evidence: [{ kind: 'metric', label: 'Still New', value: 4, unit: 'signals' }] })), [])
    assert.deepEqual(headlineSources(finding('a', 'high', 'main', { evidence: [] })), [])
  })
})

describe('attentionView: what the card shows', () => {
  const data = (insights: Insight[], meta: Partial<InsightsMeta> = {}): InsightsData => insightsData(insights, { ...META, ...meta })

  it('shows nothing when no check ran', () => {
    assert.deepEqual(attentionView(data([finding('a', 'high')], { detectors_run: 0 })), { kind: 'hidden' })
  })

  it('shows nothing to a person whose scope is their own when there is no management finding', () => {
    assert.deepEqual(attentionView(data([], { scope: 'self' })), { kind: 'hidden' })
    assert.deepEqual(attentionView(data([finding('a', 'high', 'main', { audience: 'self' })], { scope: 'self' })), { kind: 'hidden' }, 'their own findings are in their own widget')
  })

  it('shows the card to a person of the self scope who holds ONE management finding, with that one row', () => {
    const view = attentionView(data([finding('mine', 'high', 'main', { audience: 'self' }), finding('commercial.deal_health', 'high', 'gtm')], { scope: 'self' }))

    assert.equal(view.kind, 'rows')
    if (view.kind === 'rows') assert.deepEqual(detectorsOf(view.rows), ['commercial.deal_health'])
  })

  it('carries the server\'s own count of everything that needs a look, so the card can say it shows only some of it', () => {
    const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((detector) => finding(detector, 'attention'))
    const view = attentionView({ ...data(seven), pagination: { page: 1, per_page: 50, total: 12, total_pages: 1 } })

    assert.equal(view.kind, 'rows')
    if (view.kind === 'rows') {
      assert.equal(view.rows.length, 5)
      assert.equal(view.total, 12, 'the server\'s figure, not the seven it sent on this page and not the five shown')
    }
  })

  it('has no count when the server gave none, or one that is not a count: a figure is never made up', () => {
    const rows = [finding('a', 'high')]
    const none = attentionView({ insights: rows, meta: META })
    const odd = attentionView({ ...data(rows), pagination: { page: 1, per_page: 50, total: Number.NaN, total_pages: 1 } })
    const negative = attentionView({ ...data(rows), pagination: { page: 1, per_page: 50, total: -4, total_pages: 1 } })

    for (const view of [none, odd, negative]) {
      assert.equal(view.kind, 'rows')
      if (view.kind === 'rows') assert.equal(view.total, null)
    }
  })

  it('shows the picked rows with the time the server says it checked, and the server\'s note when it withheld some', () => {
    const view = attentionView(data([finding('a', 'high'), finding('b', 'attention')], { suppression_note: 'Some results are withheld to protect small groups.', suppressed_count: null }))

    assert.equal(view.kind, 'rows')
    if (view.kind === 'rows') {
      assert.equal(view.rows.length, 2)
      assert.equal(view.checked, 'Last checked 21 Nov 2026, 09:30 UTC')
      assert.equal(view.withheld, 'Some results are withheld to protect small groups.')
    }
  })

  it('says "Nothing needs your attention right now" only when every check ran and nothing was withheld', () => {
    const view = attentionView(data([], { scope: 'organization', states: { ok: 14 } }))

    assert.equal(view.kind, 'empty')
    if (view.kind === 'empty') {
      assert.equal(view.title, 'Nothing needs your attention right now')
      assert.equal(view.checked, 'Last checked 21 Nov 2026, 09:30 UTC')
    }
  })

  it('says what was withheld, in the same place, and never claims an all-clear then', () => {
    const view = attentionView(data([], { scope: 'team', states: { ok: 14 }, suppressed_count: null, suppression_note: 'Some results are withheld to protect small groups.' }))

    assert.equal(view.kind, 'empty')
    if (view.kind === 'empty') {
      assert.equal(view.detail, 'Some results are withheld to protect small groups.')
      assert.doesNotMatch(`${view.title} ${view.detail}`, /Nothing needs your attention/)
      assert.doesNotMatch(`${view.title} ${view.detail}`, /found nothing to flag/)
    }
  })

  it('does not claim an all-clear when some checks lacked the data, or when the server did not say how many ran', () => {
    const mixed = attentionEmpty({ ...META, states: { ok: 11, insufficient_data: 10 } })
    assert.equal(mixed.title, 'Nothing is flagged right now')
    assert.match(mixed.detail, /not a full all-clear/)

    const unknown = attentionEmpty({ ...META, states: undefined })
    assert.doesNotMatch(unknown.title, /Nothing needs your attention/)
    assert.match(unknown.detail, /does not mean everything is fine/)

    assert.equal(attentionEmpty({ ...META, states: { insufficient_data: 5 } }).title, 'Not enough data to assess yet')
  })

  it('does not make a time up when the server gave none', () => {
    assert.equal(lastChecked({ ...META, generated_at: undefined }), null)
    assert.equal(lastChecked({ ...META, generated_at: 'not a time' }), null)
    assert.equal(lastChecked(undefined), null)
  })
})

describe('showingLine: "Showing 5 of 12" when the card shows only some', () => {
  it('says how many are shown of how many the server counted, with the real numbers', () => {
    assert.equal(showingLine(5, 12), 'Showing 5 of 12 findings that need a look')
    assert.equal(showingLine(1, 2), 'Showing 1 of 2 findings that need a look')
    assert.equal(showingLine(5, 1234), 'Showing 5 of 1,234 findings that need a look')
  })

  it('says nothing when everything is shown, when the server counted fewer than are shown, and when it gave no count', () => {
    assert.equal(showingLine(5, 5), null)
    assert.equal(showingLine(3, 3), null)
    assert.equal(showingLine(5, 3), null, 'cannot be: no line rather than a wrong one')
    assert.equal(showingLine(5, null), null)
  })
})

describe('attentionFailureSentence: what the card says when the answer failed', () => {
  it('says in plain words that Intelligence is busy when the request limit refused the call, and not "Too many requests"', () => {
    const sentence = attentionFailureSentence(classifyIntelligenceError({ status: 429 }))

    assert.equal(sentence, 'Intelligence is busy right now. Try again in a minute.')
    assert.equal(sentence, BUSY_SENTENCE)
    assert.doesNotMatch(sentence, /Too many requests/i)
  })

  it('keeps the service\'s own fixed sentence for every other failure', () => {
    for (const status of [401, 403, 503, 500, 502]) assert.equal(attentionFailureSentence(classifyIntelligenceError({ status })), classifyIntelligenceError({ status }).message, String(status))
    assert.equal(attentionFailureSentence(classifyIntelligenceError(new Error('SQLSTATE hidden'))), 'Intelligence could not be loaded. Try again.')
  })
})

describe('taskDraft: what a task made from a finding starts with', () => {
  const found = finding('hr.task_workflow', 'high', 'overdue', {
    title: 'Open tasks are past their due date',
    suggested_action: 'Ask the owners for a new date or close what is done.',
    deep_link: '/module/task-management/task-management-dashboard',
    coverage: { observed: 12, expected: 15, percent: 80, basis: 'open tasks', sufficient: true, reason: null },
    evidence: [
      { kind: 'metric', label: 'Open tasks past their due date', value: 12, unit: 'tasks', source: 'Tasks' },
      { kind: 'entity', label: 'Task', entity_type: 'task', entity_id: 91 },
      { kind: 'entity', label: 'Task', entity_type: 'task', entity_id: 4721 },
    ],
  })

  it('has the finding\'s title, its suggested action, one line of where it came from with the page as a path, and a due date a week away', () => {
    const draft = taskDraft(found, new Date(2026, 11, 30, 9, 30))

    assert.equal(draft.title, 'Open tasks are past their due date')
    assert.equal(draft.description, `Ask the owners for a new date or close what is done.\n\n${TASK_SOURCE_LINE}: /module/task-management/task-management-dashboard`)
    assert.equal(draft.dueDate, '2027-01-06')
  })

  it('carries no evidence id, no record, no figure of the finding and no coverage number', () => {
    const { description, title } = taskDraft(found, new Date(2026, 11, 30))

    for (const leak of ['91', '4721', 'entity', 'record', '12', '15', '80', 'percent', 'open tasks', 'coverage']) {
      assert.ok(!description.includes(leak), `the description must not hold "${leak}"`)
    }
    assert.ok(!title.includes('4721'))
  })

  it('has only the source line when there is no suggested action, and no path when the link is not an in-app path', () => {
    assert.equal(taskDraft({ ...found, suggested_action: null }, new Date(2026, 11, 30)).description, `${TASK_SOURCE_LINE}: /module/task-management/task-management-dashboard`)
    assert.equal(taskDraft({ ...found, suggested_action: '  ', deep_link: null }, new Date(2026, 11, 30)).description, TASK_SOURCE_LINE)
    for (const bad of ['https://evil.example/x', '//evil.example', 'javascript:alert(1)']) {
      assert.equal(taskDraft({ ...found, deep_link: bad }, new Date(2026, 11, 30)).description.includes(bad), false, bad)
    }
  })

  it('keeps a title inside what the create route accepts', () => {
    assert.equal(taskDraft({ ...found, title: 'x'.repeat(400) }, new Date(2026, 11, 30)).title.length, 255)
  })

  it('counts the week on the calendar: across a month end, a year end and a leap day', () => {
    assert.equal(dayAfter(new Date(2026, 0, 28), 7), '2026-02-04')
    assert.equal(dayAfter(new Date(2026, 11, 28), 7), '2027-01-04')
    assert.equal(dayAfter(new Date(2028, 1, 25), 7), '2028-03-03', '2028 is a leap year')
    assert.equal(dayAfter(new Date(2026, 11, 30, 23, 59), 0), '2026-12-30')
  })
})

describe('isCompleted', () => {
  it('knows the server\'s word for a finished task, in any case, and nothing else', () => {
    assert.equal(isCompleted('COMPLETED'), true)
    assert.equal(isCompleted(' completed '), true)
    for (const other of ['PENDING', 'IN-PROGRESS', 'ON HOLD', '', null, undefined]) assert.equal(isCompleted(other), false, String(other))
  })
})
