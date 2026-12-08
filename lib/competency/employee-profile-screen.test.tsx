import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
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

const EVIDENCE = [{ id: 11, title: 'Portfolio review', evidence_type: 'document', description: null, link: null, status: 'pending', competency_id: null, competency_name: null, date: '1 Dec 2026' }]

async function mount(role: string, viewerId: string, subjectId: string | undefined, ratable: unknown[] = []) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: Number(viewerId), syear: 2026 }))
  const { employeeProfileService, competencyStudioService } = await import('../../services/competency')
  const { competencyGapService } = await import('../../services/competency/gap')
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
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ok({ levels: [] })) as never)
  mock.method(myRatingService, 'capability', (async () => ok({ competencies: [] })) as never)
  mock.method(kasbaRatingService, 'listFor', (async () => ({ user_id: 63, jobrole_id: 5, items: ratable, rated: 0, total: ratable.length, empty_is_expected: false, empty_reason: null, rating_range: { min: 1, max: 5 } })) as never)

  await k.render(k.h(AuthContext.Provider, { value: { user: { id: viewerId, email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmEmployeeProfiles, { userId: subjectId })))
  await k.tick(120)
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

describe('the screen\'s own furniture', () => {
  it('has seven real tabs, the first selected, and moves the panel with the tab', async () => {
    const { k } = await mount('administrator', '28', '63')
    const tabs = k.all('[role="tab"]')
    assert.equal(tabs.length, 7)
    assert.deepEqual(tabs.map((t) => t.textContent?.trim()), ['Competency ratings', 'Competency history', 'Certifications', 'Evidence repository', 'Development plans', 'Career path', 'Profile info'])
    assert.equal(tabs[0].getAttribute('aria-selected'), 'true')
    await k.click(tabs[6])
    await k.tick(40)
    assert.equal(k.all('[role="tab"]')[6].getAttribute('aria-selected'), 'true')
    assert.match(k.bodyText(), /Profile information/)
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
