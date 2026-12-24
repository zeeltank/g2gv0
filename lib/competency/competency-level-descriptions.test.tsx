import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CompetencyLibraryItem, CompetencyLibraryPayload, CompetencyProficiencyLevel, CompetencyProficiencyLevelInput } from '../../services/competency/library'

/**
 * "What each level looks like", rendered for real and typed into (FO7, owner points 6 and 19; gap GAP4 "two raters give a different 3").
 *
 * What these pin down:
 *  - the drawer's section: five rows with the level words, typing counts characters, Save sends ALL FIVE rows (an empty one clears its level) with the typed text on the right level and the
 *    stored observable signs carried back, Undo restores, 501 characters are refused in a sentence and cannot be saved, 500 can;
 *  - a person without the edit right sees the text and no box, no Save;
 *  - the competency form's own section saves through the competency's save and refuses 501 before anything is sent;
 *  - the quiet line under a rating control: the chosen level's description, nothing for a competency that has none;
 *  - the screens really mount the hook and the line (a wiring read, as the QF24 gate has).
 */
afterEach(disposeAll)

const WORDS = { 1: 'Awareness', 2: 'Working Knowledge', 3: 'Applied Expertise', 4: 'Advanced Practice', 5: 'Strategic Leadership' }

/** What GET /levels answers for a competency with level 2 described (with observable signs) and the rest inheriting the organisation's wording. */
const levelsOf = (over: Record<number, Partial<CompetencyProficiencyLevel>> = {}): CompetencyProficiencyLevel[] =>
  [1, 2, 3, 4, 5].map((level) => ({
    level,
    descriptor: null,
    indicators: null,
    default_descriptor: ['Basic understanding.', 'Routine tasks.', 'Complex tasks alone.', 'The expert others ask.', 'Sets the standard.'][level - 1],
    is_authored: false,
    ...over[level],
  }))

const HELD = levelsOf({ 2: { descriptor: 'Handles routine work alone.', indicators: 'Asks when it is new', is_authored: true } })

async function typeInto(k: Awaited<ReturnType<typeof kit>>, selector: string, text: string) {
  const el = k.one(selector) as HTMLTextAreaElement | null
  assert.ok(el, `${selector} exists`)
  const set = Object.getOwnPropertyDescriptor(k.w.HTMLTextAreaElement.prototype, 'value')!.set!
  await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
  await k.tick(5)
}

