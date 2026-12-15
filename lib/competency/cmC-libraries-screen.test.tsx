import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it } from 'node:test'
import ts from 'typescript'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * ROLES, TASKS & SKILLS (menu 223; Track C, 15 Dec 2026).
 *
 * The screen was titled "Capability" and described "the five KASBA kinds"; its tab for mental models, frameworks and matrices was called "Invisible". What "Invisible" is, read in source
 * (LibraryController `invisible`, table `s_invisible_library`, `cloneInvisible`): a reference library of thinking tools - mental models, frameworks and matrices such as "Second-Order
 * Thinking", each with a purpose, when to use it, benefits, limitations and an example. Rows the platform supplies have no organisation (`sub_institute_id` null) and cannot be edited; "copy" makes the
 * organisation its own editable copy. People read it as "Thinking tools". The tab id (`invisible`), its service (`cloneInvisible`) and the `entry_type` key are unchanged.
 */

afterEach(disposeAll)

const META = {
  departments: [], sub_departments: [], micro_categories: [], industries: [], jobroles_by_department: {},
  related_skills: [], job_titles: [], learning_resources: [], proficiency_levels: [], invisible_types: [], task_types: [], counts: { jobrole: 8, skill: 12, invisible: 3 },
}

const ROWS = [{ id: 11, sub_institute_id: 6, jobrole: 'Staff Nurse', department: 'Nursing', jobrole_category: 'Clinical', status: 'Active', description: 'Cares for patients.' }]

async function mount(rows: unknown[] = []) {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { competencyLibrariesService } = require('../../services/competency') as typeof import('../../services/competency')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const k = await kit()
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { CmLibrariesTaxonomy } = await import('../../components/domain/competency/cm-libraries-taxonomy')

  const service = competencyLibrariesService as unknown as Record<string, unknown>
  const original = { list: service.list, meta: service.meta, taxonomy: service.taxonomy }
  service.meta = async () => ({ status: 1, data: META })
  service.list = async () => ({ status: 1, data: rows, pagination: { page: 1, per_page: 25, total: rows.length, last_page: 1 } })
  service.taxonomy = async () => ({ status: 1, data: { type: 'jobrole', has_sub_level: false, has_micro_level: false, categories: [] } })
  const restore = () => { Object.assign(service, original) }

  try {
    await k.render(k.h(AuthContext.Provider, { value: { user: null } as never }, k.h(CmLibrariesTaxonomy, null)))
    await k.tick(80)
  } catch (error) {
    restore()
    throw error
  }
  return { k, restore }
}

describe('Roles, Tasks & Skills - the page names itself by its menu name', () => {
  it('has one h1, the menu name, with one plain sentence under it that names no jargon', async () => {
    const { k, restore } = await mount()
    try {
      assert.equal(k.all('h1').length, 1)
      assert.equal(k.one('h1')?.textContent, 'Roles, Tasks & Skills')
      const subtitle = k.one('h1')?.nextElementSibling?.textContent ?? ''
      assert.equal(subtitle, 'Keep the job roles and their tasks, and the knowledge, abilities, skills, behaviours and attitudes that competencies are built from.')
      assert.equal(subtitle.split('. ').length, 1, 'one sentence')
      assert.doesNotMatch(subtitle, /KASBA|taxonomy|invisible|ontology|graph|neo4j/i)
    } finally { restore() }
  })

  it('the tabs are the same eight, in the same order, and the last one says what it is: Thinking tools, not "Invisible"', async () => {
    const { k, restore } = await mount()
    try {
      const tabs = k.all('[role="tablist"] [role="tab"]').map((t) => (t.textContent ?? '').replace(/\d[\d,]*$/, '').trim())
      assert.deepEqual(tabs, ['Skill', 'Job Role', 'Job Role Task', 'Knowledge', 'Ability', 'Attitude', 'Behaviour', 'Thinking tools'])
      assert.doesNotMatch(k.bodyText(), /Invisible/)
    } finally { restore() }
  })

  it('the tab strip keeps its counts, as quiet figures and not as pills', async () => {
    const { k, restore } = await mount()
    try {
      const job = k.all('[role="tab"]').find((t) => /^Job Role\d/.test((t.textContent ?? '').trim()))
      assert.ok(job, 'the Job Role tab carries its count')
      assert.equal(job?.querySelector('span')?.textContent, '8')
      assert.ok(!/rounded-full/.test(job?.querySelector('span')?.className ?? ''), 'a plain figure, not a pill')
    } finally { restore() }
  })

  it('the buttons that were worded in jargon say what they open: "Categories", not "Taxonomy"', async () => {
    const { k, restore } = await mount()
    try {
      const names = k.all('button').map((b) => (b.textContent ?? '').trim())
      assert.ok(names.includes('Categories'), 'a Categories button on the Job Role tab')
      assert.ok(!names.includes('Taxonomy'))
      assert.doesNotMatch(k.bodyText(), /taxonomy|KASBA|ontology/i)
    } finally { restore() }
  })
})

describe('Roles, Tasks & Skills - a keyboard reaches a record', () => {
  it('the name in each table row is a real button', async () => {
    const { k, restore } = await mount(ROWS)
    try {
      // The page opens on the shape view; the table is one press away.
      await k.click(k.one('button[aria-label="Table view"]')!)
      await k.tick(20)
      const open = k.all('tbody button').find((b) => (b.textContent ?? '').trim() === 'Staff Nurse')
      assert.ok(open, 'the row name is a button, not text a keyboard cannot reach')
      assert.equal(open.tagName, 'BUTTON')
    } finally { restore() }
  })
})

describe('Roles, Tasks & Skills - the words people read, in the source', () => {
  /** Every string literal and piece of JSX text of a file: what can reach a screen. Comments and identifiers are not in it. */
  function visibleText(file: string): string[] {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const found: string[] = []
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) found.push(node.text)
      ts.forEachChild(node, visit)
    }
    visit(sf)
    return found
  }

  const SCREEN_FILES = [
    'components/domain/competency/cm-libraries-taxonomy.tsx',
    'components/domain/competency/libraries/library-config.ts',
    'components/domain/competency/libraries/library-tab.tsx',
    'components/domain/competency/libraries/library-form.tsx',
    'components/domain/competency/libraries/library-detail-modal.tsx',
    'components/domain/competency/libraries/taxonomy-manager.tsx',
    'components/domain/competency/cm-competency-library.tsx',
    'components/domain/competency/competency-form.tsx',
    'components/domain/competency/competency-taxonomy-manager.tsx',
    'components/domain/competency/cm-skill-taxonomy.tsx',
    'components/domain/competency/cm-competency-composer.tsx',
    'components/domain/competency/cm-competency-definitions.tsx',
  ]

  for (const file of SCREEN_FILES) {
    it(`${file.split('/').pop()}: no KASBA, taxonomy, Invisible, ontology, graph or Neo4j in what a person reads`, () => {
      // The API field names (`entry_type`, `invisible_types`), routes and ids are strings too but are not words: they have no space, so they are skipped here, as in kasba-vocabulary.test.ts.
      const words = visibleText(file).filter((text) => /\s/.test(text.trim()))
      const bad = words.filter((text) => /\b(KASBA|taxonomy|ontology|neo4j|invisible)\b/i.test(text))
      assert.deepEqual(bad, [])
    })
  }
})
