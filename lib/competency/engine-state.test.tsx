import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { ENGINE_STATE_LABELS, engineStateLabel, engineStateVariant, isUnreliableState } from './engine-state'
import { learningEmptyState } from './gap-learning-state'
import { capabilityHeadline, profileCapabilityFor } from './profile-capability'
import { heroFor, requirementRow } from './my-capability-view'
import type { CompetencyGap, CompetencyGapRow } from '../../services/competency/gap'
import type { CapabilityProgressRow } from '../../services/competency/capability-progress'

/**
 * FO1d (7 Dec 2026): once an organisation turns an engine switch on, a requirement can be `no_target`, `unverified` or `stale`. Every screen that draws a requirement's state reads
 * the same three words - "No target", "Unverified", "Stale: re-check first" - and none of them ever draws such a row as met, as a gap, or as "Unmeasured".
 *
 * The rows are employee 63's real shape on dev tenant 6 (three requirements of level 3: 3.6, 2.27 and 3, rated by himself), with one of them put in each new state.
 */

afterEach(async () => {
  await disposeAll()
})

const row = (id: number, name: string, level: number | null, state: string, over: Partial<CompetencyGapRow> = {}): CompetencyGapRow =>
  ({
    competency_id: id, competency_name: name, competency_code: null, required_proficiency: 3, is_mandatory: true, measured_level: level, state,
    gap: state === 'gap' && level !== null ? 3 - level : null, coverage: 1, ...over,
  }) as CompetencyGapRow

const gapOf = (rows: CompetencyGapRow[]) =>
  ({ user_id: 63, jobrole_id: 1, competencies: rows, mandatory_below_required: [], coverage: { competencies_required: rows.length, competencies_unmeasured: 0 } }) as CompetencyGap

describe('the three words', () => {
  it('are the same everywhere and never "Unmeasured"', () => {
    assert.deepEqual(ENGINE_STATE_LABELS, { no_target: 'No target', unverified: 'Unverified', stale: 'Stale: re-check first' })
    assert.equal(engineStateLabel('met'), null, 'met, gap and unmeasured keep their own wording')
    assert.equal(engineStateLabel('gap'), null)
    assert.equal(engineStateLabel('unmeasured'), null)
    assert.equal(engineStateLabel('mystery'), null)
    assert.ok(isUnreliableState('unverified') && !isUnreliableState('met'))
    assert.deepEqual(['met', 'gap', 'unmeasured', 'no_target', 'unverified', 'stale', 'mystery'].map(engineStateVariant), ['active', 'pending', 'inactive', 'inactive', 'inactive', 'inactive', 'inactive'])
  })
})

describe('My capability (the employee page)', () => {
  it('words each new state and never counts it as met or short', () => {
    const rows = [
      row(1, 'Back-End Design and Development', 3.6, 'met'),
      row(2, 'Secure Software Engineering', 2.27, 'unverified'),
      row(3, 'Software Configuration Management', 3, 'stale'),
      row(4, 'Cloud Operations', 4, 'no_target', { required_proficiency: 0 }),
    ]
    const views = rows.map(requirementRow)

    assert.deepEqual(views.map((v) => v.chip), ['Met', 'Unverified', 'Stale: re-check first', 'No target'])
    assert.deepEqual(views.map((v) => v.status), ['met', 'other', 'other', 'other'])
    assert.match(views[1].detail, /^2\.27 of 3 needed · only you have rated this$/)
    assert.match(views[2].detail, /^3 of 3 needed · due a re-check$/)
    assert.match(views[3].detail, /no level has been set for this requirement/)

    const hero = heroFor(rows)
    assert.equal(hero.headline, '1 of 4', 'only the requirement whose state is met counts')
    assert.equal(hero.below, 0)
    assert.equal(hero.other, 3)
  })
})

