import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { MyCapabilityViewProps } from '../../components/domain/competency/cm-my-capability-view'
import type { CompetencyGap, CompetencyGapRow } from '../../services/competency/gap'
import type { MyNextStep } from '../../services/competency/my-rating'
import type { MyTestResult } from '../../services/competency/ai-assessment'
import type { MyCertificationItem } from '../../services/competency/my-certifications'
import { DEFAULT_LEVEL_NAMES } from './proficiency-scale'
import { hidesEmptyPanels } from './my-capability-view'

/**
 * "My capability", rendered for real (DA3, owner decision DA1 = mock-up 1).
 *
 * The data is the REAL shape of dev tenant 6 (SELECT on 5 Dec 2026). Employee 63 holds role 4342 "Full Stack Developer": the table lists five requirement rows, three of them name
 * competencies this organisation has (Back-End Design and Development, Secure Software Engineering, Software Configuration Management - all level 3, all mandatory). His 12 items are all
 * rated by himself; the weighted levels are 3.6, 2.27 and 3, so two requirements are met and Secure Software Engineering is 0.73 short, with three items inside it at 2 of 3. No course is mapped
 * to any of the three, he has no assessment (the only published test is for another role), no credential, and one plan ("Close the Secure Software Engineering gap", due 23 Nov 2026, 0%).
 * User 42 holds role 4411 "Project Manager / Scrum Master", which has no requirement rows: the gap endpoint answers with an empty list and no `coverage` key.
 * Cases dev does not have today (a course that is assigned or linked, an unrated requirement, a state the engine adds later) are built here on purpose.
 *
 * This is a RENDERED test of the markup and the wording; it cannot see layout. The phone-width promise is covered by the classes it asserts and by the browser check.
 */

afterEach(disposeAll)

const NOW = new Date(2026, 11, 5)

const row = (id: number, name: string, measured: number | null, over: Partial<CompetencyGapRow> = {}): CompetencyGapRow => ({
  competency_id: id,
  competency_name: name,
  competency_code: null,
  required_proficiency: 3,
  is_mandatory: true,
  measured_level: measured,
  state: measured === null ? 'unmeasured' : measured >= 3 ? 'met' : 'gap',
  gap: measured !== null && measured < 3 ? Math.round((3 - measured) * 100) / 100 : null,
  coverage: measured === null ? 0 : 1,
  ...over,
})

const BED = row(444, 'Back-End Design and Development', 3.6)
const SEC = row(445, 'Secure Software Engineering', 2.27)
const SCM = row(443, 'Software Configuration Management', 3)

const below = (kind: string, id: number, label: string) => ({
  competency_id: 445, competency_name: 'Secure Software Engineering', kasba_item_id: id, kasba_type: kind, item_label: label, rating: 2, required: 3,
})

/** Employee 63, as GET /competency/gap answers him on dev. */
const GAP_63: CompetencyGap = {
  user_id: 63,
  jobrole_id: 4342,
  competencies: [BED, SEC, SCM],
  mandatory_below_required: [
    below('skill', 743, 'Reviewing code to identify security vulnerabilities'),
    below('knowledge', 744, 'Common vulnerability classes and secure-coding standards'),
    below('attitude', 746, 'Treating security as part of the work, not a later gate'),
  ],
  coverage: { competencies_required: 3, competencies_unmeasured: 0 },
}

/** User 42: no requirements. The real answer carries no `coverage` and no `user_id`. */
const GAP_42 = { jobrole_id: 4411, competencies: [], mandatory_below_required: [] } as unknown as CompetencyGap

const STEP_63: MyNextStep = {
  kind: 'gap', competency_id: 445, competency_name: 'Secure Software Engineering', is_mandatory: true, required_proficiency: 3,
  measured_level: 2.27, gap: 0.73, items_below: 3, course: null,
}

