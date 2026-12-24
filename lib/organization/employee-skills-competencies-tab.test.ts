import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { DIRECTORY_PATH, PERSON } from './employee-drawer-kit'
import { buttonLabelled, buttonNamed, menuWith, press, roleProfile, seedMenu } from './employee-job-skills-kit'
import type { Employee } from '../../types/employee'
import type { EmployeeProfileFullResponse } from '../../services/organization/employee-profile-service'

/**
 * The Capability tab (it was Skills and competencies) as a person meets it: the real tab in a fake browser, only the network replaced. It proves where the headline comes from, what is said when
 * item ratings are HR's alone, what a rating sends, the four key figures and two charts and the sentence that stands in for a chart with nothing to draw, and that the Skills part and the old wording are gone.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const envelope = (data: unknown) => ({ status: 1, message: 'ok', data })
const refused = (code: number, message: string) => ({ status: 0, message, __status: code })
const is = (call: Call, suffix: string) => call.path.endsWith(suffix)

type Mount = { employee?: Employee; profileData?: EmployeeProfileFullResponse | null; canEdit?: boolean; canEditDefinition?: boolean; menu?: unknown }

async function mount(respond: Responder, over: Mount = {}) {
  const screen = await screenKit({ pathname: DIRECTORY_PATH, respond })
  active = screen
  if (over.menu) seedMenu(screen.k, over.menu)
  const notices: string[] = []
  let reloads = 0
  const { SkillsCompetenciesTab } = await import('../../components/domain/organization/edit-employee/skills-competencies-tab')
  await screen.mount(screen.k.h(SkillsCompetenciesTab, {
    employee: over.employee ?? PERSON,
    profileData: over.profileData === undefined ? roleProfile() : over.profileData,
    canEdit: over.canEdit ?? true,
    canEditDefinition: over.canEditDefinition ?? over.canEdit ?? true,
    onNotice: (message: string) => { notices.push(message) },
    onProfileChanged: async () => { reloads += 1 },
  }), 60)
  await settle(screen.k, 6)
  return { ...screen, notices, reloads: () => reloads }
}

/** The whole tab: it is one screen now, with no inner panels. */
const panel = (k: Awaited<ReturnType<typeof mount>>['k']) => textOf(k.w.document.body)

