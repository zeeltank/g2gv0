import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

describe('employee assessment start', () => {
  it('does not start the clock while the paper is only viewed, and starts after Start assessment', async () => {
    const k = await kit()
    const { aiAssessmentService } = await import('../../services/competency/ai-assessment')
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const { CmMyAssessment } = await import('../../components/domain/competency/cm-my-assessment')

    let starts = 0
    mock.method(aiAssessmentService, 'mine', async () => ({
      test: { id: 8, title: 'Capability test', instructions: 'Answer the question.', published_at: null },
      questions: [{
        id: 801,
        format: 'mcq',
        question_text: 'Which answer is correct?',
        options: ['Yes', 'No'],
        max_score: 1,
        answer_text: null,
        selected_option: null,
        answered_at: null,
      }],
      attempt: null,
      total: 1,
      answered: 0,
      unanswered: 1,
      submitted: false,
      empty_is_expected: false,
      empty_reason: null,
    }))
    mock.method(aiAssessmentService, 'start', async () => {
      starts += 1
      return { attempt_id: 2, started_at: '2026-12-11 12:00:00', time_limit_minutes: null, seconds_remaining: null, submitted_at: null }
    })

    await k.render(k.h(
      AuthContext.Provider,
      { value: { user: { id: '63', email: 'milan@example.test', name: 'Milan', role: 'employee' } } as never },
      k.h(CmMyAssessment, null),
    ))
    await k.tick(100)

    assert.equal(starts, 0)
    assert.ok(k.withText('Start assessment'))
    assert.equal(k.withText('Submit assessment'), null)

    await k.click(k.withText('Start assessment')!)
    await k.tick(20)

    assert.equal(starts, 1)
    assert.ok(k.withText('Submit assessment'))
  })
})
