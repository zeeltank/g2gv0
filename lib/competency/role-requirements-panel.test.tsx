import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * ROLE REQUIREMENTS, REAL, FOR A READER AND FOR A WRITER (UI-3, 7 Dec 2026; owner decisions 3 and 6).
 *
 * The real panel is rendered with only the service calls replaced by fakes in the shape the back end sends. `POST` and `DELETE /competency/role-map` are `profile:admin,hr`, so a person who is not
 * one of those roles is shown the list as words, with no Add, no Save, no level or tick box to change and no remove button. For a writer: removing a SAVED requirement asks first (it is deleted
 * from the role when the list is saved), the last one asks too (it is deleted straight away), Cancel changes nothing and only the destructive button removes; one that was added a moment ago and
 * never saved just goes. The save notice says "1 requirement saved" in the singular.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

type Kit = Awaited<ReturnType<typeof kit>>
const ROWS = [
  { id: 41, competency_id: 11, competency_name: 'Data literacy', competency_code: 'DL', required_proficiency: 3, is_mandatory: true },
  { id: 42, competency_id: 12, competency_name: 'Storytelling', competency_code: 'ST', required_proficiency: 4, is_mandatory: false },
]
const NEEDS = { scope: 'role', subject: { id: 10, name: 'Analyst', context: null }, state: 'empty', levels: false, requirements: [], groups: [], counts: { requirements: 0, items: 0, unresolved: 0 } }

async function mountPanel(role: string, rows = ROWS) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { competencyLibrariesService } = await import('../../services/competency')
  const { competencyDefinitionsService } = await import('../../services/competency/definitions')
  const { roleRequirementsService } = await import('../../services/competency/role-requirements')
  const { roleNeedsService } = await import('../../services/competency/role-needs')
  const { competencyLevelsService } = await import('../../services/competency/competency-levels')
  const { competencyStudioService } = await import('../../services/competency/studio')
  const { RoleRequirementsPanel } = await import('../../components/domain/competency/role-requirements-panel')

  const calls = { saved: [] as unknown[], removed: [] as number[] }
  mock.method(competencyLibrariesService, 'meta', (async () => ({ status: 1, data: { jobroles_by_department: { Data: [{ id: 10, jobrole: 'Analyst' }] } } })) as never)
  mock.method(competencyDefinitionsService, 'list', (async () => ({ status: 1, data: [{ id: 11, name: 'Data literacy' }, { id: 12, name: 'Storytelling' }, { id: 13, name: 'Modelling' }] })) as never)
  mock.method(roleRequirementsService, 'list', (async () => ({ status: 1, data: rows })) as never)
  mock.method(roleRequirementsService, 'save', (async (_c: unknown, _id: number, items: unknown[]) => { calls.saved.push(items); return { status: 1, message: 'ok', data: { jobrole_id: 10, written: items.length, removed: 0 } } }) as never)
  mock.method(roleRequirementsService, 'remove', (async (_c: unknown, id: number) => { calls.removed.push(id); return { status: 1, message: 'ok' } }) as never)
  mock.method(roleNeedsService, 'forRole', (async () => ({ status: 1, data: NEEDS })) as never)
  mock.method(competencyLevelsService, 'descriptions', (async () => ({ status: 1, data: { descriptions: [] } })) as never)
  mock.method(competencyStudioService, 'getProficiencyScale', (async () => ({ status: 1, data: { levels: [] } })) as never)

  await k.render(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(RoleRequirementsPanel, { initialRoleId: 10 })))
  await k.tick(120)
  return { k, calls }
}

const names = (k: Kit) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').replace(/\s+/g, ' ').trim())
const alertDialog = (k: Kit) => k.one('[role="alertdialog"]')

describe('a person who may only read', () => {
  it('sees what the role requires as words, and no control that writes', async () => {
    const { k } = await mountPanel('employee')
    const text = k.bodyText()
    assert.match(text, /Data literacy/)
    assert.match(text, /Storytelling/)
    assert.match(k.one('[data-testid="requirement-level-11"]')?.textContent ?? '', /^3 · /, 'the required level is written out')
    assert.match(text, /Mandatory/, 'and the mandatory one says so')

    const all = names(k)
    assert.ok(!all.includes('Save requirements'), 'no Save')
    assert.ok(!all.includes('Add'), 'no Add')
    assert.ok(!all.some((n) => n.startsWith('Remove ')), 'no remove button')
    assert.equal(k.all('input[type="checkbox"]').length, 0, 'no tick box to change')
    assert.ok(!k.one('[aria-label="Required level for Data literacy"]'), 'no level list to change')
    assert.ok(!/Saving replaces this role/.test(text), 'and no warning about saving')
  })
})

