import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import type { CompetencyGap } from '../../services/competency/gap'

/**
 * THE EMPLOYEE PROFILE, REAL, FOR EACH ROLE (UI-2, 7 Dec 2026; owner decisions 2, 3, 5 and 6, and the notes hookup of P1 request R1).
 *
 * The real screen (`CmEmployeeProfiles`) and the real profile hook are rendered; only the service calls are replaced by fakes in the shape the back end sends, so a call can be counted:
 *   - HR's private note is not the subject's to read: an employee on their OWN profile is drawn no Notes card and the profile makes NO request to the notes endpoint (it would be refused);
 *     an administrator reading the employee's profile, and an HR manager on their own, read it;
 *   - the write buttons the server would refuse are not drawn for an employee (no Quick actions, no Add credential / Assign plan / Add evidence, no remove-evidence button);
 *   - removing evidence asks first (the project's ConfirmDialog, Cancel focused), instead of the browser's confirm; Cancel changes nothing, the destructive button acts once;
 *   - the seven tabs are real tabs (the shared PageTabs), and the three-step readiness bar says what the sentence says.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
  // The screen writes the chosen tab to the address (as it does in a browser), so one test must not leave its tab behind for the next.
  w.history.replaceState(null, '', '/module/talent-management/employee-profiles')
})

const NOTE = 'Struggled in the last review - consider a coaching plan.'

const PROFILE = {
  employee: { id: '63', name: 'Asha Rao', initials: 'AR', emp_id: 'E-63', role: 'Full Stack Developer', department: 'Engineering', location: 'Pune', joined: '1 Jan 2024', reports_to: 'Scholar Clone', experience: '4 years', type: 'Full time', facts: null },
  metrics: { latest_assessment: 'N/A', latest_cycle: 'N/A', overall_score: 0 },
  competencies: [],
}

const GAP: CompetencyGap = {
  user_id: 63,
  jobrole_id: 5,
  competencies: [
    { competency_id: 1, competency_name: 'Secure coding', competency_code: null, required_proficiency: 3, is_mandatory: true, measured_level: 3, state: 'met', gap: null, coverage: 1 },
    { competency_id: 2, competency_name: 'API design', competency_code: null, required_proficiency: 3, is_mandatory: true, measured_level: 2, state: 'gap', gap: 1, coverage: 1 },
    { competency_id: 3, competency_name: 'Release control', competency_code: null, required_proficiency: 3, is_mandatory: false, measured_level: null, state: 'unmeasured', gap: null, coverage: 0 },
    { competency_id: 4, competency_name: 'Code review', competency_code: null, required_proficiency: 3, is_mandatory: false, measured_level: 4, state: 'met', gap: null, coverage: 1 },
  ],
  mandatory_below_required: [],
  coverage: { competencies_required: 4, competencies_unmeasured: 1 },
}

const progressFor = (self: boolean) => ({
  user: { id: 63, name: 'Asha Rao' },
  competencies: [{ competency_id: 1, competency_name: 'Secure coding', competency_code: null, required_proficiency: 3, is_mandatory: true, measured_level: 3, coverage: 1, state: 'met', changes: 1, last_changed_at: '2026-12-01 10:00:00', started_from: 2 }],
  history: [{ id: 1, kasba_item_id: 9, kasba_type: 'skill', item_label: 'Code review', competency_id: 1, competency_name: 'Secure coding', course_id: null, course_title: null, old_rating: 2, new_rating: 3, source: 'assessment', source_ref_id: 4, assessor_name: 'HR', note: null, changed_at: '2026-12-01 10:00:00' }],
  overall_score: 72, overall_score_items: [], overall_score_history: [], is_self: self,
})

const EVIDENCE = [{ id: 11, title: 'Portfolio review', evidence_type: 'document', description: null, link: null, status: 'pending', competency_id: null, competency_name: null, date: '1 Dec 2026' }]

async function mount(role: string, viewerId: string, subjectId: string | undefined, ratable: unknown[] = [], people: unknown[] = []) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: Number(viewerId), syear: 2026 }))
  const { employeeProfileService, competencyStudioService } = await import('../../services/competency')
  const { competencyGapService } = await import('../../services/competency/gap')
  const { capabilityProgressService } = await import('../../services/competency/capability-progress')
  const { myRatingService } = await import('../../services/competency/my-rating')
  const { kasbaRatingService } = await import('../../services/competency/kasba-rating')
  const { CmEmployeeProfiles } = await import('../../components/domain/competency/cm-employee-profiles')

  const calls: string[] = []
  const ok = <T,>(data: T) => ({ status: 1, message: 'ok', data })
  mock.method(employeeProfileService, 'getEmployeeProfile', (async () => ok(PROFILE)) as never)
  mock.method(employeeProfileService, 'getNotes', (async (_c: unknown, id: string) => { calls.push(`getNotes:${id}`); return ok({ note: NOTE }) }) as never)
  mock.method(employeeProfileService, 'getCertifications', (async () => ok([])) as never)
  mock.method(employeeProfileService, 'getDevelopmentPlans', (async () => ok([])) as never)
  mock.method(employeeProfileService, 'getEvidence', (async () => ok(EVIDENCE)) as never)
  mock.method(employeeProfileService, 'getCareerPath', (async () => ok(null)) as never)
  mock.method(employeeProfileService, 'deleteEvidence', (async (_c: unknown, _u: string, id: number) => { calls.push(`deleteEvidence:${id}`); return ok({}) }) as never)
  mock.method(competencyGapService, 'mine', (async () => ok(GAP)) as never)
  mock.method(capabilityProgressService, 'get', (async (_c: unknown, who?: number) => { calls.push(`progress:${who ?? 'me'}`); return ok(progressFor(who === undefined)) }) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ok({ levels: [] })) as never)
  mock.method(myRatingService, 'capability', (async () => ok({ competencies: [] })) as never)
  mock.method(kasbaRatingService, 'listFor', (async () => ({ user_id: 63, jobrole_id: 5, items: ratable, rated: 0, total: ratable.length, empty_is_expected: false, empty_reason: null, rating_range: { min: 1, max: 5 } })) as never)

  const { apiClient } = await import('../../services/core')
  const realGet = apiClient.get.bind(apiClient)
  mock.method(apiClient, 'get', (async (url: string, ...rest: unknown[]) => (url === '/competency/employee-profiles' ? { status: 1, data: { employees: people, shown: people.length, total: people.length }, truncated: false, empty_reason: null } : (realGet as (u: string, ...r: unknown[]) => unknown)(url, ...rest))) as never)
  await k.render(k.h(AuthContext.Provider, { value: { user: { id: viewerId, email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmEmployeeProfiles, { userId: subjectId })))
  await k.tick(120)
  return { k, calls }
}

/** Same as mount(), on a kit the caller already made (so the page address can be set first). */
async function mountWith(k: Awaited<ReturnType<typeof kit>>, role: string, viewerId: string, subjectId: string | undefined) {
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: Number(viewerId), syear: 2026 }))
  const { employeeProfileService, competencyStudioService } = await import('../../services/competency')
  const { competencyGapService } = await import('../../services/competency/gap')
  const { capabilityProgressService } = await import('../../services/competency/capability-progress')
  const { myRatingService } = await import('../../services/competency/my-rating')
  const { kasbaRatingService } = await import('../../services/competency/kasba-rating')
  const { CmEmployeeProfiles } = await import('../../components/domain/competency/cm-employee-profiles')
  const calls: string[] = []
  const ok = <T,>(data: T) => ({ status: 1, message: 'ok', data })
  mock.method(employeeProfileService, 'getEmployeeProfile', (async () => ok(PROFILE)) as never)
  mock.method(employeeProfileService, 'getNotes', (async () => ok({ note: NOTE })) as never)
  mock.method(employeeProfileService, 'getCertifications', (async () => ok([])) as never)
  mock.method(employeeProfileService, 'getDevelopmentPlans', (async () => ok([])) as never)
  mock.method(employeeProfileService, 'getEvidence', (async () => ok(EVIDENCE)) as never)
  mock.method(employeeProfileService, 'getCareerPath', (async () => ok(null)) as never)
  mock.method(competencyGapService, 'mine', (async () => ok(GAP)) as never)
  mock.method(capabilityProgressService, 'get', (async (_c: unknown, who?: number) => { calls.push(`progress:${who ?? 'me'}`); return ok(progressFor(who === undefined)) }) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ok({ levels: [] })) as never)
  mock.method(myRatingService, 'capability', (async () => ok({ competencies: [] })) as never)
  mock.method(kasbaRatingService, 'listFor', (async () => ({ user_id: 63, jobrole_id: 5, items: [], rated: 0, total: 0, empty_is_expected: false, empty_reason: null, rating_range: { min: 1, max: 5 } })) as never)
  await k.render(k.h(AuthContext.Provider, { value: { user: { id: viewerId, email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmEmployeeProfiles, { userId: subjectId })))
  await k.tick(160)
  return { k, calls }
}

const names = (k: Awaited<ReturnType<typeof kit>>) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim())