/* ── Competencies ───────────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Capability: competencies', () => {
  const row = (id: number, name: string, over: Record<string, unknown> = {}) => ({
    competency_id: id, competency_name: name, competency_code: null, required_proficiency: 3, is_mandatory: false, measured_level: 3, state: 'met', gap: null, coverage: 1, ...over,
  })

  /** Four competencies: met, short, not assessed, and a mandatory one below its target with one of its items listed. */
  const GAP = {
    user_id: 7, jobrole_id: 5,
    competencies: [
      row(1, 'Lesson design'),
      row(2, 'Assessment', { state: 'gap', measured_level: 2.8, gap: 0.2, coverage: 0.4 }),
      row(3, 'Classroom safety', { state: 'unmeasured', measured_level: null, coverage: 0 }),
      row(4, 'Child protection', { state: 'gap', measured_level: 1, gap: 2, is_mandatory: true }),
    ],
    mandatory_below_required: [{ competency_id: 4, competency_name: 'Child protection', kasba_item_id: 44, kasba_type: 'knowledge', item_label: 'Reporting duty', rating: 1, required: 3 }],
    coverage: { competencies_required: 4, competencies_unmeasured: 1 },
  }

  const item = (kasba_item_id: number, competency_id: number, over: Record<string, unknown> = {}) => ({
    kasba_item_id, kasba_type: 'knowledge', item_id: 900 + kasba_item_id, item_label: 'Fractions', title: 'Fractions', title_missing: false, competency_id, competency_name: '', required_proficiency: 3,
    is_mandatory: false, weight: '2.00', rating: null, note: null, rated_at: null, assessor_name: null, source: null, ...over,
  })

  const ITEMS = [
    item(1, 1, { title: 'Lesson planning', rating: 5, note: 'Observed on 3 Dec', assessor_name: 'Asha Patel', rated_at: '2026-12-03 10:00:00' }),
    item(2, 2, { title: 'Marking criteria', kasba_type: 'skill', rating: 3 }),
    item(22, 2, { title: 'Held label', item_id: null, item_label: 'Held label', rating: null }),
    item(44, 4, { title: 'Reporting duty', rating: 1 }),
  ]

  const HISTORY = [
    { id: 1, kasba_item_id: 2, kasba_type: 'skill', item_label: 'Marking criteria', competency_id: 2, competency_name: 'Assessment', course_id: null, course_title: null, old_rating: 2, new_rating: 3, source: 'manual', source_ref_id: null, assessor_name: 'Asha Patel', note: null, changed_at: '2026-12-10 09:00:00' },
    { id: 2, kasba_item_id: 2, kasba_type: 'skill', item_label: 'Marking criteria', competency_id: 2, competency_name: 'Assessment', course_id: null, course_title: 'Marking course', old_rating: null, new_rating: 2, source: 'lms_quiz', source_ref_id: null, assessor_name: null, note: null, changed_at: '', },
    { id: 3, kasba_item_id: 1, kasba_type: 'knowledge', item_label: 'Lesson planning', competency_id: 1, competency_name: 'Lesson design', course_id: null, course_title: null, old_rating: 4, new_rating: 5, source: 'self', source_ref_id: null, assessor_name: null, note: null, changed_at: '2026-11-01 09:00:00' },
  ]

  const LEVELS = [1, 2, 3, 4, 5].map((level) => ({ level, descriptor: level === 3 ? 'Works alone and teaches the people around them' : null, indicators: null, default_descriptor: `Default words for level ${level}`, is_authored: level === 3 }))

  /** What the server answers; `items` is the one that may be refused. */
  function server(over: { gap?: unknown; items?: unknown; history?: unknown } = {}): Responder {
    return (call) => {
      if (is(call, '/competency/gap')) return over.gap ?? envelope(GAP)
      if (call.method === 'GET' && is(call, '/competency/kasba-rating')) {
        return over.items ?? { status: 1, data: { user_id: 7, jobrole_id: 5, items: ITEMS, rated: 3, total: 4 }, empty_is_expected: false, empty_reason: null, rating_range: { min: 1, max: 5 } }
      }
      if (is(call, '/competency/capability-progress')) {
        return over.history ?? envelope({ user: { id: 7, name: 'Meera Shah' }, competencies: [], history: HISTORY, overall_score: 92, overall_score_items: [], overall_score_history: [], is_self: false })
      }
      if (/\/competency-library\/competency\/\d+\/levels$/.test(call.path)) return envelope({ levels: LEVELS })
      if (call.method === 'POST' && (is(call, '/competency/kasba-rating/by-item') || is(call, '/competency/kasba-rating'))) return envelope({ title: 'Saved', kasba_type: 'knowledge', item_id: 1, user_id: 7, competencies_hit: 1, rolls_up: true, notice: null })
      return undefined
    }
  }

  const rowButton = (k: Awaited<ReturnType<typeof mount>>['k'], name: string) => k.all('button[aria-expanded]').find((button) => textOf(button).startsWith(name))

  async function openRow(screen: Awaited<ReturnType<typeof mount>>, name: string) {
    const button = rowButton(screen.k, name)
    assert.ok(button, `the row "${name}"`)
    await screen.k.click(button)
    await settle(screen.k, 8)
  }

  it('takes the headline and every status from the competency answer alone, and ignores a score or a rating that would say otherwise', async () => {
    const screen = await mount(server())
    const text = panel(screen.k)

    assert.match(text, /1 of 4 competencies met/)
    assert.match(text, /1 mandatory below target/)
    assert.doesNotMatch(text, /92/, 'the overall score is not shown')
    assert.doesNotMatch(text, /Summary for your manager|Gap reduced|Overall capability/i)

    const chipsOf = (name: string) => textOf(rowButton(screen.k, name))
    assert.match(chipsOf('Lesson design'), /Met/)
    assert.match(chipsOf('Assessment'), /Gap/)
    assert.match(chipsOf('Classroom safety'), /Not assessed/)
    assert.match(chipsOf('Child protection'), /Mandatory below target/)
    assert.equal(screen.to('/competency/gap').length, 1)
  })

  it('draws the four chips once at the top as a legend, and reads each row’s target, reached level and share measured', async () => {
    const screen = await mount(server())
    const legend = screen.k.one('ul[aria-label="What the labels mean"]')
    assert.ok(legend)
    assert.deepEqual(screen.k.all('ul[aria-label="What the labels mean"] li').map((entry) => textOf(entry)), ['Met', 'Gap', 'Not assessed', 'Mandatory below target'])

    const assessment = textOf(rowButton(screen.k, 'Assessment'))
    assert.match(assessment, /Target 3/)
    assert.match(assessment, /Reached 2\.8/, 'a level between two whole levels keeps its decimal, and is not rounded up to the target')
    assert.match(assessment, /40% measured/)
    assert.match(textOf(rowButton(screen.k, 'Child protection')), /Mandatory/)
    assert.doesNotMatch(textOf(rowButton(screen.k, 'Classroom safety')), /Reached/, 'a level that is not measured is not written as a number')
  })

  it('opens a row to what the two levels mean, marking the level REACHED as now and not the nearest one', async () => {
    const screen = await mount(server())
    await openRow(screen, 'Assessment')
    const text = panel(screen.k)

    assert.match(text, /Level 2 · Working Knowledge · Now: Default words for level 2/)
    assert.match(text, /Level 3 · Applied Expertise · Target: Works alone and teaches the people around them/)
    assert.doesNotMatch(text, /Level 3 · Applied Expertise · Target · Now/, 'a level of 2.8 has not reached 3')
    assert.match(text, /\(organisation default\)/)
  })

  it('gives each item a name, a kind in words, a weight and rating numbers named "Rate {item} {n}", and keeps the notes', async () => {
    const screen = await mount(server())
    await openRow(screen, 'Lesson design')
    const text = panel(screen.k)

    assert.match(text, /Knowledge/)
    assert.match(text, /Lesson planning/)
    assert.match(text, /Weight 2/)
    assert.match(text, /“Observed on 3 Dec”/)
    assert.match(text, /Rated by Asha Patel · 3 Dec 2026/)
    for (const level of [1, 2, 3, 4, 5]) assert.ok(screen.k.one(`input[aria-label="Rate Lesson planning ${level}"]`), `Rate Lesson planning ${level}`)
    assert.equal((screen.k.one('input[aria-label="Rate Lesson planning 5"]') as HTMLInputElement).checked, true)
    assert.doesNotMatch(text, /KASBA/)
    assert.doesNotMatch(text, /\+ Note/)
  })

  it('lists how a competency changed: the day or "Date not recorded", the level before and after, and the source', async () => {
    const screen = await mount(server())
    await openRow(screen, 'Assessment')
    const text = panel(screen.k)

    assert.match(text, /How it changed/)
    assert.match(text, /10 Dec 2026\s*Marking criteria: Level 2 → Level 3\s*Assessor rating · by Asha Patel/)
    assert.match(text, /Date not recorded\s*Marking criteria: First rating → Level 2\s*Course quiz · Marking course/)
    assert.doesNotMatch(text, /Level 4 → Level 5/, 'another competency’s line is not here')
  })

  it('keeps every row and says item ratings are visible to HR only, with no rating numbers, when the server refuses them', async () => {
    const screen = await mount(server({ items: refused(403, 'This action is unauthorized.') }), { canEdit: false })
    assert.match(panel(screen.k), /1 of 4 competencies met/)
    assert.ok(rowButton(screen.k, 'Assessment'))

    await openRow(screen, 'Assessment')
    assert.match(panel(screen.k), /Item ratings are visible to HR only\./)
    assert.doesNotMatch(panel(screen.k), /unauthorized/)
    assert.equal(screen.k.all('input[type="radio"]').length, 0)
  })

  it('rates an item by its library item, carrying its note, then reads the gap, the items and the history again', async () => {
    const screen = await mount(server())
    await openRow(screen, 'Lesson design')
    const before = { gap: screen.to('/competency/gap').length, items: screen.calls.filter((call) => call.method === 'GET' && is(call, '/competency/kasba-rating')).length, history: screen.to('/competency/capability-progress').length }

    await screen.k.click(screen.k.one('input[aria-label="Rate Lesson planning 4"]')!)
    await settle(screen.k, 8)

    const post = screen.calls.find((call) => call.method === 'POST' && is(call, '/competency/kasba-rating/by-item'))
    assert.deepEqual(post?.body, { user_id: 7, kasba_type: 'knowledge', item_id: 901, rating: 4, note: 'Observed on 3 Dec' }, 'the note is sent again, or the server would store none')
    assert.equal(screen.to('/competency/gap').length, before.gap + 1)
    assert.equal(screen.calls.filter((call) => call.method === 'GET' && is(call, '/competency/kasba-rating')).length, before.items + 1)
    assert.equal(screen.to('/competency/capability-progress').length, before.history + 1)
    assert.ok(screen.notices.includes('Rating saved for Lesson planning'))
  })

  it('rates a held label by its own entry, since it has no library row', async () => {
    const screen = await mount(server())
    await openRow(screen, 'Assessment')
    await screen.k.click(screen.k.one('input[aria-label="Rate Held label 2"]')!)
    await settle(screen.k, 8)

    const post = screen.calls.find((call) => call.method === 'POST' && call.path.endsWith('/competency/kasba-rating'))
    assert.equal((post?.body as { kasba_item_id: number }).kasba_item_id, 22)
    assert.equal((post?.body as { rating: number }).rating, 2)
    assert.equal(screen.calls.filter((call) => is(call, '/by-item')).length, 0)
  })

  it('saves a note with the rating it belongs to, and cannot save one for an item nobody has rated', async () => {
    const screen = await mount(server())
    await openRow(screen, 'Assessment')

    await screen.k.click(buttonLabelled(screen.k, 'Add note to Held label')!)
    await settle(screen.k, 4)
    assert.equal(buttonNamed(screen.k, 'Save note')?.disabled, true)
    assert.match(panel(screen.k), /Rate this item first\./)
    await press(screen.k, 'Cancel')

    await screen.k.click(buttonLabelled(screen.k, 'Add note to Marking criteria')!)
    await settle(screen.k, 4)
    await typeInto(screen.k, screen.k.one('textarea[aria-label="Note for Marking criteria"]')!, 'Marked a sample with me')
    await press(screen.k, 'Save note')

    const post = screen.calls.find((call) => call.method === 'POST' && is(call, '/competency/kasba-rating/by-item'))
    assert.deepEqual(post?.body, { user_id: 7, kasba_type: 'skill', item_id: 902, rating: 3, note: 'Marked a sample with me' })
  })

  it('shows the server’s sentence beside an item when a rating is refused', async () => {
    const base = server()
    const screen = await mount((call) => (call.method === 'POST' && is(call, '/competency/kasba-rating/by-item') ? refused(403, 'Forbidden') : base(call)))
    await openRow(screen, 'Lesson design')
    await screen.k.click(screen.k.one('input[aria-label="Rate Lesson planning 2"]')!)
    await settle(screen.k, 8)
    assert.match(panel(screen.k), /You are not allowed to rate this person\./)
  })

  it('links to the Competency Library for the competency, as an editor for HR and as a viewer for everyone else, and to nothing the person cannot open', async () => {
    const hr = await mount(server(), { menu: menuWith(), canEditDefinition: true })
    await openRow(hr, 'Lesson design')
    const link = hr.k.all('a').find((anchor) => /Competency Library/.test(textOf(anchor)))
    assert.equal(link?.getAttribute('href'), '/module/capability-intelligence/competency-library?competency_id=1')
    assert.match(textOf(link), /^Edit this competency in the Competency Library$/)
    await disposeAll()
    active?.restore()

    const other = await mount(server(), { menu: menuWith(), canEdit: false, canEditDefinition: false })
    await openRow(other, 'Lesson design')
    assert.match(textOf(other.k.all('a').find((anchor) => /Competency Library/.test(textOf(anchor)))), /^Open this competency in the Competency Library$/)
    await disposeAll()
    active?.restore()

    const none = await mount(server(), { menu: menuWith(['capability']) })
    await openRow(none, 'Lesson design')
    assert.equal(none.k.all('a').length, 0)
  })

  it('says one sentence for a role with no requirements, for a refusal, and for a person with no job role', async () => {
    const empty = await mount(server({ gap: envelope({ jobrole_id: 5, competencies: [], mandatory_below_required: [] }) }))
    assert.match(panel(empty.k), /This role has no competency requirements yet\./, 'also when the answer has no coverage block')
    await disposeAll()
    active?.restore()

    const refusedGap = await mount(server({ gap: refused(403, 'This action is unauthorized.') }))
    assert.match(panel(refusedGap.k), /You do not have access to this person's competencies\./)
    assert.ok(buttonNamed(refusedGap.k, 'Try again'))
    await disposeAll()
    active?.restore()

    const none = await mount(server(), { employee: { ...PERSON, jobRole: '', jobrole_id: null }, profileData: roleProfile({ data: {}, usersJobroleComponent: null }) })
    assert.match(panel(none.k), /No job role is assigned yet\. Choose one in Profile, Work\./)
    assert.equal(none.to('/competency/gap').length, 0)
  })

  it('keeps the rows and says so when only the history cannot be read', async () => {
    const screen = await mount(server({ history: refused(403, 'This action is unauthorized.') }))
    await openRow(screen, 'Assessment')
    assert.match(panel(screen.k), /1 of 4 competencies met/)
    assert.match(panel(screen.k), /You do not have access to this person's history\./)
  })
})

