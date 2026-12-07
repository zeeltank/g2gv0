import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { Reconciliation, ReconciliationMeta, ReconNoFramework, ReconNotApplied } from '../../services/competency/studio'

/**
 * Reconciliation after FO9 (7 Dec 2026), rendered for real and clicked: once the back end says the lists read the competency's own filing (`meta.source`), a "not applied" row that the framework
 * gave a default level for gets a button that opens the "Use for a role" dialog on THAT framework and role; a row with no default level gets none and says why; "no framework" rows say which kind
 * they are and how they clear (file the competency in the Competency Library). Against an older back end (no `meta.source`) nothing changes: the older sentences stay, because they were true there.
 */

afterEach(disposeAll)

const notApplied = (): ReconNotApplied[] => [
  { framework_id: 349, framework_name: 'Pre-Sales framework', jobrole_id: 7077, jobrole: 'Pre Sale Consultant', competency_id: 11, competency_name: 'Discovery', framework_target: 3 },
  { framework_id: 349, framework_name: 'Pre-Sales framework', jobrole_id: 7077, jobrole: 'Pre Sale Consultant', competency_id: 12, competency_name: 'Demonstration', framework_target: null },
]
const noFramework = (): ReconNoFramework[] => [
  { jobrole_id: 4326, jobrole: 'Support Engineer', competency_id: 21, competency_name: 'Monitoring', role_target: 3, reason: 'not_filed' },
  { jobrole_id: 4326, jobrole: 'Support Engineer', competency_id: 22, competency_name: null, role_target: 2, reason: 'competency_missing' },
  { jobrole_id: 4326, jobrole: 'Support Engineer', competency_id: 23, competency_name: 'Escalation', role_target: 2, reason: 'framework_missing' },
]

const data = (over: Partial<Reconciliation> = {}): Reconciliation => ({ not_applied: [], no_framework: [], contradicts: [], orphan_targets: [], ...over })
const metaOf = (d: Reconciliation, source?: string): ReconciliationMeta => ({
  not_applied: d.not_applied.length, no_framework: d.no_framework.length, contradicts: d.contradicts.length, orphan_targets: d.orphan_targets.length,
  clean: false, ...(source ? { source } : {}),
})

async function mount(d: Reconciliation, over: { source?: string; withAdopt?: boolean } = {}) {
  const k = await kit()
  const { CmReconciliationView } = await import('../../components/domain/competency/cm-reconciliation-view')
  const adopted: Array<[number, string, number]> = []
  const library = { opened: 0 }
  await k.render(k.h(CmReconciliationView, {
    loading: false,
    error: null,
    onRetry: () => {},
    data: d,
    meta: metaOf(d, over.source),
    onOpenRoleRequirements: () => {},
    onOpenCompetencyLibrary: () => { library.opened++ },
    ...(over.withAdopt === false ? {} : { onAdoptFramework: (f: number, n: string, r: number) => { adopted.push([f, n, r]) } }),
  }))
  const text = (id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
  return { k, adopted, library, text }
}

describe('reconciliation after FO9 - the fix button on "not applied"', () => {
  it('a row the framework gave a level for has a button that opens the dialog on that framework and role; a row with no level has none and says "No default level"', async () => {
    const { k, adopted, text } = await mount(data({ not_applied: notApplied() }), { source: 'competency.framework_id' })
    const buttons = k.all('button').filter((b) => b.textContent?.trim() === 'Use framework')
    assert.equal(buttons.length, 1, 'only the row with a default level')
    assert.equal(buttons[0].getAttribute('aria-label'), 'Use Pre-Sales framework for Pre Sale Consultant')
    await k.click(buttons[0])
    assert.deepEqual(adopted, [[349, 'Pre-Sales framework', 7077]])
    assert.match(k.bodyText(), /Framework L3/)
    assert.match(k.bodyText(), /No default level/)
    assert.match(text('recon-not_applied-clear'), /use the framework for that role/)
    assert.match(text('recon-not_applied-clear'), /No default level/)
  })

  it('without the action (an employee, or a back end with no adoption routes) there is no button and the older sentence stays', async () => {
    const { k, text } = await mount(data({ not_applied: notApplied() }), { source: 'competency.framework_id', withAdopt: false })
    assert.equal(k.all('button').filter((b) => b.textContent?.trim() === 'Use framework').length, 0)
    assert.match(text('recon-not_applied-clear'), /open the role's requirements and add the competency/)
    assert.doesNotMatch(text('recon-not_applied-clear'), /use the framework/)
  })

  it('against an older back end (no meta.source) there is no adopt button even if the action exists, and "No target" is the old word', async () => {
    const { k } = await mount(data({ not_applied: notApplied() }))
    assert.equal(k.all('button').filter((b) => b.textContent?.trim() === 'Use framework').length, 0)
    assert.match(k.bodyText(), /No target/)
    assert.doesNotMatch(k.bodyText(), /No default level/)
  })
})

describe('reconciliation after FO9 - "no framework" says which kind and how it clears', () => {
  it('names each reason, says to file the competency in the Library, and offers the Library', async () => {
    const { k, library, text } = await mount(data({ no_framework: noFramework() }), { source: 'competency.framework_id' })
    const t = text('recon-no_framework')
    assert.match(t, /Filed under no framework/)
    assert.match(t, /Competency missing/)
    assert.match(t, /Its framework is gone/)
    assert.match(text('recon-no_framework-clear'), /open the competency in the Competency Library and file it under a framework/)
    assert.doesNotMatch(text('recon-no_framework-clear'), /cannot be cleared from a screen yet/)
    await k.click(k.withText('Open competency library')!)
    assert.equal(library.opened, 1)
  })

  it('against an older back end the older, true-there sentence stays and the Library button is not added to this list', async () => {
    const { k, text } = await mount(data({ no_framework: noFramework() }))
    assert.match(text('recon-no_framework-clear'), /cannot be cleared from a screen yet/)
    assert.equal(k.all('button').filter((b) => b.textContent?.trim() === 'Open competency library').length, 0)
    assert.doesNotMatch(text('recon-no_framework'), /Filed under no framework/)
  })
})