describe('an employee on their own profile', () => {
  it('is drawn no Notes card and makes no request for the note (the server would refuse it)', async () => {
    const { k, calls } = await mount('employee', '63', undefined)
    assert.match(k.bodyText(), /Asha Rao/, 'the profile is there')
    assert.ok(!k.one('[data-testid="employee-notes"]'), 'no Notes card')
    assert.ok(!k.bodyText().includes(NOTE), 'and none of its text')
    assert.deepEqual(calls.filter((c) => c.startsWith('getNotes')), [], 'the notes endpoint is never called')
  })

  it('is shown no write button: no Quick actions card and no remove-evidence button', async () => {
    const { k } = await mount('employee', '63', undefined)
    assert.ok(!k.one('[data-testid="quick-actions"]'))
    const all = names(k)
    for (const write of ['Assign development plan', 'Add professional credential', 'Edit notes']) assert.ok(!all.includes(write), `no "${write}"`)
    await k.click(k.withText('Evidence repository', '[role="tab"]')!)
    await k.tick(40)
    assert.match(k.bodyText(), /Portfolio review/, 'the evidence is listed')
    assert.ok(!names(k).some((n) => /^Remove/.test(n)), 'but cannot be removed')
    assert.ok(!names(k).includes('Add evidence'))
  })
})

