import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * HR EXECUTIVES READ THE ENGINE'S SWITCHES AND DO NOT CHANGE THEM (P1, 7 Dec 2026; owner decision 1).
 *
 * The engine switches, the role-fit switch and the group weights are changed by an HR Manager or an administrator only; the back end refuses an HR Executive by name (App\Support\Competency\
 * SwitchOwnership). The browser must not offer what the server refuses, so the two hooks that decide "may this person change it" are rendered through the REAL screens (the engine switches and the group weights on the
 * Weighting & Configuration tab), with only the service calls replaced by fakes in the shape the back end sends: an HR Executive sees the switches and the numbers DISABLED with the existing read-only sentence and
 * the same numbers as everybody; an HR Manager and an administrator can change them; and nothing is sent from the screen.
 *
 * There is no screen for the plan-closing switch yet (no `plan-settings` call exists in the front end), so nothing is drawn for it here.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

describe('who may change the switches', () => {
  it('is an administrator or an HR Manager, and nobody else - an HR Executive reads', async () => {
    const { mayChangeSwitches } = await import('./switch-rights')

    assert.equal(mayChangeSwitches('administrator'), true)
    assert.equal(mayChangeSwitches('hr_manager'), true)
    assert.equal(mayChangeSwitches('hr_executive'), false)
    for (const role of ['employee', 'reporting_manager', 'department_head', 'executive', 'auditor', 'recruiter', null, undefined] as const) {
      assert.equal(mayChangeSwitches(role), false, String(role))
    }
  })
})

const OFF = { no_target_is_not_met: false, self_rating_is_unverified: false, stale_after_days: 0 }

async function mountEngine(role: string) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { engineSettingsService } = await import('../../services/competency/engine-settings')
  const { CmEngineSettings } = await import('../../components/domain/competency/cm-engine-settings')

  const saves: unknown[] = []
  mock.method(engineSettingsService, 'get', (async () => ({ status: 1, message: 'ok', data: { settings: OFF } })) as never)
  mock.method(engineSettingsService, 'preview', (async () => { throw new Error('no preview here') }) as never)
  mock.method(engineSettingsService, 'save', (async (_context: unknown, patch: unknown) => { saves.push(patch); return { status: 1, message: 'ok', data: { settings: OFF, changed: [] } } }) as never)

  await k.render(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmEngineSettings, null)))
  await k.tick(60)
  return { k, saves }
}

async function mountWeights(role: string) {
  const k = await kit()
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { groupWeightsService } = await import('../../services/competency/group-weights')
  const { CmGroupWeights } = await import('../../components/domain/competency/cm-group-weights')

  const saves: unknown[] = []
  const data = {
    available: true,
    settings: { role_fit_uses_weights: false },
    groups: [{ id: 1, name: 'Technical', categories: 1, competencies: 3, weight: 40, share: 40 }],
    not_filed: { competencies: 1, share: 60 },
    typed_total: 40,
  }
  mock.method(groupWeightsService, 'get', (async () => ({ status: 1, message: 'ok', data })) as never)
  mock.method(groupWeightsService, 'preview', (async () => { throw new Error('no preview here') }) as never)
  mock.method(groupWeightsService, 'save', (async (_context: unknown, patch: unknown) => { saves.push(patch); return { status: 1, message: 'ok', data: { ...data, changed: [] } } }) as never)

  await k.render(k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmGroupWeights, null)))
  await k.tick(60)
  return { k, saves }
}

describe('the engine switches screen', () => {
  it('shows an HR Executive the switches disabled, with the read-only sentence, and sends nothing', async () => {
    const { k, saves } = await mountEngine('hr_executive')

    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    assert.equal(toggles.length, 2, 'the switches are still shown: reading is allowed')
    assert.ok(toggles.every((t) => t.disabled), 'and every one is disabled: a disabled checkbox cannot be toggled by a person')
    assert.match(k.one('[data-testid="engine-read-only"]')?.textContent ?? '', /^Only an HR Manager or an administrator can change these\.$/)

    assert.deepEqual(saves, [], 'nothing was sent just by opening the screen')
  })

  for (const role of ['hr_manager', 'administrator']) {
    it(`lets ${role} change them: the switches are enabled and there is no read-only sentence`, async () => {
      const { k } = await mountEngine(role)

      const toggles = k.all('[role="switch"]') as HTMLInputElement[]
      assert.ok(toggles.every((t) => !t.disabled), 'enabled')
      assert.ok(!k.one('[data-testid="engine-read-only"]'), 'no read-only sentence')
    })
  }
})

describe('the group weights screen', () => {
  it('shows an HR Executive the weights and the role-fit switch disabled, with the read-only sentence, and sends nothing', async () => {
    const { k, saves } = await mountWeights('hr_executive')

    assert.match(k.bodyText(), /Technical/, 'the groups are still shown')
    assert.match(k.one('[data-testid="group-weights-read-only"]')?.textContent ?? '', /^Only an HR Manager or an administrator can change these\.$/)
    const toggles = k.all('[role="switch"]') as HTMLInputElement[]
    assert.ok(toggles.length >= 1)
    assert.ok(toggles.every((t) => t.disabled), 'the role-fit switch is disabled')
    assert.ok((k.all('input[type="number"], input[inputmode="decimal"], input[type="text"]') as HTMLInputElement[]).every((i) => i.disabled || i.readOnly), 'and so is every weight box')

    assert.deepEqual(saves, [], 'nothing was sent just by opening the screen')
  })

  for (const role of ['hr_manager', 'administrator']) {
    it(`lets ${role} change them: no read-only sentence and the switch is enabled`, async () => {
      const { k } = await mountWeights(role)

      assert.ok(!k.one('[data-testid="group-weights-read-only"]'), 'no read-only sentence')
      const toggles = k.all('[role="switch"]') as HTMLInputElement[]
      assert.ok(toggles.every((t) => !t.disabled))
    })
  }
})
