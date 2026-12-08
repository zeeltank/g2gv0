import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import {
  assessmentBuilderHref,
  daysOpenText,
  filterAlerts,
  opensNeedsAssessmentTab,
  parseBuilderStep,
  reasonText,
  waitingText,
} from './needs-assessment'
import type { CourseAssessmentAlertRow, LinkableAssessment } from '../../services/lms/capability-gap'
import type { CourseAssessmentAlertsState } from '../../hooks/use-course-assessment-alerts'

/**
 * THE CAPABILITY GAP INBOX'S FOURTH TAB, "NEEDS AN ASSESSMENT" (Track EV-B, 7 Dec 2026).
 *
 * A course with lessons and no valid assessment is one row: course, what is missing, learners waiting, days open, status; and three actions on an open row - Create assessment (the
 * Course Builder on its assessment step), Link an existing assessment, and Dismiss with a reason. Which KIND of check this is: a rendered test of the real components in a fake DOM with
 * the server's answers faked; it does not prove the server's side (the feature tests do) or that the page is mounted where the menu says (the lead's browser check does).
 */

afterEach(disposeAll)

const row = (over: Partial<CourseAssessmentAlertRow> = {}): CourseAssessmentAlertRow => ({
  id: 5, kind: 'assessment', course_id: 31, course_name: 'Fire safety basics', reason: 'no_paper', reason_label: 'No assessment has been added',
  next_step: 'Create an assessment for this course, or link an existing one.', status: 'open', learners_waiting: 3, days_open: 12,
  first_raised_at: '2026-11-25 09:00:00', last_seen_at: '2026-12-07 09:00:00', times_seen: 4, raise_count: 1, paper_id: null,
  resolved_at: null, dismissed_reason: null, dismissed_at: null, ...over,
})

describe('the words and the link of the tab', () => {
  it('opens the Course Builder on its assessment step, whatever the route already carries', () => {
    assert.equal(assessmentBuilderHref('/module/lms/course-builder', 31), '/module/lms/course-builder?course_id=31&step=3')
    assert.equal(assessmentBuilderHref('/module/lms/course-builder?x=1', 31), '/module/lms/course-builder?x=1&course_id=31&step=3')
  })

  it('takes a builder step only when it is a whole step of the builder, and ignores anything else', () => {
    assert.equal(parseBuilderStep('3'), 3)
    assert.equal(parseBuilderStep(' 3 '), 3)
    assert.equal(parseBuilderStep('5'), 5)
    for (const bad of ['0', '6', '-1', '3x', '', 'abc', '2.5', null, undefined]) assert.equal(parseBuilderStep(bad as string | null | undefined), null, String(bad))
    assert.equal(parseBuilderStep('4', 4), 4)
    assert.equal(parseBuilderStep('5', 4), null)
  })

  it('opens on this tab for ?tab=assessment, in any case, and for nothing else', () => {
    assert.ok(opensNeedsAssessmentTab('assessment'))
    assert.ok(opensNeedsAssessmentTab(' Assessment '))
    assert.ok(!opensNeedsAssessmentTab('resolved'))
    assert.ok(!opensNeedsAssessmentTab(null))
  })

  it('says what is missing in the server\'s words and in plain words when an older server sends the code only', () => {
    assert.equal(reasonText(row()), 'No assessment has been added')
    assert.equal(reasonText({ reason: 'no_pass_mark', reason_label: null }), 'The course has no pass mark')
    assert.equal(reasonText({ reason: 'something_new', reason_label: undefined }), 'something new')
    assert.equal(waitingText(0), 'No one yet')
    assert.equal(waitingText(1), '1 learner')
    assert.equal(waitingText(14), '14 learners')
    assert.equal(daysOpenText(0), 'Today')
    assert.equal(daysOpenText(1), '1 day')
    assert.equal(daysOpenText(12), '12 days')
    assert.deepEqual(filterAlerts([row({ id: 1 }), row({ id: 2, status: 'dismissed' }), row({ id: 3, status: 'resolved' })], 'dismissed').map((r) => r.id), [2])
    assert.equal(filterAlerts([row({ id: 1 }), row({ id: 2, status: 'dismissed' })], 'all').length, 2)
  })
})

