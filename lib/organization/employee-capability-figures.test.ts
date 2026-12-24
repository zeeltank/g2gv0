import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { MAX_BARS, MAX_MONTHS, changesByMonth, kpisOf, levelBarsOf, levelBarsSummary, trendSummary } from '../../components/domain/organization/edit-employee/competencies/capability-figures'
import type { CompetencyGap } from '../../services/competency/gap'
import type { CapabilityChange } from '../../services/competency/capability-progress'

/** What the Capability tab counts and draws, with no screen: invented numbers only. Nothing is averaged; every figure is a count or a level exactly as the server sent it. */

const row = (id: number, name: string, over: Record<string, unknown> = {}) => ({
  competency_id: id, competency_name: name, competency_code: null, required_proficiency: 3, is_mandatory: false, measured_level: 3, state: 'met', gap: null, coverage: 1, ...over,
})

const gapOf = (rows: unknown[], over: Record<string, unknown> = {}) => ({ user_id: 7, jobrole_id: 5, competencies: rows, mandatory_below_required: [], coverage: { competencies_required: rows.length, competencies_unmeasured: 0 }, ...over }) as unknown as CompetencyGap

const change = (id: number, over: Partial<CapabilityChange>): CapabilityChange => ({
  id, kasba_item_id: id, kasba_type: 'skill', item_label: 'Item', competency_id: 1, competency_name: 'A', course_id: null, course_title: null, old_rating: 2, new_rating: 3, source: 'manual', source_ref_id: null,
  assessor_name: null, note: null, changed_at: '2026-12-10 09:00:00', ...over,
})

describe('the key figures', () => {
  const gap = gapOf([
    row(1, 'A'), row(2, 'B', { state: 'gap', measured_level: 2.8, gap: 0.2 }), row(3, 'C', { state: 'unmeasured', measured_level: null }), row(4, 'D', { state: 'gap', measured_level: 1, gap: 2 }),
    row(5, 'E', { state: 'stale' }),
  ], { mandatory_below_required: [{ competency_id: 4, competency_name: 'D', kasba_item_id: 1, kasba_type: 'knowledge', item_label: null, rating: 1, required: 3 }] })

  it('counts the competencies that have a level, meet the target and are below it, from the chips alone', () => {
    const [assessed, met, below, changes] = kpisOf(gap, [change(1, {}), change(2, {})], 'not available')
    assert.deepEqual([assessed.value, assessed.caption], ['4', 'of 5 competencies'], 'the unmeasured one is not counted; a stale reading still has a level')
    assert.deepEqual([met.value, met.caption], ['1', 'of 5 competencies'])
    assert.deepEqual([below.value, below.caption], ['2', '1 mandatory'], 'a short one and the mandatory one; a stale reading is neither met nor short')
    assert.deepEqual([changes.value, changes.ready], ['2', true])
  })

  it('says a count of one in the singular and none as none', () => {
    const [assessed, , below] = kpisOf(gapOf([row(1, 'A')]), [], 'x')
    assert.equal(assessed.caption, 'of 1 competency')
    assert.deepEqual([below.value, below.caption], ['0', 'none mandatory'])
  })

  it('does not make up a number for a history that could not be read', () => {
    const changes = kpisOf(gap, null, 'loading the history')[3]
    assert.deepEqual([changes.value, changes.caption, changes.ready], ['—', 'loading the history', false])
  })

  it('gives every card a one-sentence hint', () => {
    for (const kpi of kpisOf(gap, [], 'x')) assert.match(kpi.hint, /^[A-Z][^.]{10,90}\.$/, kpi.id)
  })
})