const text = (k: Awaited<ReturnType<typeof kit>>, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

async function mountSection(over: { levels?: CompetencyProficiencyLevel[]; canEdit?: boolean; error?: string | null } = {}) {
  const k = await kit()
  const { CompetencyLevelsSection } = await import('../../components/domain/competency/competency-level-descriptions')
  const saved: CompetencyProficiencyLevelInput[][] = []
  const props = (levels: CompetencyProficiencyLevel[], canEdit: boolean) => ({
    levels,
    names: WORDS,
    canEdit,
    saving: false,
    error: over.error ?? null,
    onSave: (rows: CompetencyProficiencyLevelInput[]) => { saved.push(rows) },
  })
  const show = (levels: CompetencyProficiencyLevel[], canEdit = over.canEdit ?? true) => k.render(k.h(CompetencyLevelsSection, props(levels, canEdit)))
  await show(over.levels ?? HELD)
  await k.tick(5)
  return { k, saved, show }
}

describe('the drawer section - authoring', () => {
  it('shows five rows with the level words, what is described, and what the others inherit', async () => {
    const { k } = await mountSection()
    for (const [n, word] of Object.entries(WORDS)) assert.match(text(k, `level-row-${n}`), new RegExp(`Level ${n} - ${word}`))
    assert.equal((k.one('[data-testid="level-input-2"]') as HTMLTextAreaElement).value, 'Handles routine work alone.')
    assert.equal((k.one('[data-testid="level-input-3"]') as HTMLTextAreaElement).value, '')
    assert.match(text(k, 'level-row-3'), /Organisation wording: Complex tasks alone\./)
    assert.match(text(k, 'level-row-2'), /Observable signs: Asks when it is new/, 'the stored signs are shown, not hidden')
    assert.match(text(k, 'level-count'), /1 of 5 levels are described for this competency\./)
    assert.equal((k.one('[data-testid="level-save"]') as HTMLButtonElement).disabled, true, 'nothing to save yet')
  })

  it('typing counts the characters; Save sends all five rows - the typed text on ITS level, the others empty, the signs carried back', async () => {
    const { k, saved } = await mountSection()
    await typeInto(k, '[data-testid="level-input-3"]', 'Works alone and teaches the people around them.')
    assert.match(text(k, 'level-count-3'), /47 of 500 characters/)
    const save = k.one('[data-testid="level-save"]') as HTMLButtonElement
    assert.equal(save.disabled, false)
    await k.click(save)
    assert.equal(saved.length, 1)
    assert.deepEqual(saved[0], [
      { level: 1, descriptor: '', indicators: '' },
      { level: 2, descriptor: 'Handles routine work alone.', indicators: 'Asks when it is new' },
      { level: 3, descriptor: 'Works alone and teaches the people around them.', indicators: '' },
      { level: 4, descriptor: '', indicators: '' },
      { level: 5, descriptor: '', indicators: '' },
    ])
  })

  it('emptying a described level sends it empty, which is how a level is cleared', async () => {
    const { k, saved } = await mountSection()
    await typeInto(k, '[data-testid="level-input-2"]', '')
    await k.click(k.one('[data-testid="level-save"]') as HTMLButtonElement)
    assert.equal(saved[0][1].descriptor, '')
    assert.equal(saved[0][1].level, 2)
  })

  it('Undo changes puts the saved text back and disables Save again', async () => {
    const { k } = await mountSection()
    await typeInto(k, '[data-testid="level-input-4"]', 'Something typed')
    assert.equal((k.one('[data-testid="level-undo"]') as HTMLButtonElement).disabled, false)
    await k.click(k.one('[data-testid="level-undo"]') as HTMLButtonElement)
    assert.equal((k.one('[data-testid="level-input-4"]') as HTMLTextAreaElement).value, '')
    assert.equal((k.one('[data-testid="level-save"]') as HTMLButtonElement).disabled, true)
  })

  it('501 characters are refused in a sentence that names the level, and cannot be saved; 500 can', async () => {
    const { k, saved } = await mountSection()
    await typeInto(k, '[data-testid="level-input-3"]', 'x'.repeat(501))
    assert.match(text(k, 'level-over-3'), /Level 3: the description is 501 characters and the limit is 500\. Shorten it and save again; nothing was saved\./)
    assert.equal(k.one('[data-testid="level-input-3"]')?.getAttribute('aria-invalid'), 'true')
    const save = k.one('[data-testid="level-save"]') as HTMLButtonElement
    assert.equal(save.disabled, true)
    await k.click(save)
    assert.equal(saved.length, 0, 'nothing is sent')

    await typeInto(k, '[data-testid="level-input-3"]', 'x'.repeat(500))
    assert.equal(k.one('[data-testid="level-over-3"]'), null)
    assert.equal((k.one('[data-testid="level-save"]') as HTMLButtonElement).disabled, false)
  })

  it('follows the saved levels when they change (after a save, or another competency)', async () => {
    const { k, show } = await mountSection()
    await typeInto(k, '[data-testid="level-input-5"]', 'Typed but not saved')
    await show(levelsOf({ 5: { descriptor: 'Now stored.', is_authored: true } }))
    await k.tick(5)
    assert.equal((k.one('[data-testid="level-input-5"]') as HTMLTextAreaElement).value, 'Now stored.')
    assert.equal((k.one('[data-testid="level-input-2"]') as HTMLTextAreaElement).value, '')
  })

  it('shows the server\'s refusal, and what is typed stays', async () => {
    const { k } = await mountSection({ error: 'Level 4: the description is 503 characters and the limit is 500. Shorten it and save again; nothing was saved.' })
    assert.match(text(k, 'level-message'), /Level 4: the description is 503 characters/)
  })
})

describe('the drawer section - a person who may not edit', () => {
  it('sees the descriptions as text, with no box and no Save, and is told why', async () => {
    const { k } = await mountSection({ canEdit: false })
    assert.equal(k.all('textarea').length, 0)
    assert.equal(k.one('[data-testid="level-save"]'), null)
    assert.equal(k.one('[data-testid="level-undo"]'), null)
    assert.equal(text(k, 'level-text-2'), 'Handles routine work alone.')
    assert.match(text(k, 'level-text-3'), /Organisation wording: Complex tasks alone\./)
    assert.match(text(k, 'level-read-only'), /Only HR and administrators can change these descriptions\./)
  })

  it('a competency nobody described says so and still shows the organisation wording', async () => {
    const { k } = await mountSection({ levels: levelsOf(), canEdit: false })
    assert.match(text(k, 'level-count'), /No level is described for this competency yet\./)
    assert.match(text(k, 'level-text-1'), /Organisation wording: Basic understanding\./)
  })
})

describe('the competency form - its own section, inside its own Save', () => {
  const record = (levels: CompetencyProficiencyLevel[]): CompetencyLibraryItem => ({
    id: 5, name: 'Stakeholder Management', description: 'Builds relationships.', category: 'Leadership Framework', sub_category: null, competency_type: 'leadership', proficiency_level: 'High',
    department: null, department_id: null, status: 'Active', approve_status: null, owner: null, created_at: null, updated_at: null, framework_id: 3, levels,
  })

  async function mountForm(levels: CompetencyProficiencyLevel[]) {
    const k = await kit()
    const { CompetencyForm } = await import('../../components/domain/competency/competency-form')
    const { Dialog, DialogContent } = await import('../../components/ui/dialog')
    const sent: CompetencyLibraryPayload[] = []
    const form = k.h(CompetencyForm, {
      initial: record(levels),
      saving: false,
      frameworks: [{ id: 3, name: 'Leadership Framework' }],
      itemOptionsByType: {},
      departments: [],
      onSubmit: async (payload: CompetencyLibraryPayload) => { sent.push(payload); return { ok: true, message: 'saved' } },
      onCancel: () => {},
      onSaved: () => {},
    })
    await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, form)))
    await k.tick(10)
    const header = k.all('button').find((b) => /What each level looks like/.test(b.textContent ?? ''))
    assert.ok(header, 'the section header exists')
    await k.click(header)
    await k.tick(5)
    return { k, sent }
  }

  it('saves the typed text on its level with the other four rows and the stored signs', async () => {
    const { k, sent } = await mountForm(HELD)
    await typeInto(k, '[data-testid="level-input-3"]', 'Works alone.')
    await k.click(k.withText('Save changes')!)
    await k.tick(10)
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].levels, [
      { level: 1, descriptor: '', indicators: '' },
      { level: 2, descriptor: 'Handles routine work alone.', indicators: 'Asks when it is new' },
      { level: 3, descriptor: 'Works alone.', indicators: '' },
      { level: 4, descriptor: '', indicators: '' },
      { level: 5, descriptor: '', indicators: '' },
    ])
  })

  it('refuses 501 characters before anything is sent, opens the section on the box, and says which level', async () => {
    const { k, sent } = await mountForm(levelsOf())
    await typeInto(k, '[data-testid="level-input-4"]', 'y'.repeat(501))
    await k.click(k.withText('Save changes')!)
    await k.tick(10)
    assert.equal(sent.length, 0, 'nothing was sent')
    assert.match(k.bodyText(), /Level 4: the description is 501 characters and the limit is 500\./)
  })
})