describe('an administrator on the employee\'s profile', () => {
  it('reads the note and may edit it', async () => {
    const { k, calls } = await mount('administrator', '28', '63')
    assert.ok(k.one('[data-testid="employee-notes"]'), 'the Notes card is drawn')
    assert.ok(k.bodyText().includes(NOTE))
    assert.ok(names(k).includes('Edit notes'))
    assert.deepEqual(calls.filter((c) => c.startsWith('getNotes')), ['getNotes:63'])
  })

  it('is asked before evidence is removed: Cancel changes nothing, the destructive button acts once', async () => {
    const { k, calls } = await mount('administrator', '28', '63')
    await k.click(k.withText('Evidence repository', '[role="tab"]')!)
    await k.tick(40)
    const remove = k.all('button').find((b) => b.getAttribute('aria-label') === 'Remove Portfolio review')
    assert.ok(remove, 'a remove button named for the item')

    await k.click(remove)
    await k.tick(40)
    const dialog = () => k.one('[role="alertdialog"]')
    assert.ok(dialog(), 'the question is on the page')
    assert.match(dialog()!.textContent ?? '', /Portfolio review/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'Cancel holds the focus, not the destructive button')
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(calls.filter((c) => c.startsWith('deleteEvidence')), [], 'Cancel changes nothing')

    await k.click(remove)
    await k.tick(40)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(calls.filter((c) => c.startsWith('deleteEvidence')), ['deleteEvidence:11'], 'it acts exactly once')
  })
})