describe('the level bars', () => {
  it('lists a mandatory shortfall first, then the largest stated gap, then the rest in the server’s order', () => {
    const gap = gapOf([
      row(1, 'Met'), row(2, 'Small gap', { state: 'gap', measured_level: 2.8, gap: 0.2 }), row(3, 'Big gap', { state: 'gap', measured_level: 1, gap: 2 }), row(4, 'Mandatory', { state: 'gap', measured_level: 2, gap: 1 }),
      row(5, 'Unrated', { state: 'unmeasured', measured_level: null }),
    ], { mandatory_below_required: [{ competency_id: 4, competency_name: 'Mandatory', kasba_item_id: 1, kasba_type: 'skill', item_label: null, rating: 2, required: 3 }] })
    const { bars, total } = levelBarsOf(gap)
    assert.deepEqual(bars.map((bar) => bar.name), ['Mandatory', 'Big gap', 'Small gap', 'Met', 'Unrated'])
    assert.equal(total, 5)
  })

  it('prints a level as the server sent it, puts it on a 1 to 5 scale, and gives an unrated competency no bar', () => {
    const { bars } = levelBarsOf(gapOf([row(1, 'Reached', { measured_level: 2.8 }), row(2, 'None', { state: 'unmeasured', measured_level: null })]))
    assert.deepEqual([bars[0].reachedText, bars[0].reached, bars[0].targetText, bars[0].target], ['2.8', 2.8 / 5, '3', 0.6])
    assert.deepEqual([bars[1].reachedText, bars[1].reached], ['', null], 'not a bar of zero')
    assert.match(levelBarsSummary(bars), /Reached: level 2\.8, target 3\. None: not assessed, target 3\./)
  })

  it('draws at most eight and says how many there are', () => {
    const rows = Array.from({ length: 12 }, (_, index) => row(index + 1, `Competency ${index + 1}`))
    const { bars, total } = levelBarsOf(gapOf(rows))
    assert.equal(bars.length, MAX_BARS)
    assert.equal(total, 12)
  })
})

describe('the changes by month', () => {
  it('counts raised, lowered and first ratings per month, oldest first, and keeps the empty months between them', () => {
    const trend = changesByMonth([
      change(1, { changed_at: '2026-10-05 08:00:00', old_rating: 2, new_rating: 4 }),
      change(2, { changed_at: '2026-12-02', old_rating: null, new_rating: 2 }),
      change(3, { changed_at: '2026-12-20T10:00:00+05:30', old_rating: 5, new_rating: 4 }),
      change(4, { changed_at: '', old_rating: null, new_rating: 3 }),
    ])
    assert.deepEqual(trend.months.map((month) => [month.label, month.raised, month.first, month.lowered]), [['Oct 2026', 1, 0, 0], ['Nov 2026', 0, 0, 0], ['Dec 2026', 0, 1, 1]])
    assert.deepEqual(trend.months.map((month) => month.short), ['Oct', 'Nov', 'Dec'], 'the year is left off the axis while all months are in one year')
    assert.deepEqual([trend.undated, trend.older, trend.counted], [1, 0, 3])
    assert.equal(trendSummary(trend), '3 rating changes from Oct 2026 to Dec 2026, 1 raised, 1 lowered, 1 first rating.')
  })

  it('writes the year on the axis when the months run over a new year, and a level that stayed the same is not a rise', () => {
    const trend = changesByMonth([change(1, { changed_at: '2026-12-31 23:00:00' }), change(2, { changed_at: '2027-01-02 08:00:00', old_rating: 3, new_rating: 3 })])
    assert.deepEqual(trend.months.map((month) => month.short), ['Dec 2026', 'Jan 2027'])
    assert.deepEqual(trend.months.map((month) => month.raised), [1, 0])
  })

  it('draws the newest twelve months and counts the older changes it leaves out', () => {
    const history = Array.from({ length: 14 }, (_, index) => change(index + 1, { changed_at: `${2026 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-10 09:00:00` }))
    const trend = changesByMonth(history)
    assert.equal(trend.months.length, MAX_MONTHS)
    assert.equal(trend.older, 2)
    assert.equal(trend.months[0].label, 'Mar 2026')
  })

  it('has nothing to draw for no history or for changes without a date', () => {
    assert.deepEqual(changesByMonth([]).months, [])
    assert.deepEqual(changesByMonth(null).months, [])
    const undated = changesByMonth([change(1, { changed_at: '' })])
    assert.deepEqual([undated.months.length, undated.undated], [0, 1])
    assert.equal(trendSummary(undated), 'No dated rating changes.')
  })
})