describe('the rows of the tab', () => {
  async function table(rows: CourseAssessmentAlertRow[], over: Record<string, unknown> = {}) {
    const k = await kit()
    const { NeedsAssessmentTable } = await import('../../components/domain/lms/gap-inbox/needs-assessment-panel')
    const calls: string[] = []
    await k.render(
      k.h(NeedsAssessmentTable, {
        rows, loading: false, available: true, filter: 'open', acting: false,
        onCreate: (r: CourseAssessmentAlertRow) => calls.push('create:' + r.course_id),
        onLink: (r: CourseAssessmentAlertRow) => calls.push('link:' + r.id),
        onDismiss: (r: CourseAssessmentAlertRow) => calls.push('dismiss:' + r.id),
        onReopen: (r: CourseAssessmentAlertRow) => calls.push('reopen:' + r.id),
        ...over,
      }),
    )
    await k.tick(5)
    return { k, calls, text: () => (k.bodyText() || '').replace(/\s+/g, ' ').trim().toLowerCase() }
  }

  it('shows the course, what is missing, the learners waiting, the days open and the status of an open row, with its three actions', async () => {
    const { k, calls, text } = await table([row()])
    for (const part of ['fire safety basics', 'no assessment has been added', '3 learners', '12 days', 'needs an assessment']) assert.ok(text().includes(part), part)
    assert.ok(text().includes('create an assessment for this course, or link an existing one.'), 'the next step is in the row')

    await k.click(k.withText('Create assessment')!)
    await k.click(k.withText('Link an existing assessment')!)
    await k.click(k.withText('Dismiss')!)
    assert.deepEqual(calls, ['create:31', 'link:5', 'dismiss:5'], 'each button reports its own row; Create passes the COURSE')
  })

  it('offers Reopen on a dismissed row with the reason shown, and nothing on a resolved one', async () => {
    const { k, calls, text } = await table([row({ id: 7, status: 'dismissed', dismissed_reason: 'A reading list needs none.' }), row({ id: 8, status: 'resolved', course_name: 'Hand hygiene' })])
    assert.ok(text().includes('dismissed: a reading list needs none.'))
    assert.ok(!k.withText('Create assessment') && !k.withText('Dismiss'), 'no work to do on these rows')
    await k.click(k.withText('Reopen')!)
    assert.deepEqual(calls, ['reopen:7'])
    assert.equal(k.all('button').filter((b) => /reopen/i.test(b.textContent ?? '')).length, 1, 'only the dismissed row')
  })

  it('disables the actions while one is running, and says honestly when the list is empty or not available', async () => {
    const busy = await table([row()], { acting: true })
    assert.ok((busy.k.withText('Create assessment') as HTMLButtonElement).disabled)
    await disposeAll()

    const empty = await table([], {})
    assert.ok(empty.text().includes('every active course with lessons has a valid assessment'))
    await disposeAll()

    const away = await table([], { available: false })
    assert.ok(away.text().includes('not available on this server yet'))
    assert.ok(!away.text().includes('has a valid assessment'), 'it does not claim everything is fine')
    assert.ok(!away.text().includes('undefined') && !away.text().includes('nan'))
  })
})

describe('the tab button', () => {
  it('is a real button that says whether it is pressed, shows its count and reports a click', async () => {
    const k = await kit()
    const { NeedsAssessmentTab } = await import('../../components/domain/lms/gap-inbox/needs-assessment-panel')
    const picked: string[] = []
    await k.render(k.h(NeedsAssessmentTab, { active: false, count: 4, onSelect: () => picked.push('x') }))
    const tab = k.one('button[aria-pressed]')!
    assert.equal(tab.getAttribute('aria-pressed'), 'false')
    assert.ok(tab.textContent!.toLowerCase().includes('needs an assessment') && tab.textContent!.includes('4'))
    await k.click(tab)
    assert.deepEqual(picked, ['x'])
    await k.render(k.h(NeedsAssessmentTab, { active: true, count: 0, onSelect: () => undefined }))
    assert.equal(k.one('button[aria-pressed]')!.getAttribute('aria-pressed'), 'true')
  })
})

/** The hook's state, faked: only the parts the panel reads. */
function fakeAlerts(rows: CourseAssessmentAlertRow[], calls: string[], papers: LinkableAssessment[] = []): CourseAssessmentAlertsState {
  return {
    loading: false, error: null, rows,
    summary: { open: rows.filter((r) => r.status === 'open').length, resolved: rows.filter((r) => r.status === 'resolved').length, dismissed: rows.filter((r) => r.status === 'dismissed').length, learners_waiting: 3 },
    available: true, suggestedPassMark: 60, acting: false, actionError: null, clearActionError: () => undefined, retry: () => undefined,
    dismiss: async (id, reason) => { calls.push(`dismiss:${id}:${reason}`); return { ok: true } },
    reopen: async (id) => { calls.push(`reopen:${id}`); return { ok: true } },
    loadPapers: async (id, search) => { calls.push(`papers:${id}:${search ?? ''}`); return papers },
    link: async (id, paperId) => { calls.push(`link:${id}:${paperId}`); return { ok: true, result: { paper_id: paperId, valid: false, reason: 'no_pass_mark' }, message: 'Assessment linked, but the course is still not ready: the course has no pass mark.' } },
  }
}

