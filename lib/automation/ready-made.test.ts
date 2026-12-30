import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { RegistryTemplate } from '@/lib/platform/automations'
import { registryFixture, templatesFixture } from './builder/test-fixtures'
import { draftFromTemplate, draftToCreate } from './builder/draft'
import { reachSentence, readyMadeTemplates, switchOnRequest } from './ready-made'

const CTX = { registry: registryFixture(), today: '2026-12-30' }
const template = (key: string): RegistryTemplate => templatesFixture().find((t) => t.key === key)!

describe('readyMadeTemplates', () => {
  it('offers only the ready-made workflows for the whole organisation, not a personal or a department one', () => {
    const offered = readyMadeTemplates(registryFixture())
    assert.ok(offered.length > 0, 'the real catalogue has company-wide ready-made workflows')
    assert.ok(offered.every((t) => t.scope_type === 'tenant'), offered.map((t) => `${t.key}:${t.scope_type}`).join(', '))
    assert.ok(offered.some((t) => t.key === 'hr.new_hire_welcome'))
    assert.ok(!offered.some((t) => t.key === 'personal.reminder' || t.key === 'department.weekly_review'))
  })

  it('offers only the module\'s own when the screen is pinned to one module, and nothing where the host lets nobody choose the whole organisation', () => {
    const registry = registryFixture()
    assert.deepEqual(readyMadeTemplates(registry, { module: 'lms' }).map((t) => t.key), ['lms.manager_course_due'])
    assert.deepEqual(readyMadeTemplates(registry, { module: 'hrms' }).map((t) => t.key), ['hr.new_hire_welcome'])
    assert.deepEqual(readyMadeTemplates(registry, { module: 'nowhere' }), [])
    assert.ok(readyMadeTemplates(registry, { module: null }).length >= 3, 'no module: every company-wide one')
    assert.deepEqual(readyMadeTemplates(registry, { allowedScopes: ['personal'] }), [], 'My workflows is personal only')
    assert.deepEqual(readyMadeTemplates(registry, { allowedScopes: ['department', 'role'] }), [])
    assert.ok(readyMadeTemplates(registry, { allowedScopes: ['personal', 'tenant'] }).length >= 3, 'a host that lets the whole organisation be chosen keeps them')
  })

  it('offers nothing to a person whose registry does not list the whole-organisation scope', () => {
    const base = registryFixture()
    const without = registryFixture({ scopes: base.scopes.filter((s) => s.key !== 'tenant') })
    assert.deepEqual(readyMadeTemplates(without), [])
  })
})

describe('reachSentence', () => {
  it('says who is told and who gets a task, read from the steps', () => {
    assert.equal(reachSentence(template('hr.new_hire_welcome')), 'Tells their manager (when one is recorded). Gives a task to people with the HR manager role.')
    assert.equal(reachSentence(template('lms.manager_course_due')), 'Tells their manager (when one is recorded).')
  })

  it('names the owner as "you" and joins several people with "and"', () => {
    const made: RegistryTemplate = {
      ...template('hr.new_hire_welcome'),
      definition: {
        ...template('hr.new_hire_welcome').definition,
        steps: [
          { key: 'a', type: 'notify', when: [], params: { to: 'owner' } },
          { key: 'b', type: 'notify', when: [], params: { to: 'subject_manager' } },
          { key: 'c', type: 'notify', when: [], params: { to: 'subject_manager' } },
          { key: 'd', type: 'create_task', when: [], params: { to: 'subject_department_head' } },
        ],
      },
    }
    assert.equal(reachSentence(made), 'Tells you and their manager (when one is recorded). Gives a task to their department head (when one is recorded).')
  })

  it('leaves out a step whose reach it cannot put into words, instead of guessing, and is empty when nothing names anybody', () => {
    const base = template('hr.new_hire_welcome')
    const odd: RegistryTemplate = { ...base, definition: { ...base.definition, steps: [{ key: 'a', type: 'notify', when: [], params: { to: 'user:12' } }, { key: 'b', type: 'wait', when: [], params: { amount: 1, unit: 'days' } }] } }
    assert.equal(reachSentence(odd), '')
    const none: RegistryTemplate = { ...base, definition: { ...base.definition, steps: [] } }
    assert.equal(reachSentence(none), '')
  })

  it('uses no word the person should not meet', () => {
    for (const t of readyMadeTemplates(registryFixture())) {
      const text = reachSentence(t)
      for (const banned of ['subject', 'tenant', 'payload', 'role:', 'hr_manager']) assert.ok(!text.includes(banned), `${t.key}: "${banned}" in "${text}"`)
    }
  })
})

describe('switchOnRequest', () => {
  it('is exactly what the builder would send for the same template, with the template recorded', () => {
    const t = template('hr.new_hire_welcome')
    const request = switchOnRequest(t, CTX)
    assert.deepEqual(request, draftToCreate(draftFromTemplate(t, CTX), CTX.registry))
    assert.equal(request.template_key, 'hr.new_hire_welcome')
    assert.equal(request.scope_type, 'tenant')
    assert.equal('scope_ref' in request, false, 'a whole-organisation workflow names no department or role')
    assert.equal(request.definition.trigger?.kind, 'event')
    assert.equal(request.definition.steps?.length, 2)
  })

  it('keeps the settings a template carries, so a template that never pauses itself (pause_after_failures 0) still never does when it is switched on with one click', () => {
    const base = template('hr.new_hire_welcome')
    // The server's template carries only the one setting it means to change; the rest of the document's settings are left to the usual.
    const never: RegistryTemplate = { ...base, definition: { ...base.definition, settings: { pause_after_failures: 0 } as NonNullable<RegistryTemplate['definition']['settings']> } }
    assert.equal(switchOnRequest(never, CTX).definition.settings?.pause_after_failures, 0, 'the same 0 the command writes, not the builder\'s usual 5')
    assert.equal(switchOnRequest(base, CTX).definition.settings?.pause_after_failures, 5, 'and a template that says nothing gets the usual 5')
  })

  it('makes a complete request for every company-wide ready-made workflow: a name, a trigger and at least one step', () => {
    for (const t of readyMadeTemplates(registryFixture())) {
      const request = switchOnRequest(t, CTX)
      assert.ok(request.name.trim() !== '', t.key)
      assert.ok((request.definition.steps?.length ?? 0) > 0, t.key)
      assert.equal(request.template_key, t.key)
    }
  })
})
