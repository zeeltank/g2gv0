import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { capabilityHeadline, profileCapabilityFor } from './profile-capability'
import type { CompetencyGap, CompetencyGapRow } from '../../services/competency/gap'

/**
 * QF8 - what the Employee Profile says about a person's required competencies. The shapes are the ones seen on the real screens (dev, tenant 6, 5 Dec):
 * user 63 has three requirements - Back-End Design 3.6, Secure Software Engineering 2.27 (a gap of 0.73), Software Configuration Management 3 - and user 42's role has none.
 */
const row = (name: string, state: CompetencyGapRow['state'], level: number | null, over: Partial<CompetencyGapRow> = {}): CompetencyGapRow => ({
  competency_id: 1, competency_name: name, competency_code: null, required_proficiency: 3, is_mandatory: true,
  measured_level: level, state, gap: state === 'gap' && level !== null ? Number((3 - level).toFixed(2)) : null, coverage: 1, ...over,
})
const gapOf = (rows: CompetencyGapRow[], mandatoryBelow: CompetencyGap['mandatory_below_required'] = []): CompetencyGap =>
  ({ user_id: 63, jobrole_id: 1, competencies: rows, mandatory_below_required: mandatoryBelow, coverage: { competencies_required: rows.length, competencies_unmeasured: 0 } }) as CompetencyGap

const milan = () => gapOf([
  row('Back-End Design and Development', 'met', 3.6),
  row('Secure Software Engineering', 'gap', 2.27),
  row('Software Configuration Management', 'met', 3),
])

describe('profileCapabilityFor', () => {
  it('user 63: two met, one below target; the gap is printed as "0.73 short", not as a signed number', () => {
    const cap = profileCapabilityFor({ status: 'ready', gap: milan() })
    assert.equal(cap.kind, 'ready')
    if (cap.kind !== 'ready') return
    assert.deepEqual([cap.total, cap.met, cap.below, cap.notRated], [3, 2, 1, 0])
    assert.deepEqual(cap.rows.map((r) => [r.name, r.currentText, r.statusLabel, r.gapText]), [
      ['Back-End Design and Development', '3.6', 'Met', '—'],
      ['Secure Software Engineering', '2.27', 'Below target', '0.73 short'],
      ['Software Configuration Management', '3', 'Met', '—'],
    ])
  })

  it('a requirement nobody has rated is "Not rated", never 0 and never met', () => {
    const cap = profileCapabilityFor({ status: 'ready', gap: gapOf([row('A', 'unmeasured', null, { coverage: 0 }), row('B', 'met', 4)]) })
    assert.equal(cap.kind, 'ready')
    if (cap.kind !== 'ready') return
    assert.deepEqual([cap.met, cap.below, cap.notRated], [1, 0, 1])
    assert.deepEqual([cap.rows[0].currentText, cap.rows[0].statusLabel, cap.rows[0].gapText, cap.rows[0].ratedPercent], ['Not rated', 'Not rated yet', '—', 0])
  })

  it('the sidebar shares are whole percents of the requirement COUNTS (user 63: 67 / 33 / 0)', () => {
    const cap = profileCapabilityFor({ status: 'ready', gap: milan() })
    assert.deepEqual(cap.kind === 'ready' && cap.shares, { met: 67, below: 33, notRated: 0 })
  })

  it('how much is rated is the server coverage as a whole percent', () => {
    const cap = profileCapabilityFor({ status: 'ready', gap: gapOf([row('A', 'met', 3, { coverage: 0.6667 })]) })
    assert.equal(cap.kind === 'ready' && cap.rows[0].ratedPercent, 67)
  })

  it('a role with no requirements says so (user 42) and is not "met"', () => {
    assert.deepEqual(profileCapabilityFor({ status: 'ready', gap: gapOf([]) }), { kind: 'no-requirements' })
    assert.deepEqual(profileCapabilityFor({ status: 'ready', gap: null }), { kind: 'no-requirements' })
  })

  it('the mandatory items below the level travel with the result, untouched', () => {
    const item = { competency_id: 2, competency_name: 'Secure Software Engineering', kasba_item_id: 9, kasba_type: 'skill', item_label: 'Reviewing code', rating: 2, required: 3 }
    const cap = profileCapabilityFor({ status: 'ready', gap: gapOf([row('Secure Software Engineering', 'gap', 2.27)], [item]) })
    assert.deepEqual(cap.kind === 'ready' && cap.mandatoryBelow, [item])
  })

  it('every non-ready state has its own kind and no numbers', () => {
    assert.deepEqual(profileCapabilityFor({ status: 'loading' }), { kind: 'loading' })
    assert.deepEqual(profileCapabilityFor({ status: 'no-role' }), { kind: 'no-role' })
    assert.deepEqual(profileCapabilityFor({ status: 'error' }), { kind: 'error', message: null })
    assert.deepEqual(profileCapabilityFor({ status: 'error', message: 'boom' }), { kind: 'error', message: 'boom' })
    assert.deepEqual(profileCapabilityFor({ status: 'gated', message: 'Gate X' }), { kind: 'gated', message: 'Gate X' })
  })
})

describe('capabilityHeadline', () => {
  it('user 63: "2 of 3" met, with the one below target named in the detail', () => {
    const h = capabilityHeadline(profileCapabilityFor({ status: 'ready', gap: milan() }))
    assert.deepEqual(h, { primary: '2 of 3', caption: 'required competencies met', detail: '1 below target', ringFraction: 2 / 3 })
  })

  it('below target and not-rated are both counted in the detail', () => {
    const h = capabilityHeadline(profileCapabilityFor({ status: 'ready', gap: gapOf([row('A', 'gap', 2), row('B', 'unmeasured', null), row('C', 'unmeasured', null), row('D', 'met', 3)]) }))
    assert.equal(h.primary, '1 of 4')
    assert.equal(h.detail, '1 below target · 2 not rated yet')
  })

  it('nothing met yet is "0 of 3" only when requirements exist and none is met', () => {
    const h = capabilityHeadline(profileCapabilityFor({ status: 'ready', gap: gapOf([row('A', 'gap', 1), row('B', 'unmeasured', null), row('C', 'gap', 2)]) }))
    assert.equal(h.primary, '0 of 3')
    assert.equal(h.ringFraction, 0)
  })

  it('no requirements, no role, loading, error and gated show a dash and a reason, never "0 of 0" or "met"', () => {
    for (const load of [
      { status: 'loading' }, { status: 'no-role' }, { status: 'error' }, { status: 'gated', message: 'x' }, { status: 'ready', gap: gapOf([]) },
    ] as const) {
      const h = capabilityHeadline(profileCapabilityFor(load))
      assert.equal(h.primary, '—')
      assert.equal(h.ringFraction, 0)
      assert.ok(h.caption.length > 0)
      assert.doesNotMatch(h.caption, /met\b/i)
    }
    assert.equal(capabilityHeadline(profileCapabilityFor({ status: 'ready', gap: gapOf([]) })).caption, 'No requirements defined for this role')
  })
})