describe('an HR manager', () => {
  it('reads the note on their OWN profile too (the people who can file a note about anybody)', async () => {
    const { k, calls } = await mount('hr_manager', '28', undefined)
    assert.ok(k.one('[data-testid="employee-notes"]'))
    assert.deepEqual(calls.filter((c) => c.startsWith('getNotes')), ['getNotes:28'])
  })
})

describe('an address that names a person and a tab (the link from Capability Progress)', () => {
  const at = (k: Awaited<ReturnType<typeof kit>>, query: string) => k.w.history.pushState({}, '', '/module/talent-management/employee-profiles' + query)

  it('opens HR on that person and that tab', async () => {
    const k = await kit()
    at(k, '?user=64&tab=progress')
    try {
      const { calls, k: shown } = await mountWith(k, 'administrator', '28', undefined)
      assert.equal(shown.all('[role="tab"]').find((t) => t.getAttribute('aria-selected') === 'true')?.textContent?.trim(), 'Progress')
      assert.ok(calls.includes('progress:64'), 'the report is the one for the person in the address')
    } finally {
      at(k, '')
    }
  })

  it('ignores the address for somebody who may not open other people', async () => {
    const k = await kit()
    at(k, '?user=64&tab=progress')
    try {
      const { calls } = await mountWith(k, 'employee', '63', undefined)
      assert.ok(!calls.some((c) => c === 'progress:64'), 'an employee is never shown somebody else')
    } finally {
      at(k, '')
    }
  })

  it('writes the tab the person chooses back to the address, keeps the rest of it, and adds no history entry', async () => {
    const k = await kit()
    at(k, '?user=64')
    try {
      const before = k.w.history.length
      const { k: shown } = await mountWith(k, 'administrator', '28', undefined)
      assert.equal(k.w.location.search, '?user=64', 'nothing is written on open')
      await shown.click(shown.all('[role="tab"]').find((t) => t.textContent?.trim() === 'Career path')!)
      await shown.tick(40)
      const search = new URLSearchParams(k.w.location.search)
      assert.equal(search.get('tab'), 'career')
      assert.equal(search.get('user'), '64', 'the person stays in the address')
      assert.equal(k.w.history.length, before, 'switching tabs is not a navigation')
    } finally {
      at(k, '')
    }
  })
})

describe('the Progress tab', () => {
  it('draws the real capability report for the person on screen, from the progress record and not from the old skill matrix', async () => {
    const { k, calls } = await mount('administrator', '28', '63')
    await k.click(k.withText('Progress', '[role="tab"]')!)
    await k.tick(60)
    assert.ok(k.one('[data-testid="capability-report"]'), 'the report is drawn')
    assert.ok(calls.includes('progress:63'), 'it asked about the person on screen, not about the viewer')
    assert.match(k.bodyText(), /Evidence timeline/)
    assert.ok(!/Competency assessment history/.test(k.bodyText()), 'the old date-sorted skill matrix is not passed off as a history')
  })

  it('speaks about the person, not to the viewer, when somebody else is on screen', async () => {
    const { k } = await mount('administrator', '28', '63')
    await k.click(k.withText('Progress', '[role="tab"]')!)
    await k.tick(60)
    const text = k.one('[data-testid="capability-report"]')!.textContent ?? ''
    assert.ok(!/where you stand/i.test(text), 'no "where you stand" about a colleague')
    assert.ok(!/your role requires/i.test(text), 'no "your role" about a colleague')
    assert.ok(!/Evidence-led view/i.test(text), 'no jargon eyebrow')
    assert.match(text, /this person/i)
  })

  it('speaks to the person on their own profile', async () => {
    const { k } = await mount('employee', '63', undefined)
    await k.click(k.withText('Progress', '[role="tab"]')!)
    await k.tick(60)
    assert.match(k.one('[data-testid="capability-report"]')!.textContent ?? '', /where you stand/i)
  })
})