const NO_TEST: MyTestResult = { test: null, questions: [], attempt: null, total: 0, answered: 0, unanswered: 0, submitted: false, empty_is_expected: true, empty_reason: 'No assessment has been published for your job role yet.' }
const PLAN_63 = { id: 2247, title: 'Close the Secure Software Engineering gap', status: 'active', progress: 0, start_date: '25 Aug 2026', due_date: '23 Nov 2026' }

const ready = <T,>(data: T) => ({ status: 'ready' as const, data })

const BASE: MyCapabilityViewProps = {
  gap: GAP_63,
  roleName: 'Full Stack Developer',
  nextStep: ready<MyNextStep | null>(STEP_63),
  comingUp: { assessment: ready(NO_TEST), certificates: ready({ items: [], windowDays: 90 }), plan: ready([PLAN_63]) },
  levelNames: DEFAULT_LEVEL_NAMES,
  onUpdateSelfRating: () => {},
  onOpenCourse: () => {},
  onGoToAssessment: () => {},
  now: NOW,
}

async function mount(over: Partial<MyCapabilityViewProps> = {}) {
  const k = await kit()
  const { CmMyCapabilityView } = await import('../../components/domain/competency/cm-my-capability-view')
  const calls = { self: [] as [number, string][], course: [] as number[], assessment: 0 }
  await k.render(
    k.h(CmMyCapabilityView, {
      ...BASE,
      onUpdateSelfRating: (id: number, name: string) => { calls.self.push([id, name]) },
      onOpenCourse: (id: number) => { calls.course.push(id) },
      onGoToAssessment: () => { calls.assessment++ },
      ...over,
    }),
  )
  return { k, calls }
}

type Kit = Awaited<ReturnType<typeof kit>>
const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
const text = (k: Kit, id: string) => squash(k.one(`[data-testid="${id}"]`)?.textContent)
const rows = (k: Kit) => k.all('[data-testid="mc-row"]')
const cert = (name: string, days: number | null, expiry: string | null): MyCertificationItem => ({ id: 1, name, days_to_expiry: days, expiry_date: expiry } as MyCertificationItem)