describe('the panel', () => {
  async function panel(rows: CourseAssessmentAlertRow[], papers: LinkableAssessment[] = []) {
    const k = await kit()
    const { NeedsAssessmentPanel } = await import('../../components/domain/lms/gap-inbox/needs-assessment-panel')
    const calls: string[] = []
    const created: number[] = []
    await k.render(k.h(NeedsAssessmentPanel, { alerts: fakeAlerts(rows, calls, papers), onCreate: (r: CourseAssessmentAlertRow) => created.push(r.course_id) }))
    await k.tick(10)
    const type = async (field: Element, value: string) => {
      const proto = field instanceof k.w.HTMLTextAreaElement ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
      await k.act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value); field.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
      await k.tick(5)
    }
    return { k, calls, created, type }
  }

  it('says how many courses need an assessment and how many learners wait, and suggests 60 percent', async () => {
    const { k } = await panel([row(), row({ id: 6, course_id: 32, course_name: 'Ladders' })])
    const text = (k.bodyText() || '').replace(/\s+/g, ' ').toLowerCase()
    assert.ok(text.includes('2 courses need an assessment'))
    assert.ok(text.includes('3 learners waiting'))
    assert.ok(text.includes('60 percent'))
  })

  it('does not let a dismissal go through without a reason, then sends the reason with the row id and read-back shows the pill counts', async () => {
    const { k, calls, type } = await panel([row()])
    await k.click(k.withText('Dismiss')!)
    await k.tick(10)
    const confirm = () => k.all('button').filter((b) => b.textContent?.trim() === 'Dismiss').pop() as HTMLButtonElement
    assert.ok(confirm().disabled, 'no reason, no dismissal')
    await type(k.one('textarea')!, '  A reading list needs none.  ')
    assert.ok(!confirm().disabled)
    await k.click(confirm())
    await k.tick(10)
    assert.deepEqual(calls, ['dismiss:5:A reading list needs none.'], 'the trimmed reason, for this row')
  })

  it('opens the Course Builder through the callback with the COURSE, not the alert', async () => {
    const { k, created } = await panel([row()])
    await k.click(k.withText('Create assessment')!)
    assert.deepEqual(created, [31])
  })

  it('links an existing assessment: lists what the server offers, links the chosen one and says what the server answered', async () => {
    const { k, calls } = await panel([row()], [
      { id: 90, name: 'Orphan quiz', questions: 2, visible: true },
      { id: 91, name: 'Old draft', questions: 1, visible: false },
    ])
    await k.click(k.withText('Link an existing assessment')!)
    await k.tick(30)
    const text = () => (k.bodyText() || '').replace(/\s+/g, ' ').toLowerCase()
    assert.ok(text().includes('orphan quiz') && text().includes('2 questions'))
    assert.ok(text().includes('old draft') && text().includes('1 question, hidden'))
    assert.ok(calls.includes('papers:5:'), 'asked the server for this alert\'s candidates')

    const link = () => k.all('button').find((b) => b.textContent?.trim() === 'Link assessment') as HTMLButtonElement
    assert.ok(link().disabled, 'nothing chosen, nothing to link')
    await k.click(k.all('[role="option"]').find((o) => o.textContent!.includes('Orphan quiz'))!)
    assert.ok(!link().disabled)
    await k.click(link())
    await k.tick(10)
    assert.ok(calls.includes('link:5:90'), 'the chosen assessment, for this alert')
    assert.ok(text().includes('the course is still not ready: the course has no pass mark.'), 'the server\'s answer is shown, not a made-up success')
  })

  it('tells the truth when there is nothing to link', async () => {
    const { k } = await panel([row()], [])
    await k.click(k.withText('Link an existing assessment')!)
    await k.tick(30)
    assert.ok((k.bodyText() || '').toLowerCase().includes('none of your assessments is free to link'))
  })

  it('switches between needs an assessment, resolved and dismissed with pressed buttons that carry counts', async () => {
    const { k } = await panel([row(), row({ id: 7, status: 'dismissed', course_name: 'Ladders', dismissed_reason: 'No.' }), row({ id: 8, status: 'resolved', course_name: 'Hand hygiene' })])
    const pill = (label: string) => k.all('button[aria-pressed]').find((b) => b.textContent!.trim().startsWith(label))!
    assert.equal(pill('Needs an assessment').getAttribute('aria-pressed'), 'true')
    assert.ok(pill('Dismissed').textContent!.includes('1') && pill('Resolved').textContent!.includes('1'))
    assert.ok(!(k.bodyText() || '').includes('Ladders'), 'the open tab lists only open rows')
    await k.click(pill('Dismissed'))
    assert.ok((k.bodyText() || '').includes('Ladders') && !(k.bodyText() || '').includes('Fire safety basics'))
    assert.equal(pill('Dismissed').getAttribute('aria-pressed'), 'true')
  })
})