describe('the employee profile', () => {
  it('counts a requirement in a new state on its own, never as met (this screen used to call any state it did not know "met")', () => {
    const cap = profileCapabilityFor({
      status: 'ready',
      gap: gapOf([row(1, 'A', 3.6, 'met'), row(2, 'B', 2.27, 'unverified'), row(3, 'C', 3, 'stale'), row(4, 'D', null, 'unmeasured'), row(5, 'E', 2, 'gap'), row(6, 'F', 2, 'mystery')]),
    })
    assert.equal(cap.kind, 'ready')
    if (cap.kind !== 'ready') return

    assert.deepEqual([cap.total, cap.met, cap.below, cap.notRated, cap.notConfirmed], [6, 1, 1, 1, 3])
    assert.deepEqual(cap.rows.map((r) => r.statusLabel), ['Met', 'Unverified', 'Stale: re-check first', 'Not rated yet', 'Below target', 'Not confirmed'])
    assert.equal(capabilityHeadline(cap).primary, '1 of 6')
    assert.match(capabilityHeadline(cap).detail, /1 below target · 1 not rated yet · 3 not confirmed/)
  })

  it('has a notConfirmed of 0 and the same shares while every switch is off', () => {
    const cap = profileCapabilityFor({ status: 'ready', gap: gapOf([row(1, 'A', 3.6, 'met'), row(2, 'B', 2.27, 'gap'), row(3, 'C', null, 'unmeasured')]) })
    assert.equal(cap.kind === 'ready' && cap.notConfirmed, 0)
    assert.deepEqual(cap.kind === 'ready' && cap.shares, { met: 33, below: 33, notRated: 33 })
  })
})

describe('Your required learning', () => {
  it('never says "meeting every requirement" while a requirement is unverified, stale or has no target', () => {
    assert.deepEqual(learningEmptyState(gapOf([row(1, 'A', 3.6, 'met'), row(2, 'B', 4, 'unverified')])), { kind: 'unconfirmed', count: 1 })
    assert.deepEqual(learningEmptyState(gapOf([row(1, 'A', 3.6, 'stale'), row(2, 'B', 4, 'no_target')])), { kind: 'unconfirmed', count: 2 })
    assert.deepEqual(learningEmptyState(gapOf([row(1, 'A', 3.6, 'met'), row(2, 'B', 4, 'met')])), { kind: 'all-met' })
    assert.equal(learningEmptyState(gapOf([row(1, 'A', 2, 'gap'), row(2, 'B', 4, 'unverified')])).kind, 'gap-no-course', 'a real gap still comes first')
  })
})

describe('Capability progress (a row)', () => {
  const progressRow = (state: string, level: number | null, required: number | null): CapabilityProgressRow =>
    ({
      competency_id: 1, competency_name: 'Secure Software Engineering', competency_code: null, required_proficiency: required, is_mandatory: true,
      measured_level: level, coverage: 1, state, changes: 0, last_changed_at: null, started_from: null,
    }) as CapabilityProgressRow

  async function draw(r: CapabilityProgressRow) {
    const k = await kit()
    const { CapabilityProgressRowView } = await import('../../components/domain/competency/cm-capability-progress')
    await k.render(k.h('ul', null, k.h(CapabilityProgressRowView, { row: r })))
    await k.tick(5)
    return k
  }

  it('reads each state in words, case-insensitively (the chip is drawn in capitals)', async () => {
    const expected: Array<[string, number | null, number | null, RegExp, RegExp | null]> = [
      ['met', 3.6, 3, /met$/i, /3\.60/],
      ['gap', 2.27, 3, /gap$/i, /2\.27/],
      ['unmeasured', null, 3, /not assessed$/i, /not yet assessed/i],
      ['unverified', 4, 3, /unverified$/i, /Now 4\b/],
      ['stale', 2, 3, /stale: re-check first$/i, /Now 2\b/],
      ['no_target', 4, 0, /no target$/i, /Now 4\b/],
    ]
    for (const [state, level, required, chip, level_text] of expected) {
      const k = await draw(progressRow(state, level, required))
      const text = (k.one('li')?.textContent ?? '').replace(/\s+/g, ' ').trim()
      // The chip is the last item of the header row (competency name, Required, then the chip).
      const badge = (k.one('li > div')?.textContent ?? '').replace(/\s+/g, ' ').trim()
      assert.match(badge, chip, `${state}: the chip`)
      if (level_text) assert.match(text, level_text, `${state}: the level`)
      await disposeAll()
    }
  })

  it('does not crash on a requirement with no target that nobody has rated (a level that is not there is never drawn)', async () => {
    const k = await draw(progressRow('no_target', null, null))
    const text = (k.one('li')?.textContent ?? '').replace(/\s+/g, ' ')
    assert.match(text, /Not yet assessed/)
    assert.match(text, /No target/i)
    assert.doesNotMatch(text, /Unmeasured/i, 'it is not "unmeasured": there is nothing to measure it against')
  })
})
