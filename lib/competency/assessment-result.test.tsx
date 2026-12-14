import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { MyResult } from '../../services/competency/ai-assessment'

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

describe('assessment result', () => {
  it('renders decimal values returned as strings by MariaDB-backed API responses', async () => {
    const k = await kit()
    const { aiAssessmentService } = await import('../../services/competency/ai-assessment')
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const { CmAssessmentResult } = await import('../../components/domain/competency/cm-assessment-result')

    const rawApiResult = JSON.parse(JSON.stringify({
      attempt: {
        id: 2,
        test_id: 8,
        title: '[TEST] Software Testing and Quality',
        percent: '75.00',
        total_score: '9.00',
        max_score: '12.00',
        awaiting_review: 0,
        pass_percent: '60.00',
        submitted_at: '2026-12-11 05:00:00',
        status: 'scored',
      },
      questions: [{
        id: 1,
        question_text: 'Which test checks a small unit?',
        format: 'mcq',
        max_score: '1.00',
        cited_item_label: 'Unit testing',
        cited_kasba_type: 'skill',
        cited_competency_name: 'Software Testing and Quality',
        score: '1.00',
        scored_by: 'auto',
        answered_at: '2026-12-11 05:00:00',
      }],
      proposals: [{
        item_label: 'Unit testing',
        kasba_type: 'skill',
        questions: 2,
        scored_percent: '75.00',
        proposed_rating: 3,
        current_rating: 2,
        status: 'pending',
      }],
      passed: true,
      bands: {},
    })) as MyResult

    mock.method(aiAssessmentService, 'myResult', async () => rawApiResult)

    await k.render(k.h(
      AuthContext.Provider,
      { value: { user: { id: '63', email: 'milan@example.test', name: 'Milan', role: 'employee' } } as never },
      k.h(CmAssessmentResult, null),
    ))
    await k.tick(100)

    assert.equal(k.one('.text-3xl')?.textContent?.trim(), '75%')
    assert.equal(k.one('[data-testid="error-state"]'), null)
  })

  it('says "was 3, now 5" for a rating the system already applied, never "now 3, suggests 5"', async () => {
    const k = await kit()
    const { aiAssessmentService } = await import('../../services/competency/ai-assessment')
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const { CmAssessmentResult } = await import('../../components/domain/competency/cm-assessment-result')

    const result = JSON.parse(JSON.stringify({
      attempt: { id: 3, test_id: 9, title: '[TEST] Back-End Design', percent: 100, total_score: 8, max_score: 8, awaiting_review: 0, pass_percent: 75, submitted_at: '2026-12-11 12:36:00', status: 'scored' },
      questions: [],
      proposals: [
        { item_label: 'Applied item', kasba_type: 'skill', questions: 2, scored_percent: 100, proposed_rating: 5, current_rating: 3, status: 'auto_applied' },
        { item_label: 'Waiting item', kasba_type: 'skill', questions: 2, scored_percent: 80, proposed_rating: 4, current_rating: 2, status: 'pending' },
      ],
      passed: true,
      bands: {},
    })) as MyResult

    mock.method(aiAssessmentService, 'myResult', async () => result)

    await k.render(k.h(
      AuthContext.Provider,
      { value: { user: { id: '63', email: 'milan@example.test', name: 'Milan', role: 'employee' } } as never },
      k.h(CmAssessmentResult, null),
    ))
    await k.tick(100)

    const text = k.one('body')?.textContent ?? ''
    // An applied row reads as history: the old rating, then the rating it is now.
    assert.match(text, /was 3/)
    assert.match(text, /now 5/)
    assert.match(text, /applied automatically/)
    // A pending row is still a suggestion: the current rating, then what is suggested.
    assert.match(text, /now 2/)
    assert.match(text, /suggests 4/)
    assert.doesNotMatch(text, /suggests 5/)
  })
})