describe('My capability - the real employee 63 (two of three met)', () => {
  it('says 2 of 3 requirements met, with one segment per requirement: met, gap, met', async () => {
    const { k } = await mount()
    assert.equal(text(k, 'mc-hero-headline'), '2 of 3')
    assert.equal(text(k, 'mc-hero-caption'), 'requirements met')
    assert.deepEqual(k.all('[data-testid="mc-segment"]').map((s) => s.getAttribute('data-status')), ['met', 'below', 'met'])
    assert.match(k.one('[data-testid="mc-hero-segments"]')?.getAttribute('aria-label') ?? '', /2 of 3 requirements met, 1 below the level, 0 not rated/)
    assert.equal(k.one('[data-testid="mc-hero-note"]'), null, 'everything is rated, so no "not assessed yet" note')
    assert.equal(text(k, 'mc-role'), 'Your role: Full Stack Developer')
  })

  it('names the requirement with the largest gap, by how much, and offers only the self-rating button when no course is linked', async () => {
    const { k, calls } = await mount()
    assert.equal(text(k, 'mc-next-step-title'), 'Close the gap in Secure Software Engineering')
    const words = text(k, 'mc-next-step-text')
    assert.match(words, /You are at 2\.27 of 3, 0\.73 short\./)
    assert.match(words, /3 specific items sit below the level you need\./)
    assert.match(words, /No course is linked yet, so ask your manager or HR what to do next, or update your self-rating if you have grown\./)
    assert.equal(k.one('[data-testid="mc-open-course"]'), null, 'no course is linked, so there is no course button')
    assert.equal(text(k, 'mc-update-self-rating'), 'Update my self-rating')

    await k.click(k.one('[data-testid="mc-update-self-rating"]')!)
    assert.deepEqual(calls.self, [[445, 'Secure Software Engineering']], 'the button names the competency the card is about')
  })

  it('lists every requirement with a level bar, "3.6 of 3 needed", how much is assessed, and a Met / Gap chip', async () => {
    const { k } = await mount()
    const list = rows(k)
    assert.deepEqual(list.map((r) => squash(r.querySelector('span')?.childNodes[0]?.textContent)), ['Back-End Design and Development', 'Secure Software Engineering', 'Software Configuration Management'])
    assert.ok(list.every((r) => /Required/.test(r.querySelector('span')?.textContent ?? '')), 'the "Required" tag the page has always shown is kept')
    assert.deepEqual(list.map((r) => squash(r.querySelector('[data-testid="mc-chip"]')?.textContent)), ['Met', 'Gap', 'Met'])
    assert.deepEqual(list.map((r) => squash(r.querySelector('[data-testid="mc-detail"]')?.textContent)), [
      '3.6 of 3 needed · 100% assessed',
      '2.27 of 3 needed · 0.73 short · 100% assessed',
      '3 of 3 needed · 100% assessed',
    ])
    assert.deepEqual(list.map((r) => r.querySelector('[data-testid="mc-bar"]')?.getAttribute('aria-valuenow')), ['3.6', '2.27', '3'])
    assert.deepEqual(list.map((r) => (r.querySelector('[data-testid="mc-need-mark"]') as HTMLElement | null)?.style.left), ['60%', '60%', '60%'], 'the level the role needs is marked on the 1-5 scale')
    // the existing "second number" stays: the three items inside Secure Software Engineering
    assert.equal(k.all('[data-testid="mc-items-below"] li').length, 3)
    assert.match(text(k, 'mc-items-below'), /Specific items below the required level/)
  })

  it('shows Coming up with an honest sentence for each part, and the five level names', async () => {
    const { k } = await mount()
    assert.equal(text(k, 'mc-up-assessment'), 'AssessmentNo assessment has been published for your job role yet.')
    assert.equal(text(k, 'mc-up-certificates'), 'CertificatesNone expire in the next 90 days.')
    const plan = text(k, 'mc-up-plan')
    assert.match(plan, /“Close the Secure Software Engineering gap”: 0% done, due 23 Nov 2026 \(past its due date\)\./, 'the plan really is past its date: said, not hidden')
    assert.deepEqual(k.all('[data-testid="mc-level"]').map((l) => squash(l.textContent)), ['1 · Awareness', '2 · Working Knowledge', '3 · Applied Expertise', '4 · Advanced Practice', '5 · Strategic Leadership'])
  })

  it('does not claim a level rests on the person\'s own ratings: the payload cannot say so yet', async () => {
    const { k } = await mount()
    assert.doesNotMatch(k.bodyText(), /ratings you gave yourself|unverified|stale/i)
  })

  it('keeps the page working at phone width: the layout collapses to one column', async () => {
    const { k } = await mount()
    assert.match(k.one('[data-testid="my-capability-view"] > div:nth-child(2)')?.className ?? '', /lg:grid-cols-\[minmax\(0,1fr\)_19rem\]/, 'two columns only from lg up')
    const first = rows(k)[0].className
    assert.match(first, /grid-cols-\[minmax\(0,1fr\)_auto\]/, 'a row is name + chip over the bar on a phone')
    assert.match(first, /sm:grid-cols-\[minmax\(0,2fr\)_minmax\(0,2fr\)_6\.5rem\]/)
    assert.match(rows(k)[0].querySelector('[data-testid="mc-bar"]')?.parentElement?.parentElement?.className ?? '', /col-span-2/, 'the bar takes the full width under the name on a phone')
  })
})

describe('My capability - user 42, a role with no requirements', () => {
  it('says there is nothing to compare, once, and draws no hero, no next step and no bars', async () => {
    const { k } = await mount({ gap: GAP_42, nextStep: ready<MyNextStep | null>(null) })
    assert.deepEqual(k.all('[data-testid="mc-no-requirements"] p').map((p) => squash(p.textContent)), [
      'No requirements defined yet',
      'Your job role does not have competency requirements set up. This is not a gap in your record — there is nothing to compare against yet.',
    ])
    for (const id of ['mc-hero', 'mc-next-step', 'mc-requirements', 'mc-items-below', 'mc-bar', 'mc-segment']) {
      assert.equal(k.one(`[data-testid="${id}"]`), null, id)
    }
    assert.doesNotMatch(k.bodyText(), /0 of 0|meeting every requirement/)
    // what does not depend on the role's requirements is still there
    assert.ok(k.one('[data-testid="mc-coming-up"]'))
    assert.equal(k.all('[data-testid="mc-level"]').length, 5)
  })
})