describe('a writer', () => {
  it('is drawn Add, Save, the level lists, the tick boxes and a remove button on each row', async () => {
    const { k } = await mountPanel('hr_manager')
    const all = names(k)
    assert.ok(all.includes('Save requirements'))
    assert.ok(all.includes('Add'))
    assert.ok(all.includes('Remove Data literacy') && all.includes('Remove Storytelling'))
    assert.ok(k.one('input[aria-label="Mandatory: Data literacy"]'), 'the tick box has a name')
    assert.ok(k.one('button[role="combobox"][aria-label="Job role"]') && k.one('button[role="combobox"][aria-label="Add a competency"]'), 'the two pickers have names')
  })

  it('removing a saved requirement asks first; Cancel keeps the row; the red button removes it from the list but deletes nothing until Save', async () => {
    const { k, calls } = await mountPanel('hr_manager')
    await k.click(k.one('button[aria-label="Remove Storytelling"]')!)
    await k.tick(60)

    assert.ok(alertDialog(k), 'the question is on the page')
    assert.match(alertDialog(k)!.textContent ?? '', /Remove “Storytelling” from this role\?/)
    assert.match(alertDialog(k)!.textContent ?? '', /deleted from the role when you save/)
    assert.equal((k.w.document.activeElement as HTMLElement | null)?.textContent?.trim(), 'Cancel', 'the Cancel button holds the focus')
    assert.ok(k.bodyText().includes('Storytelling'))

    await k.click(k.withText('Cancel', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.ok(k.one('button[aria-label="Remove Storytelling"]'), 'Cancel keeps the row')
    assert.deepEqual(calls.removed, [])

    await k.click(k.one('button[aria-label="Remove Storytelling"]')!)
    await k.tick(60)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.ok(!k.one('button[aria-label="Remove Storytelling"]'), 'the row is off the list')
    assert.deepEqual(calls.removed, [], 'and nothing was deleted on the server: that happens when the list is saved')
    assert.deepEqual(calls.saved, [])
  })

  it('the last saved requirement asks too, says it is deleted straight away, and only then calls the delete', async () => {
    const { k, calls } = await mountPanel('administrator', [ROWS[0]])
    await k.click(k.one('button[aria-label="Remove Data literacy"]')!)
    await k.tick(60)
    assert.match(alertDialog(k)?.textContent ?? '', /only requirement on this role, so it is deleted straight away/)
    assert.deepEqual(calls.removed, [], 'asking deletes nothing')
    await k.click(k.withText('Cancel', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(calls.removed, [], 'Cancel deletes nothing')

    await k.click(k.one('button[aria-label="Remove Data literacy"]')!)
    await k.tick(60)
    await k.click(k.withText('Remove', '[role="alertdialog"] button')!)
    await k.tick(80)
    assert.deepEqual(calls.removed, [41], 'the destructive button deletes exactly that requirement')
  })

  it('a requirement that was only just added goes without a question, and a save of one row says "1 requirement saved"', async () => {
    const { k, calls } = await mountPanel('hr_manager', [ROWS[0]])
    const add = k.one('button[role="combobox"][aria-label="Add a competency"]') as HTMLElement | null
    assert.ok(add, 'the Add a competency picker is there')
    await k.click(add!)
    await k.tick(20)
    const option = k.all('[role="option"]').find((o) => (o.textContent ?? '').trim() === 'Modelling')
    assert.ok(option, 'Modelling is offered')
    await k.act(async () => { option!.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(20)
    await k.click(k.withText('Add')!)
    await k.tick(40)
    assert.ok(k.one('button[aria-label="Remove Modelling"]'), 'the new row is on the list')

    await k.click(k.one('button[aria-label="Remove Modelling"]')!)
    await k.tick(60)
    assert.ok(!alertDialog(k), 'no question for a row that was never saved')
    assert.ok(!k.one('button[aria-label="Remove Modelling"]'), 'it is gone')

    await k.click(k.withText('Save requirements')!)
    await k.tick(120)
    assert.equal(calls.saved.length, 1)
    assert.equal(k.one('[data-testid="requirements-notice"]')?.textContent, '1 requirement saved.')
    assert.equal(k.one('[data-testid="requirements-notice"]')?.getAttribute('role'), 'status', 'announced')
  })
})
