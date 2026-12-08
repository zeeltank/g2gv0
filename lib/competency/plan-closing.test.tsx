import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { GapSummary, PlanClosingView } from '../../services/competency/development-career'
import {
  HOW_A_PLAN_CLOSES,
  NOT_YOURS_TO_CLOSE,
  REASON_MAX,
  RE_MEASURE_SENTENCE,
  capabilityVerdict,
  closePayload,
  closeReasonProblem,
  closingView,
  verdictWord,
} from './plan-closing'

/**
 * A development plan closes only when the gap is met, or a manager closes it with a reason (PL2b; review point #4), from the screen's side.
 *
 * What must never go wrong: a Close action drawn for somebody the server would refuse (the plan's own person), an override offered after a refusal that was not about the capability, a
 * refusal that vanishes without a word, or a gap row whose new state (unverified / stale) is drawn as "Not assessed" or in the gap colour. The server's own `closing` answer decides who
 * sees what (so there is no role list to mirror); the rendered cases use the SHAPE OF EMPLOYEE 63'S PLAN on dev tenant 6 (Milan Baldaniya, role Full Stack Developer 4342, "Secure
 * Software Engineering" required at 3, rated 2.27 by the engine: a gap). The server's sentences are copied from App\Support\Competency\PlanClosing and are pinned as literals in
 * tests/Feature/PlanClosingTest.php.
 */

afterEach(disposeAll)

const closing = (over: Partial<PlanClosingView> = {}): PlanClosingView => ({ on: true, applies: true, awaiting: true, may_close: true, may_override: true, ...over })

describe('what the plan detail draws about closing', () => {
  it('draws nothing for an older back end, an organisation that has not switched the rule on, a plan with no competency and a closed plan', () => {
    assert.equal(closingView({ status: 'active' }).visible, false, 'no `closing` key at all: an older back end')
    assert.equal(closingView({ status: 'active', closing: null }).visible, false)
    assert.equal(closingView({ status: 'active', closing: closing({ on: false }) }).visible, false)
    assert.equal(closingView({ status: 'active', closing: closing({ applies: false }) }).visible, false, 'nothing to re-measure: the plan completes by itself, as before')
    assert.equal(closingView({ status: 'completed', closing: closing() }).visible, false, 'a closed plan has nothing left to do')
  })

  it('says "re-measure" only when every action is done, and offers Close only to who the server said may', () => {
    assert.deepEqual(closingView({ status: 'active', closing: closing() }), { visible: true, awaiting: true, canClose: true, canOverride: true })
    assert.deepEqual(closingView({ status: 'active', closing: closing({ awaiting: false }) }), { visible: true, awaiting: false, canClose: true, canOverride: true })
    // the plan's own person: the block is there (they see the sentence) and there is no button
    assert.deepEqual(closingView({ status: 'active', closing: closing({ may_close: false, may_override: false }) }), { visible: true, awaiting: true, canClose: false, canOverride: false })
    // the named approver: may try, may not override
    assert.deepEqual(closingView({ status: 'active', closing: closing({ may_override: false }) }), { visible: true, awaiting: true, canClose: true, canOverride: false })
    // an override without the right to close is never offered
    assert.equal(closingView({ status: 'active', closing: closing({ may_close: false, may_override: true }) }).canOverride, false)
  })

  it('uses the owner\'s own sentence', () => {
    assert.equal(RE_MEASURE_SENTENCE, 'All actions are done. Re-measure to close this plan.')
  })
})

describe('what the server\'s refusal carries', () => {
  it('reads the capability\'s word from errors.capability and nothing from any other refusal', () => {
    assert.equal(capabilityVerdict({ message: 'x', status: 409, errors: { capability: ['gap'] } }), 'gap')
    assert.equal(capabilityVerdict({ errors: { capability: ['unverified'] } }), 'unverified')
    assert.equal(capabilityVerdict({ errors: { capability: [] } }), null)
    assert.equal(capabilityVerdict({ errors: { reason: ['too long'] } }), null)
    assert.equal(capabilityVerdict({ message: 'This plan is waiting for approval, so it cannot be closed yet.' }), null)
    assert.equal(capabilityVerdict(null), null)
    assert.equal(capabilityVerdict('boom'), null)
    assert.equal(capabilityVerdict(new Error('network')), null)
  })

  it('says each capability word in the engine\'s words and never leaves one blank', () => {
    assert.equal(verdictWord('gap'), 'Still a gap')
    assert.equal(verdictWord('unmeasured'), 'Not measured yet')
    assert.equal(verdictWord('no_target'), 'No target')
    assert.equal(verdictWord('unverified'), 'Unverified')
    assert.equal(verdictWord('stale'), 'Stale: re-check first')
    assert.equal(verdictWord('met'), 'Met')
    assert.equal(verdictWord('half_measured'), 'half measured', 'a word this build has not heard of reads, it is not blank')
    assert.equal(verdictWord(null), 'Not shown as met')
  })

  it('needs a reason to close anyway, at most 500 characters, sent trimmed - and sends nothing for a plain close', () => {
    assert.equal(closeReasonProblem(''), 'Say why you are closing this plan.')
    assert.equal(closeReasonProblem('   '), 'Say why you are closing this plan.')
    assert.equal(closeReasonProblem('a'.repeat(REASON_MAX)), null, 'exactly 500 is allowed')
    assert.equal(closeReasonProblem('a'.repeat(REASON_MAX + 1)), 'The reason can be at most 500 characters.')
    assert.deepEqual(closePayload('  The role changed.  '), { reason: 'The role changed.' })
    assert.deepEqual(closePayload(''), {})
  })
})