describe('the line under a rating control', () => {
  const item = (rating: number | null) => ({
    kasba_item_id: 77, kasba_type: 'skill', item_label: 'Plans the work', weight: 1, competency_id: 12, competency_name: 'Delivery', required_proficiency: 3, is_mandatory: true, rating, rated_at: null, source: 'self',
  })

  async function mountRow(rating: number | null, levelTexts: Record<number, string> | null, showLine: boolean) {
    const k = await kit()
    const { RatingRow } = await import('../../components/domain/competency/cm-self-rating-panel')
    await k.render(k.h(RatingRow, { item: item(rating), busy: false, names: WORDS, levelTexts, showLine, onRate: () => {}, onClear: () => {} }))
    await k.tick(5)
    return k
  }

  it('prints "Level 3 - Applied Expertise: ..." under the row for the rated level', async () => {
    const k = await mountRow(3, { 3: 'Works alone and teaches the people around them.' }, true)
    assert.equal(text(k, 'rating-level-line-77'), 'Level 3 - Applied Expertise: Works alone and teaches the people around them.')
  })

  it('and puts what each level looks like in the hover text, so it can be read before choosing', async () => {
    const k = await mountRow(null, { 4: 'The person others ask.' }, true)
    const four = k.all('button').find((b) => b.getAttribute('aria-label')?.includes('4 out of 5'))
    assert.equal(four?.getAttribute('title'), '4 · Advanced Practice - The person others ask.')
    const one = k.all('button').find((b) => b.getAttribute('aria-label')?.includes('1 out of 5'))
    assert.equal(one?.getAttribute('title'), '1 · Awareness', 'a level with no description is exactly as before')
  })

  it('prints nothing for a rating whose level has no description, for an unrated item, for a competency with none, and when the panel says not to', async () => {
    assert.equal((await mountRow(2, { 3: 'Only level 3 is described.' }, true)).one('[data-testid="rating-level-line-77"]'), null)
    await disposeAll()
    assert.equal((await mountRow(null, { 3: 'Text' }, true)).one('[data-testid="rating-level-line-77"]'), null)
    await disposeAll()
    assert.equal((await mountRow(3, null, true)).one('[data-testid="rating-level-line-77"]'), null)
    await disposeAll()
    assert.equal((await mountRow(3, { 3: 'Text' }, false)).one('[data-testid="rating-level-line-77"]'), null)
  })
})

