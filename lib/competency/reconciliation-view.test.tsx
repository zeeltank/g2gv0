import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type {
  Reconciliation, ReconciliationMeta, ReconNoFramework, ReconNotApplied, ReconOrphanTarget, ReconContradicts,
} from '../../services/competency/studio'

/**
 * Reconciliation, rendered for real and clicked (QF16, owner point 17).
 *
 * What these pin down is what was wrong on screen: every list was silently cut at 50 rows (tenant 7: 50 of 2,251) and only the last list said so, no row led anywhere, and the
 * "no framework" list told people to do something that does not clear it. The tenant-6 data is the real shape from dev on 5 Dec (0 / 17 / 0 / 11); the 2,251 is tenant 7's real count.
 */

afterEach(disposeAll)

const notApplied = (n: number): ReconNotApplied[] => Array.from({ length: n }, (_, i) => ({
  framework_id: 1, framework_name: 'F', jobrole_id: 1000 + i, jobrole: `Role ${i}`, competency_id: 5000 + i, competency_name: `Competency ${i}`, framework_target: 3,
}))
const contradicts = (n: number): ReconContradicts[] => notApplied(n).map((r, i) => ({ ...r, role_target: 2 + (i % 2) }))
const noFramework = (n: number): ReconNoFramework[] => Array.from({ length: n }, (_, i) => ({
  jobrole_id: 4326 + i, jobrole: `Support Engineer ${i}`, competency_id: 423 + i, competency_name: `Systems and Network Monitoring ${i}`, role_target: 3,
}))
const orphans = (n: number, missing = true): ReconOrphanTarget[] => Array.from({ length: n }, (_, i) => ({
  framework_id: 348, framework_name: 'Software Engineering Framework (Full Stack)', competency_id: 441 + i, competency_name: missing ? null : `Competency ${i}`,
  competency_filed_under: missing ? null : 349, competency_missing: missing,
}))

const data = (over: Partial<Reconciliation> = {}): Reconciliation => ({ not_applied: [], no_framework: [], contradicts: [], orphan_targets: [], ...over })
const metaOf = (d: Reconciliation): ReconciliationMeta => ({
  not_applied: d.not_applied.length, no_framework: d.no_framework.length, contradicts: d.contradicts.length, orphan_targets: d.orphan_targets.length,
  clean: d.not_applied.length + d.no_framework.length + d.contradicts.length + d.orphan_targets.length === 0,
})

async function mount(d: Reconciliation | null, over: { loading?: boolean; error?: string | null } = {}) {
  const k = await kit()
  const { CmReconciliationView } = await import('../../components/domain/competency/cm-reconciliation-view')
  const roles: number[] = []
  const flags = { retried: 0, library: 0 }
  await k.render(k.h(CmReconciliationView, {
    loading: over.loading ?? false,
    error: over.error ?? null,
    onRetry: () => { flags.retried++ },
    data: d,
    meta: d ? metaOf(d) : null,
    onOpenRoleRequirements: (id: number) => { roles.push(id) },
    onOpenCompetencyLibrary: () => { flags.library++ },
  }))
  return { k, roles, flags }
}