/* -------------------------------------------------------------------- *
 * Rendered: the closing block, as the person, the manager and the approver
 * -------------------------------------------------------------------- */

const wait = async (k: Awaited<ReturnType<typeof kit>>, ms = 10) => k.tick(ms)

type Outcome = { ok: boolean; message: string; verdict: string | null }
const REFUSED_GAP: Outcome = { ok: false, message: 'Still a gap: "Secure Software Engineering" is at 2.27 and this plan needs 3.', verdict: 'gap' }

async function mountBlock(plan: { status: string; closing?: PlanClosingView | null }, outcomes: Outcome[] = [{ ok: true, message: 'Plan closed', verdict: null }]) {
  const k = await kit()
  const { PlanClosingBlock } = await import('../../components/domain/competency/plan-closing-block')
  const sent: Array<{ reason?: string }> = []
  await k.render(
    k.h(PlanClosingBlock, {
      plan,
      saving: false,
      onClose: async (payload: { reason?: string }) => {
        sent.push(payload)
        return outcomes[Math.min(sent.length - 1, outcomes.length - 1)]
      },
    }),
  )
  await wait(k)

  const typeReason = async (text: string) => {
    const el = k.one('textarea') as HTMLTextAreaElement | null
    assert.ok(el, 'the reason box exists')
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLTextAreaElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await wait(k, 5)
  }
  const press = async (text: string) => {
    const button = k.withText(text)
    assert.ok(button, `the "${text}" button exists`)
    await k.click(button)
    await wait(k)
  }
  const text = () => k.bodyText().toLowerCase()

  return { k, sent, typeReason, press, text }
}

describe('the closing block on employee 63\'s plan (every action done, "Secure Software Engineering" rated 2.27 against 3)', () => {
  it('draws nothing at all for an older back end, and nothing once the plan is closed', async () => {
    const older = await mountBlock({ status: 'active' })
    assert.ok(older.k.one('[data-testid="plan-closing"]') === null)
    await disposeAll()

    const done = await mountBlock({ status: 'completed', closing: closing() })
    assert.ok(done.k.one('[data-testid="plan-closing"]') === null)
  })

  it('tells employee 63 the plan waits for a re-measure and who closes it, with no button of any kind', async () => {
    const { k, text } = await mountBlock({ status: 'active', closing: closing({ may_close: false, may_override: false }) })

    assert.ok(text().includes('all actions are done. re-measure to close this plan.'))
    assert.ok(text().includes(NOT_YOURS_TO_CLOSE.toLowerCase()))
    assert.ok(k.withText('Close plan') === null, 'the person never sees Close plan on their own plan')
    assert.ok(k.withText('Close with a reason') === null)
  })

  it('says how a plan closes while it is not yet waiting for a re-measure', async () => {
    const { text } = await mountBlock({ status: 'active', closing: closing({ awaiting: false }) })

    assert.ok(text().includes(HOW_A_PLAN_CLOSES.toLowerCase()))
    assert.equal(text().includes('re-measure to close this plan'), false)
  })

  it('shows the manager the engine\'s own word when the gap is not met, then closes with a reason, trimmed, once there is one', async () => {
    const { k, sent, press, typeReason, text } = await mountBlock({ status: 'active', closing: closing() }, [
      REFUSED_GAP,
      { ok: true, message: 'Plan closed', verdict: null },
    ])

    assert.ok(k.withText('Close with a reason') === null, 'not offered before a refusal')
    await press('Close plan')
    assert.deepEqual(sent, [{}], 'a plain close sends no reason and lets the capability decide')
    assert.ok(text().includes('still a gap'), 'the word')
    assert.ok(text().includes('is at 2.27 and this plan needs 3'), 'the server\'s own sentence')
    assert.ok(k.withText('Close with a reason'), 'a manager is offered the override')

    await press('Close with a reason')
    await press('Close plan with this reason')
    assert.equal(sent.length, 1, 'nothing was sent without a reason')
    assert.ok(text().includes('say why you are closing this plan'), 'the screen says why it did nothing')

    await typeReason('  Moved to the sales team: the role changed.  ')
    await press('Close plan with this reason')
    assert.deepEqual(sent[1], { reason: 'Moved to the sales team: the role changed.' })
    assert.ok(k.one('textarea') === null, 'the dialog closes once the server accepted it')
  })

  it('shows the server\'s sentence inside the dialog when it refuses the reason, and keeps the dialog open', async () => {
    const { k, press, typeReason, text } = await mountBlock({ status: 'active', closing: closing() }, [
      REFUSED_GAP,
      { ok: false, message: 'The reason can be at most 500 characters.', verdict: null },
    ])

    await press('Close plan')
    await press('Close with a reason')
    await typeReason('Because.')
    await press('Close plan with this reason')

    assert.ok(text().includes('the reason can be at most 500 characters.'))
    assert.ok(k.one('textarea'), 'the dialog stays open so the person can read it')
  })

  it('shows the named approver the refusal but does not offer an override', async () => {
    const { k, press, text } = await mountBlock({ status: 'active', closing: closing({ may_override: false }) }, [REFUSED_GAP])

    await press('Close plan')

    assert.ok(text().includes('still a gap'))
    assert.ok(k.withText('Close with a reason') === null, 'the server would refuse the override, so it is not drawn')
    assert.equal(text().includes('you can still close it with a reason'), false)
  })

  it('does not offer an override after a refusal that was not about the capability', async () => {
    const { k, press, text } = await mountBlock({ status: 'active', closing: closing() }, [
      { ok: false, message: 'This plan is waiting for approval, so it cannot be closed yet.', verdict: null },
    ])

    await press('Close plan')

    assert.ok(text().includes('this plan is waiting for approval, so it cannot be closed yet.'))
    assert.ok(k.withText('Close with a reason') === null)
  })
})