/** P2 (7 Dec 2026, owner): a role with no requirements hides the Coming up parts that have nothing to say. A part that is still loading or failed is never hidden: that is a loading problem, not "nothing". */
describe('My capability - a role with no requirements hides the boxes with nothing to say', () => {
  const NONE = { gap: GAP_42, nextStep: ready<MyNextStep | null>(null) }
  const EMPTY_UP = { assessment: ready(NO_TEST), certificates: ready({ items: [] as MyCertificationItem[], windowDays: 90 }), plan: ready([] as (typeof PLAN_63)[]) }

  it('draws no Coming up card at all when all three parts are empty, and keeps the one honest sentence and the level words', async () => {
    const { k } = await mount({ ...NONE, comingUp: EMPTY_UP })
    assert.ok(k.one('[data-testid="mc-no-requirements"]'))
    assert.ok(!k.one('[data-testid="mc-coming-up"]'))
    assert.doesNotMatch(k.bodyText(), /No plan yet|None expire|No assessment has been published/)
    assert.equal(k.all('[data-testid="mc-level"]').length, 5)
  })

  it('keeps only the part that has something to say', async () => {
    const plan = await mount({ ...NONE, comingUp: { ...EMPTY_UP, plan: ready([PLAN_63]) } })
    assert.ok(plan.k.one('[data-testid="mc-up-plan"]'))
    assert.ok(!plan.k.one('[data-testid="mc-up-assessment"]'))
    assert.ok(!plan.k.one('[data-testid="mc-up-certificates"]'))
    await disposeAll()

    const lapsed = await mount({ ...NONE, comingUp: { ...EMPTY_UP, certificates: ready({ windowDays: 90, items: [cert('Old Licence', -12, '2026-11-23')] }) } })
    assert.equal(text(lapsed.k, 'mc-up-certificates'), 'CertificatesNone expire in the next 90 days. 1 has already expired.')
    assert.ok(!lapsed.k.one('[data-testid="mc-up-plan"]'))
    assert.ok(!lapsed.k.one('[data-testid="mc-up-assessment"]'))
    await disposeAll()

    const test = { ...NO_TEST, test: { id: 9, title: 'Capability assessment', instructions: null, published_at: null }, total: 8, answered: 3, unanswered: 5 }
    const assessment = await mount({ ...NONE, comingUp: { ...EMPTY_UP, assessment: ready(test) } })
    assert.match(text(assessment.k, 'mc-up-assessment'), /“Capability assessment”: 3 of 8 questions answered\./)
    assert.ok(!assessment.k.one('[data-testid="mc-up-plan"]'))
  })

  it('never hides a part that is still loading or failed to load', async () => {
    const { k } = await mount({ ...NONE, comingUp: { assessment: { status: 'error', message: 'boom' }, certificates: { status: 'loading' }, plan: ready([] as (typeof PLAN_63)[]) } })
    assert.match(text(k, 'mc-up-assessment-error'), /could not be loaded just now/)
    assert.ok(k.one('[data-testid="mc-up-certificates-loading"]'))
    assert.ok(!k.one('[data-testid="mc-up-plan"]'), 'an empty plan list that did load is hidden')
  })

  it('does not change a role that HAS requirements: its empty parts keep their honest sentences', async () => {
    const { k } = await mount({ comingUp: EMPTY_UP })
    assert.equal(text(k, 'mc-up-assessment'), 'AssessmentNo assessment has been published for your job role yet.')
    assert.equal(text(k, 'mc-up-certificates'), 'CertificatesNone expire in the next 90 days.')
    assert.equal(text(k, 'mc-up-plan'), 'My development planNo plan yet. Ask your manager to start one from your gap.')
  })
})