const text = (k: Awaited<ReturnType<typeof kit>>, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
const rowsIn = (k: Awaited<ReturnType<typeof kit>>, id: string) => k.all(`[data-testid="${id}"] .rounded-lg.border`).length

describe('reconciliation - the real tenant 6 shape (0 / 17 / 0 / 11)', () => {
  it('shows the four counts and only the two lists that have rows', async () => {
    const { k } = await mount(data({ no_framework: noFramework(17), orphan_targets: orphans(11) }))
    const t = k.bodyText()
    assert.match(t, /0Missing from the role/)
    assert.match(t, /17No framework/)
    assert.match(t, /0Different level/)
    assert.match(t, /11Unclaimed targets/)
    assert.equal(k.one('[data-testid="recon-no_framework"]') !== null, true)
    assert.equal(k.one('[data-testid="recon-orphan_targets"]') !== null, true)
    assert.equal(k.one('[data-testid="recon-not_applied"]'), null)
    assert.equal(k.one('[data-testid="recon-contradicts"]'), null)
    assert.equal(rowsIn(k, 'recon-no_framework'), 17)
    assert.equal(rowsIn(k, 'recon-orphan_targets'), 11)
  })

  it('"No framework" is honest that no screen can clear it, and no longer says to file the competency under a framework', async () => {
    const { k } = await mount(data({ no_framework: noFramework(17) }))
    const clear = text(k, 'recon-no_framework-clear')
    assert.match(clear, /cannot be cleared from a screen yet/)
    assert.match(clear, /no screen adds a competency to a framework's targets/)
    assert.doesNotMatch(k.bodyText(), /File the competency under a framework, or accept it as role-specific/)
  })

  it('"Orphan targets" says what clears a row (the Library) and what cannot be done from a screen, and offers the Library', async () => {
    const { k, flags } = await mount(data({ orphan_targets: orphans(11) }))
    const clear = text(k, 'recon-orphan_targets-clear')
    assert.match(clear, /open the competency in the Competency Library and file it under the framework named here/)
    assert.match(clear, /cannot be removed from a screen yet/)
    const open = k.withText('Open competency library')
    assert.ok(open, 'the section offers the Competency Library')
    await k.click(open!)
    assert.equal(flags.library, 1)
  })

  it('every "no framework" row has a button that opens THAT role in Role Requirements', async () => {
    const { k, roles } = await mount(data({ no_framework: noFramework(17) }))
    const buttons = k.all('button').filter((b) => b.textContent?.trim() === 'Open role requirements')
    assert.equal(buttons.length, 17)
    await k.click(buttons[0])
    await k.click(buttons[16])
    assert.deepEqual(roles, [4326, 4326 + 16])
    assert.equal(buttons[3].getAttribute('aria-label'), 'Open role requirements for Support Engineer 3')
  })

  it('a list of 17 or 11 rows has no "Showing x of y" line and no "Show more" button', async () => {
    const { k } = await mount(data({ no_framework: noFramework(17), orphan_targets: orphans(11) }))
    assert.equal(k.one('[data-testid="recon-no_framework-count"]'), null)
    assert.equal(k.all('button').filter((b) => /^Show \d+ more$/.test(b.textContent?.trim() ?? '')).length, 0)
  })
})

describe('reconciliation - the 50-row cap is said out loud (tenant 7 has 2,251)', () => {
  it('2,251 rows: shows 50 and says "Showing 50 of 2,251"', async () => {
    const { k } = await mount(data({ not_applied: notApplied(2251) }))
    assert.equal(rowsIn(k, 'recon-not_applied'), 50)
    assert.equal(text(k, 'recon-not_applied-count'), 'Showing 50 of 2,251')
    assert.match(k.bodyText(), /2,251Missing from the role/, 'the tile carries the full count too')
    assert.ok(k.withText('Show 50 more'))
  })

  it('"Show 50 more" shows 100, then the last page says exactly how many are left, then "Showing all"', async () => {
    const { k } = await mount(data({ not_applied: notApplied(120) }))
    assert.equal(rowsIn(k, 'recon-not_applied'), 50)
    await k.click(k.withText('Show 50 more')!)
    assert.equal(rowsIn(k, 'recon-not_applied'), 100)
    assert.equal(text(k, 'recon-not_applied-count'), 'Showing 100 of 120')
    assert.ok(k.withText('Show 20 more'), 'the last page offers only the 20 that are left')
    await k.click(k.withText('Show 20 more')!)
    assert.equal(rowsIn(k, 'recon-not_applied'), 120)
    assert.equal(text(k, 'recon-not_applied-count'), 'Showing all 120')
    assert.equal(k.all('button').filter((b) => /^Show \d+ more$/.test(b.textContent?.trim() ?? '')).length, 0)
  })

  it('each list pages on its own', async () => {
    const { k } = await mount(data({ not_applied: notApplied(120), contradicts: contradicts(60) }))
    await k.click(k.all('[data-testid="recon-not_applied"] button').find((b) => /^Show 50 more$/.test(b.textContent?.trim() ?? ''))!)
    assert.equal(rowsIn(k, 'recon-not_applied'), 100)
    assert.equal(rowsIn(k, 'recon-contradicts'), 50, 'the other list did not move')
    assert.equal(text(k, 'recon-contradicts-count'), 'Showing 50 of 60')
  })

  it('"not applied" and "contradicts" rows lead to Role Requirements and say how to clear them', async () => {
    const { k, roles } = await mount(data({ not_applied: notApplied(3), contradicts: contradicts(2) }))
    assert.match(text(k, 'recon-not_applied-clear'), /open the role's requirements and add the competency/)
    assert.match(text(k, 'recon-contradicts-clear'), /A deliberate override stays listed/)
    const buttons = k.all('button').filter((b) => b.textContent?.trim() === 'Open role requirements')
    assert.equal(buttons.length, 5)
    await k.click(buttons[0])
    await k.click(buttons[4])
    assert.deepEqual(roles, [1000, 1001])
  })
})

describe('reconciliation - the other states', () => {
  it('clean: "Frameworks and roles agree"', async () => {
    const { k } = await mount(data())
    assert.match(k.bodyText(), /Frameworks and roles agree/)
  })

  it('error: the message and a Retry that calls back', async () => {
    const { k, flags } = await mount(null, { error: 'Network down' })
    assert.match(k.bodyText(), /Couldn't load the mismatches/)
    assert.doesNotMatch(k.bodyText(), /reconciliation/i, 'no database word on a screen a person reads')
    assert.match(k.bodyText(), /Network down/)
    await k.click(k.withText('Retry')!)
    assert.equal(flags.retried, 1)
  })

  it('loading shows placeholders and no counts', async () => {
    const { k } = await mount(null, { loading: true })
    assert.doesNotMatch(k.bodyText(), /Missing from the role|Unclaimed targets/)
  })
})