describe('the screens really use it (a wiring read)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', '..', p), 'utf8').replace(/\r\n/g, '\n')

  it('the self-rating panel asks once for all its competencies and prints the line once per level', () => {
    const src = read('components/domain/competency/cm-self-rating-panel.tsx')
    assert.match(src, /useLevelDescriptions\(\(competencies \?\? \[\]\)\.map\(/)
    assert.match(src, /linesToPrint\(own\.map\(\(item\) => item\.rating\), levelTexts\)/)
    assert.match(src, /showLine=\{index in lines\}/)
    assert.equal((src.match(/useLevelDescriptions\(/g) ?? []).length, 1, 'one read, never one per row')
  })

  it('Role Requirements asks once for the whole list and prints the line for the required level', () => {
    const src = read('components/domain/competency/role-requirements-panel.tsx')
    assert.match(src, /useLevelDescriptions\(rows\.map\(\(r\) => r\.competency_id\)\)/)
    assert.match(src, /descriptionFor\(descriptions, r\.competency_id, r\.required_proficiency\)/)
    assert.match(src, /<LevelDescriptionLine level=\{r\.required_proficiency\}/)
    assert.equal((src.match(/useLevelDescriptions\(/g) ?? []).length, 1)
  })

  it('the library drawer\'s Proficiency tab is the authoring section, editable only for HR and admin', () => {
    const src = read('components/domain/competency/cm-competency-library.tsx')
    assert.match(src, /<ProficiencyTab competencyId=\{selectedItem\.id\} \/>/)
    assert.match(src, /canEdit=\{isHrAdmin\(user\?\.role\)\}/)
    assert.match(src, /<CompetencyLevelsSection/)
  })

  it('the Employee Profile marks the level a person HAS REACHED as "now", never the nearest one', () => {
    const src = read('components/domain/organization/edit-employee/competencies/level-descriptors.tsx')
    assert.match(src, /const at = levelBand\(row\.measured_level\)/)
    assert.doesNotMatch(src, /Math\.round\(row\.measured_level\)/)
  })
})