/** P2, the panels the SCREEN mounts under the view (self-rating, assessment, progress): they are asked to hide when empty ONLY on the ready page of a role with no requirements. Every other state keeps them: they must survive a failed, gated or role-less gap. */
describe('My capability - which screen states hide their empty panels', () => {
  it('only the ready page of a role with no requirements', () => {
    assert.equal(hidesEmptyPanels('ready', GAP_42), true)
    assert.equal(hidesEmptyPanels('ready', null), true, 'ready with no gap object means no requirement rows')
    assert.equal(hidesEmptyPanels('ready', GAP_63), false, 'a role with requirements keeps every panel')
    for (const state of ['loading', 'error', 'no-role', 'gated']) assert.equal(hidesEmptyPanels(state, GAP_42), false, `${state} keeps the panels: a published assessment must survive it`)
  })
})

describe('My capability - the rules that keep it honest', () => {
  it('puts a course button only on a course that is assigned; a linked or missing course is a sentence, never a dead button', async () => {
    const step = (course: MyNextStep['course']): MyNextStep => ({ ...STEP_63, course })
    const assigned = await mount({ nextStep: ready(step({ state: 'assigned', course_id: 12, course_name: 'Secure Coding Basics', due_date: '2027-01-15', progress: 0 })) })
    assert.match(text(assigned.k, 'mc-next-step-text'), /Your course for this is “Secure Coding Basics”, due 15 Jan 2027\./)
    await assigned.k.click(assigned.k.one('[data-testid="mc-open-course"]')!)
    assert.deepEqual(assigned.calls.course, [12])
    await disposeAll()

    const linked = await mount({ nextStep: ready(step({ state: 'linked', course_id: 12, course_name: 'Secure Coding Basics', due_date: null, progress: null })) })
    assert.match(text(linked.k, 'mc-next-step-text'), /A course covers this \(“Secure Coding Basics”\), but it has not been assigned to you yet\. Ask your manager or HR to assign it/)
    assert.equal(linked.k.one('[data-testid="mc-open-course"]'), null)
  })

  it('never counts a requirement nobody rated as met or as a gap, and never draws it as a level', async () => {
    const unrated = row(446, 'Cloud Operations', null)
    // FO1d (7 Dec 2026): "unverified", "stale" and "no_target" now have their own words (lib/competency/engine-state.test.tsx); this row is a state the page has never heard of
    const unknown = row(447, 'Release Engineering', 3, { state: 'mystery' as never })
    const { k } = await mount({
      gap: { ...GAP_63, competencies: [BED, unrated, unknown], mandatory_below_required: [] },
      nextStep: ready<MyNextStep | null>({ kind: 'rate', competency_id: 446, competency_name: 'Cloud Operations', is_mandatory: true, required_proficiency: 3, measured_level: null, gap: null, items_below: 0, course: null }),
    })
    assert.equal(text(k, 'mc-hero-headline'), '1 of 3', 'only the requirement whose state is met counts')
    assert.deepEqual(k.all('[data-testid="mc-segment"]').map((s) => s.getAttribute('data-status')), ['met', 'not-rated', 'other'])
    const [, notRated, other] = rows(k)
    assert.equal(squash(notRated.querySelector('[data-testid="mc-chip"]')?.textContent), 'Not rated')
    assert.equal(notRated.querySelector('[data-testid="mc-bar"]'), null, 'no bar and no number for a requirement nobody has rated')
    assert.equal(squash(notRated.querySelector('[data-testid="mc-detail"]')?.textContent), 'Not rated yet · level 3 needed')
    assert.equal(squash(other.querySelector('[data-testid="mc-chip"]')?.textContent), 'Not confirmed', 'a state the page does not know is neither Met nor Gap')
    assert.match(text(k, 'mc-hero-note'), /^1 of 3 competencies have not been assessed yet\. That is not a score of zero and not a shortfall/)
    assert.equal(text(k, 'mc-next-step-title'), 'Rate yourself on Cloud Operations')
    assert.match(text(k, 'mc-next-step-text'), /^Nobody has rated you on Cloud Operations yet, so there is nothing to compare with the level your role needs \(3\)\./)
    assert.equal(k.one('[data-testid="mc-open-course"]'), null)
    await disposeAll()

    // a requirement that sets no level: the sentence does not name a level that does not exist
    const noTarget = await mount({
      gap: { ...GAP_63, competencies: [row(448, 'Vendor Management', null, { required_proficiency: 0 })], mandatory_below_required: [] },
      nextStep: ready<MyNextStep | null>({ kind: 'rate', competency_id: 448, competency_name: 'Vendor Management', is_mandatory: false, required_proficiency: 0, measured_level: null, gap: null, items_below: 0, course: null }),
    })
    assert.match(text(noTarget.k, 'mc-next-step-text'), /so this page cannot say where you stand\./)
    assert.equal(squash(noTarget.k.one('[data-testid="mc-detail"]')?.textContent), 'Not rated yet')
  })

  it('lists certificates that expire inside the window, soonest first, and says what is already over', async () => {
    const certificates = ready({
      windowDays: 90,
      items: [cert('Cloud Practitioner', 40, '2027-01-14'), cert('First Aid', 0, '2026-12-05'), cert('Old Licence', -12, '2026-11-23'), cert('Far Away', 300, '2027-10-01')],
    })
    const { k } = await mount({ comingUp: { ...BASE.comingUp, certificates } })
    const lines = k.all('[data-testid="mc-up-certificates"] p').map((p) => squash(p.textContent))
    assert.deepEqual(lines, ['First Aid expires today (5 Dec 2026).', 'Cloud Practitioner expires in 40 days (14 Jan 2027).'])
    await disposeAll()

    const none = await mount({ comingUp: { ...BASE.comingUp, certificates: ready({ windowDays: 90, items: [cert('Old Licence', -12, '2026-11-23')] }) } })
    assert.equal(text(none.k, 'mc-up-certificates'), 'CertificatesNone expire in the next 90 days. 1 has already expired.')
  })

  it('loads each Coming up part on its own: one failing, or still loading, leaves the other two and the page alone', async () => {
    const { k } = await mount({
      comingUp: { assessment: { status: 'error', message: 'boom' }, certificates: { status: 'loading' }, plan: ready([PLAN_63]) },
    })
    assert.match(text(k, 'mc-up-assessment-error'), /^Your assessment could not be loaded just now\. This is a loading problem, not a statement that there is none\.$/)
    assert.ok(k.one('[data-testid="mc-up-certificates-loading"]'), 'still loading is shown as loading')
    assert.match(text(k, 'mc-up-plan'), /Close the Secure Software Engineering gap/)
    assert.equal(rows(k).length, 3, 'the requirements are untouched')
    assert.equal(text(k, 'mc-hero-headline'), '2 of 3')
  })

  it('a next step that could not be loaded says so for itself and leaves the requirements alone', async () => {
    const { k } = await mount({ nextStep: { status: 'error', message: 'boom' } })
    assert.match(text(k, 'mc-next-step-error'), /^Your next step could not be loaded just now\. The requirements below are not affected\.$/)
    assert.equal(k.one('[data-testid="mc-next-step"]'), null)
    assert.equal(rows(k).length, 3)
  })

  it('points to the assessment only when there is one to take', async () => {
    const test = { ...NO_TEST, test: { id: 9, title: 'Capability assessment', instructions: null, published_at: null }, total: 8, answered: 3, unanswered: 5 }
    const { k, calls } = await mount({ comingUp: { ...BASE.comingUp, assessment: ready(test) } })
    assert.match(text(k, 'mc-up-assessment'), /“Capability assessment”: 3 of 8 questions answered\./)
    await k.click(k.one('[data-testid="mc-go-to-assessment"]')!)
    assert.equal(calls.assessment, 1)
    await disposeAll()
    const none = await mount()
    assert.equal(none.k.one('[data-testid="mc-go-to-assessment"]'), null)
  })
})
