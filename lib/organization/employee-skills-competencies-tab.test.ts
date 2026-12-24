import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { DIRECTORY_PATH, PERSON } from './employee-drawer-kit'
import { buttonLabelled, buttonNamed, menuWith, openInner, press, roleProfile, seedMenu } from './employee-job-skills-kit'
import type { Employee } from '../../types/employee'
import type { EmployeeProfileFullResponse } from '../../services/organization/employee-profile-service'

/**
 * The Skills and competencies tab as a person meets it: the real tab in a fake browser, only the network replaced. It proves where the headline comes from, what is said when
 * item ratings are HR's alone, what a rating or a level sends, and that the old wording is gone.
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

const panel = (k: Awaited<ReturnType<typeof mount>>['k']) => textOf(k.one('[role="tabpanel"]:not([hidden])'))

/* ── Competencies ───────────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Skills and competencies: Competencies', () => {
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

/* ── Skills ─────────────────────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Skills and competencies: Skills', () => {
  const quiet: Responder = (call) => (is(call, '/competency/gap') ? envelope({ user_id: 7, jobrole_id: 5, competencies: [], mandatory_below_required: [], coverage: { competencies_required: 0, competencies_unmeasured: 0 } }) : undefined)

  async function openSkills(respond: Responder, over: Mount = {}) {
    const screen = await mount(respond, over)
    await openInner(screen.k, 'Skills')
    return screen
  }

  const radio = (k: Awaited<ReturnType<typeof mount>>['k'], skill: string, level: number) => k.one(`input[aria-label="Rate ${skill} ${level}"]`) as HTMLInputElement | null

  it('lists the role’s skills, what each needs and what the person has, then a skill they were rated in that the role does not list', async () => {
    const screen = await openSkills(quiet)
    const text = panel(screen.k)

    assert.match(text, /Classroom management Teaching · Needed: level 3/)
    assert.match(text, /Assessment design Teaching · Needed: level 4/)
    assert.match(text, /Public speaking Communication · Not listed for this role/)
    assert.equal(radio(screen.k, 'Classroom management', 2)?.checked, true, 'the saved level is the person’s own')
    assert.equal(radio(screen.k, 'Assessment design', 1)?.checked, false)
    assert.match(text, /Not rated/, 'a skill with no level reads as not rated')
    assert.match(text, /Working Knowledge/, 'the word for level 2')
  })

  it('saves a chosen level at once with the level alone in the request, then tells the shell', async () => {
    const screen = await openSkills((call) => (call.method === 'PUT' && /\/skills\/by-skill\/22$/.test(call.path) ? envelope({ matrix_id: 1, skill_id: 22, title: 'Assessment design' }) : quiet(call)))
    await screen.k.click(radio(screen.k, 'Assessment design', 4)!)
    await settle(screen.k, 8)

    const put = screen.calls.find((call) => call.method === 'PUT')
    assert.equal(put?.path.endsWith('/competency/employee-profiles/7/skills/by-skill/22'), true)
    assert.deepEqual(put?.body, { skill_level: 4 }, 'exactly the level, nothing about knowledge, ability, attitude or behaviour')
    assert.equal(put?.query.has('token') ?? true, false, 'no token in the address of the save')
    assert.match(panel(screen.k), /Saved/)
    assert.equal(radio(screen.k, 'Assessment design', 4)?.checked, true)
    assert.equal(screen.reloads(), 1)
    assert.ok(screen.notices.includes('Level saved for Assessment design'))
  })

  it('shows the server’s refusal beside the skill, in one sentence, and goes back to the saved level', async () => {
    const screen = await openSkills((call) => (call.method === 'PUT' ? refused(422, 'The skill level must be at most 5.') : quiet(call)))
    await screen.k.click(radio(screen.k, 'Classroom management', 5)!)
    await settle(screen.k, 8)

    assert.match(panel(screen.k), /The skill level must be at most 5\./)
    assert.equal(radio(screen.k, 'Classroom management', 2)?.checked, true)
    assert.equal(screen.reloads(), 0)
  })

  it('says a person who may not change skills may not, in the product’s words', async () => {
    const screen = await openSkills((call) => (call.method === 'PUT' ? refused(403, 'This action is unauthorized.') : quiet(call)))
    await screen.k.click(radio(screen.k, 'Classroom management', 3)!)
    await settle(screen.k, 8)
    assert.match(panel(screen.k), /You are not allowed to change this person's skills\./)
  })

  it('has no confirmations, no Yes or No, no tick list and no Save bar', async () => {
    const screen = await openSkills(quiet)
    const text = panel(screen.k)
    assert.doesNotMatch(text, /\bYes\b|\bNo\b|proficient|Lvl|Required Skills|Jobrole Skill/)
    assert.equal(screen.k.all('input[type="checkbox"]').length, 0)
    assert.equal(buttonNamed(screen.k, 'Save'), undefined)
    assert.equal(buttonNamed(screen.k, 'Save Changes'), undefined)
  })

  it('shows levels as plain words, with no control, for a viewer who may not edit', async () => {
    const screen = await openSkills(quiet, { canEdit: false })
    assert.equal(screen.k.all('input[type="radio"]').length, 0)
    assert.match(panel(screen.k), /Level 2 · Working Knowledge/)
    assert.match(panel(screen.k), /Not rated/)
  })

  it('says a role with no skills has none, and a person with no role has no role, before anything else', async () => {
    const none = await openSkills(quiet, { profileData: roleProfile({ jobroleSkills: [], userRatedSkills: [] }) })
    assert.match(panel(none.k), /No skills are listed for this role yet\./)
    await disposeAll()
    active?.restore()

    const norole = await openSkills(quiet, { employee: { ...PERSON, jobRole: '', jobrole_id: null }, profileData: roleProfile({ data: {}, usersJobroleComponent: null }) })
    assert.match(panel(norole.k), /No job role is assigned yet\. Choose one in Profile, Work\./)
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
    join(root, 'job-role-tab.tsx'), join(root, 'skills-competencies-tab.tsx'), join(root, 'skills-tab.tsx'),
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
})
