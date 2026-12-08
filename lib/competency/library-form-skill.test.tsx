import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { LibraryPayload, LibraryRow } from '../../services/competency/libraries'

/**
 * The Skill form after FO5 (5 Dec 2026, decision DEC1: a Skill is one of the five KASBA kinds): a name, a category and a description - nothing else.
 *
 * The competency-type fields it used to show (proficiency, assessment method, learning resources, certifications, performance metrics, SME contacts, SOP link, job titles, task list ...) are hidden,
 * never deleted: they stay in the table, the API, the detail card and the export. What must never happen is a save from the trimmed form blanking them, and the form is the first of two guards
 * (the server is the second: SkillUpdateKeepsHiddenFieldsTest). It sends only what it shows AND the person changed.
 *
 * The row is dev tenant 6, skill 2992 "Demand Analysis" (SELECT, 5 Dec) - 121 of that organisation's 129 skills carry text in these columns - with the stray trailing line break an import leaves in two of them.
 */

afterEach(disposeAll)

const ROW: LibraryRow = {
  id: 2992,
  sub_institute_id: 6,
  title: 'Demand Analysis',
  category: 'Digital & Data Skills',
  sub_category: 'Data analytics',
  micro_category: 'Business and Project Management',
  description: 'Estimating how much of a product people will want.\n',
  department: 'Development',
  sub_department: 'Backend',
  department_id: 7,
  status: 'Active',
  skill_status: 'High-demand',
  skill_code: 'ICT-ACE-3002-1.1-1',
  competency_type: 'Skill',
  skill_importance: 'High',
  proficiency_level: '3',
  related_skills: '["Market Research", "Data Analysis", "Forecasting"]',
  sub_skills: 'Data Collection, Statistical Analysis',
  learning_resources: 'Intro to demand planning',
  assesment_method: 'Written tests, Case study analysis',
  certification_qualifications: 'Certified Business Analysis Professional (CBAP)',
  legal_compliance_relevance: 'Must comply with the Competition Act, 2002',
  sop_practice_link: 'https://www.iiba.org/standards-and-resources/babok/',
  performance_metrics: 'Accuracy of forecasts, ROI on analysis',
  common_errors_tips: 'Inaccurate data sources',
  sme_contacts: 'Market Research Analyst',
  bussiness_links: 'https://en.wikipedia.org/wiki/Demand_analysis',
  custom_tags: '["Market Analysis", "Demand Forecasting"]',
  skill_flow: '1. Define the objective and scope of the analysis.\n',
  tasklist: 'Collect market data, Analyze consumer trends',
  experience_project: 'Conducting market analysis for a new product launch',
  approve_status: 'Approved',
}

const META = {
  departments: [], sub_departments: [], micro_categories: ['Business and Project Management'], industries: [], jobroles_by_department: {},
  related_skills: [], job_titles: [], learning_resources: [], proficiency_levels: [], invisible_types: [], task_types: [], counts: {},
} as never

async function open(initial: LibraryRow | null) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the form reads the auth context through the same loader (see matching-modal.test.tsx).
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  const { LibraryForm } = await import('../../components/domain/competency/libraries/library-form')
  const { SKILL_LIBRARY_CONFIG } = await import('../../components/domain/competency/libraries/library-config')

  const sent: LibraryPayload[] = []
  const form = k.h(LibraryForm, {
    config: SKILL_LIBRARY_CONFIG,
    initial,
    saving: false,
    categories: ['Digital & Data Skills', 'Leadership & Management Skills'],
    subCategoriesOf: (category: string) => (category === 'Digital & Data Skills' ? ['Data analytics', 'Cloud'] : []),
    meta: META,
    onSubmit: async (payload: LibraryPayload) => { sent.push(payload); return { ok: true, message: 'Saved.' } },
    onCancel: () => {},
    onSaved: () => {},
  })
  await k.render(k.h(AuthContext.Provider, { value: { user: null } as never }, k.h(Dialog, { open: true }, k.h(DialogContent, null, form))))
  await k.tick(30)

  const labels = () => k.all('label[for^="lib-"]').map((el) => (el.textContent ?? '').replace('*', '').trim())
  const type = async (selector: string, text: string) => {
    const input = k.one(selector) as HTMLInputElement | HTMLTextAreaElement
    const proto = input.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
    const set = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
    await k.act(async () => { set.call(input, text); input.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
  }
  return { k, sent, labels, type }
}

describe('the Skill form shows a name, a category and a description - and a save never carries what it does not show', () => {
  it('shows exactly Title, Category, Sub Category, Micro Category, Description and Status, and says where the other details went', async () => {
    const { k, labels } = await open(null)

    assert.deepEqual(labels(), ['Title', 'Category', 'Sub Category', 'Micro Category', 'Description', 'Status'])
    const text = k.bodyText()
    for (const hidden of ['Department', 'Skill Status', 'Skill Code', 'Competency Type', 'Importance', 'Proficiency Levels', 'Learning Resources', 'Assessment Method', 'Certifications',
      'Legal / Compliance Relevance', 'SOP / Practice Link', 'Performance Metrics', 'SME Contacts', 'Job Titles', 'Task List', 'Experience / Project', 'Related Skills', 'Custom Tags']) {
      assert.ok(!text.includes(hidden), `"${hidden}" is not offered`)
    }
    assert.ok(!text.includes('More details'), 'nothing is folded away behind a disclosure either')
    assert.match(text.replace(/\s+/g, ' '), /Other details recorded for a skill, such as its proficiency level, assessment method and learning resources, are not edited here\. They stay as they are and appear under Skill Details\./)
  })

  it('editing the real tenant-6 row and changing only the title sends the title and nothing else - not even the visible fields with stray whitespace, not one hidden column', async () => {
    const { k, sent, type } = await open(ROW)

    await type('#lib-title', 'Demand Analysis and Forecasting')
    await k.click(k.withText('Save Changes') as Element)
    await k.tick(10)

    assert.deepEqual(sent, [{ title: 'Demand Analysis and Forecasting' }])
  })

  it('a row the list sent without the hidden columns (an older backend) saves the same way', async () => {
    const { k, sent, type } = await open({ id: 2992, title: 'Demand Analysis', category: 'Digital & Data Skills', sub_category: 'Data analytics' })

    await type('#lib-description', 'Estimating demand.')
    await k.click(k.withText('Save Changes') as Element)
    await k.tick(10)

    assert.deepEqual(sent, [{ description: 'Estimating demand.' }])
  })
})
