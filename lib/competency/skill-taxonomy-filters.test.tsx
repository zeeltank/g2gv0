import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * THE SKILL TAB HAS NO PROFICIENCY LEVEL FILTER (10 Dec 2026; owner: "why is the Proficiency Level filter still displayed - skills are KASBA components now?").
 *
 * A skill is one of the five KASBA kinds. Its proficiency level is no longer a field the Skill form shows (library-config hides it unless a row already holds one), so a filter on it found
 * rows by a value nobody can set from this screen. The control, its option list and the proficiency_level parameter it put on GET /competency/library/skills are gone from the Skill tab; the
 * back end still accepts the parameter and the service type still allows it (an old bookmark or another caller is not broken), they are just no longer sent from here.
 *
 * This mounts the real Skill tab (LibraryTab with the Skill config), swaps only the two service calls it makes to load (the list and the taxonomy), and reads what the page shows and what it asked
 * for. The meta carries proficiency levels 1 to 5 on purpose: that is exactly what made the old control offer "Level 1" to "Level 5".
 */

afterEach(disposeAll)

const META = {
  departments: ['Engineering', 'Sales'], sub_departments: [], micro_categories: [], industries: [], jobroles_by_department: {},
  related_skills: [], job_titles: [], learning_resources: [], proficiency_levels: ['1', '2', '3', '4', '5'], invisible_types: [], task_types: [], counts: {},
} as never

const TREE = {
  type: 'skill', has_sub_level: true, has_micro_level: true,
  categories: [{ category: 'Digital & Data Skills', total: 2, sub_categories: [{ name: 'Data analytics', total: 2, micro_categories: [{ name: 'Governance and Compliance', total: 2 }] }] }],
}

const ROWS = [
  { id: 2992, sub_institute_id: 6, title: 'Demand Analysis', category: 'Digital & Data Skills', sub_category: 'Data analytics', proficiency_level: '3', approve_status: 'Approved', status: 'Active' },
  { id: 2993, sub_institute_id: 6, title: 'Forecasting', category: 'Digital & Data Skills', sub_category: 'Data analytics', proficiency_level: '2', approve_status: 'Pending', status: 'Active' },
]

async function mount() {
  /* eslint-disable @typescript-eslint/no-require-imports */
  // `require`, not `import()`: the tab reads the auth context and the service through the same loader as the test does (see library-form-skill.test.tsx).
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { competencyLibrariesService } = require('../../services/competency') as typeof import('../../services/competency')
  /* eslint-enable @typescript-eslint/no-require-imports */
  const k = await kit()
  const { LibraryTab } = await import('../../components/domain/competency/libraries/library-tab')
  const { SKILL_LIBRARY_CONFIG } = await import('../../components/domain/competency/libraries/library-config')

  const requests: Array<{ tab: string; params: Record<string, unknown> }> = []
  const original = { list: competencyLibrariesService.list, taxonomy: competencyLibrariesService.taxonomy }
  const service = competencyLibrariesService as unknown as Record<string, unknown>
  service.list = async (_context: unknown, tab: string, params: Record<string, unknown>) => {
    requests.push({ tab, params: { ...params } })
    return { status: 1, data: ROWS, pagination: { page: 1, per_page: 25, total: ROWS.length, last_page: 1 } }
  }
  service.taxonomy = async () => ({ status: 1, data: TREE })
  const restore = () => { service.list = original.list; service.taxonomy = original.taxonomy }

  try {
    await k.render(k.h(AuthContext.Provider, { value: { user: null } as never }, k.h(LibraryTab, { config: SKILL_LIBRARY_CONFIG, meta: META, active: true })))
    await k.tick(60)
  } catch (error) {
    restore()
    throw error
  }

  /** The names of the page's dropdowns (they are buttons or comboboxes named by aria-label). */
  const controls = () => k.all('[aria-label]').map((el) => el.getAttribute('aria-label') ?? '')
  const nameOf = (re: RegExp) => controls().filter((label) => re.test(label))
  /** Opens a dropdown by its name and picks an option the way a person does (the project's Select commits on pointerdown). */
  const pick = async (dropdown: string, optionText: string) => {
    const trigger = k.one(`button[role="combobox"][aria-label="${dropdown}"]`)
    assert.ok(trigger, `the "${dropdown}" dropdown`)
    await k.click(trigger)
    await k.tick(20)
    const option = k.all('[role="option"]').find((o) => (o.textContent ?? '').trim() === optionText)
    assert.ok(option, `an "${optionText}" option`)
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(60)
  }
  return { k, requests, restore, controls, nameOf, pick }
}