describe('the screen\'s own furniture', () => {
  it('has six real tabs, the first selected, and moves the panel with the tab', async () => {
    const { k } = await mount('administrator', '28', '63')
    const tabs = k.all('[role="tab"]')
    assert.equal(tabs.length, 6)
    assert.deepEqual(tabs.map((t) => t.textContent?.trim()), ['Competency ratings', 'Progress', 'Certifications', 'Evidence repository', 'Development plans', 'Career path'])
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true')
    await k.click(tabs[5])
    await k.tick(40)
    assert.equal(k.all('[role="tab"]')[5].getAttribute('aria-selected'), 'true')
  })

  it('does not claim the person is "Active": the profile carries no employment status, so none is shown', async () => {
    const { k } = await mount('administrator', '28', '63')
    assert.ok(!k.all('span').some((s) => s.textContent?.trim() === 'Active'), 'a hard-coded status would be a claim nothing in the data supports')
  })

  it('has no "Profile info" tab: every field it listed is already in the summary card above the tabs', async () => {
    const { k } = await mount('administrator', '28', '63')
    assert.ok(!k.withText('Profile info', '[role="tab"]'))
    assert.ok(!/Profile information/.test(k.bodyText()))
    for (const field of ['Employee ID', 'Joined', 'Reports to', 'Experience']) assert.match(k.bodyText(), new RegExp(field), `the card still says ${field}`)
  })

  it('puts the person picker above the tabs, where a person looks first, and names it', async () => {
    const { k } = await mount('administrator', '28', '63', [], [{ id: 63, first_name: 'Asha', last_name: 'Rao', email: 'asha@example.test' }, { id: 64, first_name: 'Ravi', last_name: 'Shah', email: 'ravi@example.test' }])
    const picker = k.one('[aria-label="Person"]')
    assert.ok(picker, 'a picker named Person')
    const tablist = k.one('[role="tablist"]')!
    assert.ok(picker.compareDocumentPosition(tablist) & k.w.Node.DOCUMENT_POSITION_FOLLOWING, 'the picker comes before the tabs')
  })

  it('draws the readiness as one sentence and a three-step bar that matches it (2 met, 1 below target, 1 not rated)', async () => {
    const { k } = await mount('administrator', '28', '63')
    const headline = k.one('[data-testid="capability-headline"]')!
    assert.match(headline.textContent ?? '', /2 of 4/)
    assert.match(headline.textContent ?? '', /required competencies met/)
    assert.equal((headline.textContent ?? '').match(/Required competencies/g)?.length ?? 0, 0, 'the label is not said a second time inside the card')
    const bar = k.one('[data-testid="readiness-bar"]')!
    assert.ok(bar, 'the bar is drawn')
    assert.match(bar.getAttribute('aria-label') ?? '', /2 met, 1 below target, 1 not rated yet/)
    const widths = Array.from(bar.querySelectorAll('[data-segment]')).map((s) => `${s.getAttribute('data-segment')}:${(s as HTMLElement).style.width}`)
    assert.deepEqual(widths, ['met:50%', 'below:25%', 'not-rated:25%'])
    assert.ok(!k.one('svg.-rotate-90'), 'the ring is gone')
  })

  it('draws the HR rating panel header in sentence case and its rating buttons at one size', async () => {
    const { k } = await mount('administrator', '28', '63', [
      { kasba_item_id: 9, kasba_type: 'skill', item_label: 'Code review', title: 'Code review', competency_id: 1, competency_name: 'Secure coding', rating: null, required: 3 },
    ])
    const header = k.one('thead tr')
    assert.ok(header, 'the rating table is drawn')
    assert.ok(!/uppercase/.test(header.className), 'the header is not drawn in capitals')
    const buttons = k.all('button[aria-pressed]')
    assert.equal(buttons.length, 5, 'five rating buttons')
    for (const b of buttons) assert.ok(b.className.split(/\s+/).includes('size-8'), `a rating button is size-8, as the self-rating panel's: ${b.className}`)
  })

  it('reports a failed action in the page, not in a browser alert', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync(new URL('../../components/domain/competency/cm-employee-profiles.tsx', import.meta.url), 'utf8')
    assert.ok(!/\balert\(/.test(src), 'no alert()')
    assert.ok(!/window\.confirm/.test(src), 'no window.confirm')
  })
})
