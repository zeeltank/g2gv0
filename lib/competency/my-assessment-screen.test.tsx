import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * MY COMPETENCY ASSESSMENT (menu row 301, 15 Dec 2026). Every other screen of the module opens with a heading named like its menu entry; this one drew only its empty state. The screen the
 * menu opens now has the heading and one plain sentence, and the assessment drawn inside My Capability still carries no second page heading.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const NONE = { test: null, questions: [], attempt: null, total: 0, answered: 0, unanswered: 0, submitted: false, empty_is_expected: true, empty_reason: 'No assessment has been published for your job role yet.' }

async function mount(which: 'screen' | 'inner') {
  const k = await kit()
  const { aiAssessmentService } = await import('../../services/competency/ai-assessment')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const mod = await import('../../components/domain/competency/cm-my-assessment')
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 63, syear: 2026 }))
  mock.method(aiAssessmentService, 'mine', async () => NONE)
  const Screen = which === 'screen' ? mod.CmMyAssessmentScreen : mod.CmMyAssessment
  await k.render(k.h(AuthContext.Provider, { value: { user: { id: '63', email: 'a@b.c', name: 'Person', role: 'employee' } } as never }, k.h(Screen, null)))
  await k.tick(120)
  return k
}

describe('the My Competency Assessment screen', () => {
  it('opens with the heading named like its menu entry, then the assessment (here: nothing published yet)', async () => {
    const k = await mount('screen')
    assert.equal(k.one('h1')?.textContent, 'My Competency Assessment')
    assert.ok(k.bodyText().includes('No assessment for you right now'))
  })

  it('leaves the page heading to the screen: the assessment inside My Capability has none of its own', async () => {
    const k = await mount('inner')
    assert.equal(k.one('h1'), null)
  })
})