describe('the Skill tab filters', () => {
  it('offers Category, Sub Category, Department, Job Role and Status - and no proficiency level filter', async () => {
    const { k, restore, controls, nameOf, requests } = await mount()
    try {
      assert.ok(requests.length >= 1, 'the tab loaded its list')
      for (const label of ['Category', 'Sub Category', 'Department', 'Job Role', 'Status', 'Sort by']) assert.ok(controls().includes(label), `the "${label}" filter is still there`)
      assert.deepEqual(nameOf(/proficien/i), [], 'no control is named for proficiency')
      assert.ok(!/All Proficiency/i.test(k.bodyText()), 'no "All Proficiency" option on the page')
      assert.ok(!/Level [1-5]\b/.test(k.bodyText()), 'no "Level N" option from the meta list on the page')
    } finally { restore() }
  })

  it('asks the server for the list with no proficiency_level parameter, on load and after another filter changes', async () => {
    const { restore, requests, pick } = await mount()
    try {
      assert.ok(requests.length >= 1)
      for (const request of requests) assert.ok(!('proficiency_level' in request.params), `no proficiency_level in ${JSON.stringify(request.params)}`)
      assert.equal(requests[0].tab, 'skill')

      // Change a filter that still exists (Status) and look at the next request: it carries approve_status and still no proficiency_level.
      const before = requests.length
      await pick('Status', 'Pending')
      const after = requests.slice(before)
      assert.ok(after.length >= 1, 'changing Status asked the server again')
      assert.equal(after[after.length - 1].params.approve_status, 'Pending')
      for (const request of after) assert.ok(!('proficiency_level' in request.params))
    } finally { restore() }
  })

  it('counts the remaining filters: Clear all appears for one that is set, resets it, and is gone again', async () => {
    const { k, restore, requests, pick } = await mount()
    try {
      const clearAll = () => k.all('button').find((b) => b.textContent?.trim() === 'Clear all')
      assert.ok(!clearAll(), 'nothing is filtered yet')

      await pick('Status', 'Approved')
      assert.ok(clearAll(), 'Clear all appears once Status is set')
      assert.equal(requests[requests.length - 1].params.approve_status, 'Approved')

      await k.click(clearAll()!)
      await k.tick(60)
      assert.ok(!clearAll(), 'Clear all is gone again')
      assert.ok(!('approve_status' in requests[requests.length - 1].params), 'the reset request carries no filter')
      assert.ok(!('proficiency_level' in requests[requests.length - 1].params))
    } finally { restore() }
  })
})

describe('the Skill tab Categories button', () => {
  it('opens the Skill categories drawer with the three level tree and gives focus back to the button when it closes', async () => {
    const { k, restore } = await mount()
    try {
      const button = k.all('button').find((b) => b.textContent?.trim() === 'Categories')
      assert.ok(button, 'a Categories button on the Skill tab')
      button.focus()
      await k.click(button)
      await k.tick(60)
      assert.match(k.bodyText(), /Skill categories/)

      const expand = k.all('button').find((b) => b.getAttribute('aria-label') === 'Expand Digital & Data Skills')
      assert.ok(expand, 'level 1 is there')
      await k.click(expand)
      await k.tick(10)
      const arrow = k.all('button').find((b) => b.getAttribute('aria-label') === 'Show 1 micro category under Data analytics')
      assert.ok(arrow, 'level 2 carries the arrow for its third level')
      await k.click(arrow)
      await k.tick(10)
      assert.match(k.one('ul[aria-label="Third level under Data analytics"]')?.textContent ?? '', /Governance and Compliance/)

      await k.click(k.withText('Done')!)
      await k.tick(80)
      assert.ok(!k.bodyText().includes('Skill categories'), 'the drawer closed')
      // Compared as a boolean with a plain-words message: a failing assert.equal on two DOM nodes tries to print both and runs the process out of memory.
      const active = k.w.document.activeElement
      assert.ok(active === button, `focus went back to the Categories button, not to ${active?.tagName} "${(active?.textContent ?? '').trim().slice(0, 30)}"`)
    } finally { restore() }
  })
})