/* ── Capability: one screen, key figures, two charts ────────────────────────────────────────────────────────────────────── */

describe('Capability: key figures and charts', () => {
  const row = (id: number, name: string, over: Record<string, unknown> = {}) => ({
    competency_id: id, competency_name: name, competency_code: null, required_proficiency: 3, is_mandatory: false, measured_level: 3, state: 'met', gap: null, coverage: 1, ...over,
  })

  /** Four competencies: met, short (2.8 against 3), not assessed, and a mandatory one at 1 against 3. */
  const GAP = {
    user_id: 7, jobrole_id: 5,
    competencies: [
      row(1, 'Lesson design'),
      row(2, 'Assessment', { state: 'gap', measured_level: 2.8, gap: 0.2, coverage: 0.4 }),
      row(3, 'Classroom safety', { state: 'unmeasured', measured_level: null, coverage: 0 }),
      row(4, 'Child protection', { state: 'gap', measured_level: 1, gap: 2, is_mandatory: true }),
    ],
    mandatory_below_required: [{ competency_id: 4, competency_name: 'Child protection', kasba_item_id: 44, kasba_type: 'knowledge', item_label: 'Reporting duty', rating: 1, required: 3 }],
    coverage: { competencies_required: 4, competencies_unmeasured: 1 },
  }

  const change = (id: number, competency_id: number, over: Record<string, unknown>) => ({
    id, kasba_item_id: id, kasba_type: 'skill', item_label: 'Marking criteria', competency_id, competency_name: '', course_id: null, course_title: null, old_rating: 2, new_rating: 3, source: 'manual',
    source_ref_id: null, assessor_name: null, note: null, changed_at: '2026-12-10 09:00:00', ...over,
  })

  /** November: one level raised. December: one raised and one first rating. One more with no date. */
  const HISTORY = [
    change(1, 2, {}),
    change(2, 2, { old_rating: null, new_rating: 2, changed_at: '2026-12-02 09:00:00' }),
    change(3, 1, { old_rating: 4, new_rating: 5, changed_at: '2026-11-01 09:00:00' }),
    change(4, 2, { old_rating: null, new_rating: 1, changed_at: '' }),
  ]

  const quiet = (history: unknown): Responder => (call) => {
    if (is(call, '/competency/gap')) return envelope(GAP)
    if (call.method === 'GET' && is(call, '/competency/kasba-rating')) return { status: 1, data: { user_id: 7, jobrole_id: 5, items: [], rated: 0, total: 0 }, empty_is_expected: false, empty_reason: null, rating_range: { min: 1, max: 5 } }
    if (is(call, '/competency/capability-progress')) return history
    return undefined
  }
  const answer = (rows: unknown[]) => envelope({ user: { id: 7, name: 'Meera Shah' }, competencies: [], history: rows, overall_score: 92, overall_score_items: [], overall_score_history: [], is_self: false })

  const cardOf = (k: Awaited<ReturnType<typeof mount>>['k'], label: string) => k.all('ul[aria-label="Capability at a glance"] li').find((entry) => textOf(entry).startsWith(label))

  it('is one screen with no inner tabs and no Skills part, and says Capability', async () => {
    const screen = await mount(quiet(answer(HISTORY)))
    const text = panel(screen.k)

    assert.equal(screen.k.all('[role="tab"]').length, 0, 'no inner tabs')
    assert.ok(screen.k.one('h3'), 'a title')
    assert.equal(textOf(screen.k.one('h3')), 'Capability')
    assert.doesNotMatch(text, /\bSkills\b/)
    assert.equal(screen.calls.filter((call) => call.method === 'PUT').length, 0, 'nothing here saves a skill level')
    assert.equal(screen.calls.filter((call) => /\/skills\//.test(call.path)).length, 0)
  })

  it('shows four key figures counted from the competency answer and the history, each with a hint button', async () => {
    const screen = await mount(quiet(answer(HISTORY)))

    assert.equal(screen.k.all('ul[aria-label="Capability at a glance"] > li').length, 4)
    assert.match(textOf(cardOf(screen.k, 'Assessed')), /Assessed\s*3\s*of 4 competencies/, 'the one competency nobody rated is not counted')
    assert.match(textOf(cardOf(screen.k, 'Meeting target')), /Meeting target\s*1\s*of 4 competencies/)
    assert.match(textOf(cardOf(screen.k, 'Below target')), /Below target\s*2\s*1 mandatory/, 'a short competency and the mandatory one, as the chips say')
    assert.match(textOf(cardOf(screen.k, 'Changes recorded')), /Changes recorded\s*4\s*rating changes on record/)
    for (const label of ['Assessed', 'Meeting target', 'Below target', 'Changes recorded']) assert.ok(buttonLabelled(screen.k, `About ${label}`), `a hint button for ${label}`)
  })

  it('opens a one-sentence hint from its button and closes it with Escape', async () => {
    const screen = await mount(quiet(answer(HISTORY)))
    assert.equal(screen.k.all('[role="tooltip"]').length, 0)

    await screen.k.click(buttonLabelled(screen.k, 'About Meeting target')!)
    await settle(screen.k, 3)
    assert.match(textOf(screen.k.one('[role="tooltip"]')), /Competencies whose level has reached the level the role asks for\./)

    await screen.k.press('Escape', buttonLabelled(screen.k, 'About Meeting target')!)
    await settle(screen.k, 3)
    assert.equal(screen.k.all('[role="tooltip"]').length, 0)
  })

  it('draws the level against target for each competency as printed, mandatory and largest gaps first, and says a competency nobody rated is not assessed', async () => {
    const screen = await mount(quiet(answer(HISTORY)))
    const figure = screen.k.one('figure[aria-label="Level reached against target, by competency"]')
    assert.ok(figure, 'the first chart')
    const lines = Array.from(figure!.querySelectorAll('ul')[0].children).map((entry) => textOf(entry))

    assert.deepEqual(lines.map((line) => line.replace(/\s+/g, ' ')), [
      'Child protection Level 1 · Target 3',
      'Assessment Level 2.8 · Target 3',
      'Lesson design Level 3 · Target 3',
      'Classroom safety Not assessed · Target 3',
    ])
    assert.match(textOf(figure), /Child protection: level 1, target 3\. Assessment: level 2\.8, target 3\./, 'the same figures as one sentence for a screen reader')
    assert.equal(figure!.querySelectorAll('[aria-hidden="true"]').length >= 4, true, 'the drawing is hidden from assistive technology')
  })

  it('draws the rating changes by month, with a real table behind it, and counts what has no date', async () => {
    const screen = await mount(quiet(answer(HISTORY)))
    const figure = screen.k.one('figure[aria-label="Rating changes by month"]')
    assert.ok(figure, 'the second chart')
    const text = textOf(figure)

    assert.match(text, /3 rating changes from Nov 2026 to Dec 2026, 2 raised, 0 lowered, 1 first rating\./)
    const rows = Array.from(figure!.querySelectorAll('tbody tr')).map((entry) => Array.from(entry.children).map((cell) => textOf(cell)))
    assert.deepEqual(rows, [['Nov 2026', '1', '0', '0'], ['Dec 2026', '1', '1', '0']], 'raised, first rating, lowered, per month')
    assert.match(text, /1 change has no date and is not on the chart\./)
    assert.doesNotMatch(panel(screen.k), /92/, 'the 0 to 100 score is still not shown')
  })

  it('says one sentence in place of the second chart when no change is on record, and still draws the first', async () => {
    const screen = await mount(quiet(answer([])))
    assert.match(panel(screen.k), /No rating changes have been recorded yet\./)
    assert.equal(screen.k.one('figure[aria-label="Rating changes by month"]'), null, 'no empty chart is drawn')
    assert.ok(screen.k.one('figure[aria-label="Level reached against target, by competency"]'))
    assert.match(textOf(cardOf(screen.k, 'Changes recorded')), /Changes recorded\s*0\s*rating changes on record/)
  })

  it('says the history is not available, and keeps the figures and the first chart, when only the history is refused', async () => {
    const screen = await mount(quiet(refused(403, 'This action is unauthorized.')))
    assert.match(panel(screen.k), /You do not have access to this person's history\./)
    assert.equal(screen.k.one('figure[aria-label="Rating changes by month"]'), null)
    assert.match(textOf(cardOf(screen.k, 'Changes recorded')), /Changes recorded\s*—\s*history not available/)
    assert.match(textOf(cardOf(screen.k, 'Meeting target')), /1\s*of 4/)
  })
})

/* ── The old wording is gone ────────────────────────────────────────────────────────────────────────────────────────────── */

describe('the tabs’ own source', () => {
  const root = join(process.cwd(), 'components/domain/organization/edit-employee')
  const walk = (directory: string): string[] => readdirSync(directory).flatMap((name) => {
    const path = join(directory, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
  const mine = [
    join(root, 'job-role-tab.tsx'), join(root, 'skills-competencies-tab.tsx'),
    ...walk(join(root, 'job-role')), ...walk(join(root, 'competencies')),
  ]

  /** The two names of the server's answers that carry the old word as part of a field name; they are never printed. */
  const withoutFieldNames = (source: string) => source.replace(/usersJobroleComponent|userJobrole/g, '')

  it('names no old word, and does not round a level', () => {
    assert.ok(mine.length >= 15, 'the files are found')
    for (const file of mine) {
      const source = withoutFieldNames(readFileSync(file, 'utf8'))
      assert.doesNotMatch(source, /KASBA/, `${file} has KASBA`)
      assert.doesNotMatch(source, /Jobrole/, `${file} has Jobrole`)
      assert.doesNotMatch(source, /\bLvl\b/, `${file} has Lvl`)
      assert.equal(source.includes('Math.round(row.measured_level)'), false, `${file} rounds a level`)
    }
  })

  it('keeps the one line that marks the level reached, and uses no gradient or all-capitals styling', () => {
    assert.match(readFileSync(join(root, 'competencies/level-descriptors.tsx'), 'utf8'), /const at = levelBand\(row\.measured_level\)/)
    for (const file of mine) {
      const source = readFileSync(file, 'utf8')
      assert.doesNotMatch(source, /gradient|\buppercase\b|tracking-wide|transition-all|text-\[\d+px\]/, file)
    }
  })

  it('has no Skills part left, and draws the two charts with colours from tokens only and no motion for a person who asked for less', () => {
    assert.equal(existsSync(join(root, 'skills-tab.tsx')), false, 'the Skills inner tab file is gone')
    const tab = readFileSync(join(root, 'skills-competencies-tab.tsx'), 'utf8')
    assert.doesNotMatch(tab, /PageTabs|SkillsTab|skills-tab/, 'no inner tabs')

    for (const name of ['level-bars-chart.tsx', 'change-trend-chart.tsx', 'capability-kpis.tsx']) {
      const source = readFileSync(join(root, 'competencies', name), 'utf8')
      assert.match(source, /useCalm\(\)/, `${name} reads the reduced-motion setting`)
      assert.doesNotMatch(source, /#[0-9a-fA-F]{6}\b|\b(?:rgb|rgba|hsl|hsla|oklch)\(/, `${name} has a raw colour`)
    }
    assert.match(readFileSync(join(root, 'competencies/change-trend-chart.tsx'), 'utf8'), /isAnimationActive=\{!calm\}/, 'the columns stop animating when motion is reduced')
    assert.match(readFileSync(join(root, 'competencies/level-bars-chart.tsx'), 'utf8'), /calm \? \{ duration: 0 \}/, 'the bars stop animating when motion is reduced')
  })
})