/* -------------------------------------------------------------------- *
 * Rendered: the gap rows with the two new states (Track N, request 3)
 * -------------------------------------------------------------------- */

const SUMMARY: GapSummary = { total: 3, met: 0, gaps: 0, not_assessed: 0, no_target: 0, measured: 0, met_percent: 0 }

async function mountGaps(summary: GapSummary, states: Array<'met' | 'gap' | 'unverified' | 'stale' | 'not_assessed'>) {
  const k = await kit()
  const { GapSection } = await import('../../components/domain/competency/cm-development-career')
  await k.render(
    k.h(GapSection, {
      title: 'Competency gaps',
      subtitle: 'From the role',
      summary,
      emptyTitle: 'None',
      emptyDescription: 'None',
      rows: states.map((state, i) => ({ key: `c${i}`, name: `Competency ${i}`, required: 3, current: state === 'not_assessed' ? null : 4, gap: null, state, is_focus: false })),
    }),
  )
  await wait(k)
  return k
}

describe('the plan\'s gap rows with a capability-engine switch on', () => {
  it('draws unverified and stale in their own words, neutral, and never as "Not assessed" or as a gap', async () => {
    const k = await mountGaps({ ...SUMMARY, unverified: 1, stale: 1 }, ['unverified', 'stale', 'not_assessed'])

    const chips = k.all('tbody tr').map((row) => row.querySelectorAll('td')[3])
    const [unverified, stale, notAssessed] = chips
    assert.equal(unverified.textContent?.trim(), 'Unverified')
    assert.equal(stale.textContent?.trim(), 'Stale: re-check first')
    assert.equal(notAssessed.textContent?.trim(), 'Not assessed', 'a row nobody rated keeps its own word')
    for (const chip of [unverified, stale]) {
      const classes = chip.querySelector('span')?.className ?? ''
      assert.equal(classes.includes('destructive'), false, 'never the gap colour')
      assert.equal(classes.includes('success'), false, 'never the pass colour')
    }
  })

  it('says the two counts in the sentence under the counters only when there is one, and keeps the old sentence otherwise', async () => {
    const k = await mountGaps({ ...SUMMARY, unverified: 2, stale: 1 }, ['unverified', 'unverified', 'stale'])
    assert.ok(k.bodyText().includes('Nothing has been confirmed yet, so no gap can be reported for these 3 · 2 unverified · 1 to re-check.'))
    await disposeAll()

    const old = await mountGaps({ ...SUMMARY, met: 1, measured: 1, met_percent: 100, total: 2, not_assessed: 1 }, ['met', 'not_assessed'])
    assert.ok(old.bodyText().includes('100% met of the 1 assessed · 1 still unassessed.'), 'with every switch off the sentence is exactly the old one')
    assert.equal(old.bodyText().includes('unverified'), false)
  })
})
