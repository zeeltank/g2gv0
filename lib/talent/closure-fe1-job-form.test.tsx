/**
 * THE JOB POSTING FORM (24 Dec 2026, closure track FE-1: T-A21, T-A40, T-A32).
 *
 * The real form in a fake browser; only the network and the organisation's reference-data call are replaced. Pinned:
 *   - the skills of a chosen role are asked for with the token in the Authorization header and NOT in the address (D14 of the finish run, 24 Dec 2026: an address is written into
 *     server logs). The back end now accepts the bearer; a host that does not answers 401 and the call is retried once in the old form (lib/talent/finish-lead-job-role-skills-token.test.ts);
 *   - the reference data is asked for ONCE per signed-in person, even when another part of the page keeps replacing the shared session snapshot (a session with no
 *     user id used to make the form ask again on every render);
 *   - a NEW posting can be saved as a draft, in plain words, as the server accepts.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, like lib/talent-recruitment-screen.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { myTalentScreen, type Call } from './my-talent-kit'

let screen: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  mock.restoreAll()
  screen?.restore()
  screen = null
  await disposeAll()
})

const APP_URL = 'http://erp.invalid'
const ROLE = { id: 41, jobrole: 'Mathematics Teacher', department: 'Science', description: 'Teaches mathematics.' }

async function openForm(session: Record<string, unknown>) {
  const calls: Call[] = []
  const reference = { count: 0 }

  screen = await myTalentScreen({
    role: 'hr_manager',
    respond: (call) => {
      calls.push(call)
      if (call.path === '/table_data') return call.query.get('table') === 's_user_jobrole' ? [ROLE] : []
      if (call.path === '/jobrole_library/create') return { userskillData: [{ id: 1, skillTitle: 'Algebra' }] }
      return undefined
    },
  })
  const { k } = screen
  k.w.localStorage.setItem('userData', JSON.stringify(session))

  const { employeeDirectoryService } = require('../../services/organization/employee-directory') as typeof import('../../services/organization/employee-directory')
  const { JobPostingForm } = require('../../components/domain/talent/recruitment/job-posting-form') as typeof import('../../components/domain/talent/recruitment/job-posting-form')
  mock.method(employeeDirectoryService, 'referenceData', (async () => {
    reference.count += 1
    // A runaway loop must end in a failed assertion, not in a test that never finishes.
    if (reference.count > 25) return new Promise(() => undefined)
    return { data: { departments: [{ id: 3, name: 'Science' }], locations: [], managers: [] } }
  }) as never)

  await screen.mount(k.h(JobPostingForm, { onClose: () => undefined, onSaved: () => undefined }), 80, 'hr_manager')

  const choose = async (field: string, option: string) => {
    const combo = k.one(`#${field} button[role="combobox"]`)
    assert.ok(combo, `the box ${field} is drawn`)
    await k.click(combo)
    await settle(k, 4)
    const found = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    assert.ok(found, `${option} is offered`)
    await k.act(async () => { found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 6, 20)
  }
  const optionsOf = async (field: string) => {
    const combo = k.one(`#${field} button[role="combobox"]`)
    assert.ok(combo, `the box ${field} is drawn`)
    await k.click(combo)
    await settle(k, 4)
    const labels = k.all('[role="option"]').map((candidate) => textOf(candidate))
    await k.click(combo)
    await settle(k, 6, 40)
    return labels
  }
  return { k, calls, reference, choose, optionsOf }
}

describe('the skills of a chosen role', () => {
  it('are asked for with every parameter the route reads, the token in the Authorization header and not in the address (D14)', async () => {
    const form = await openForm({ token: 'secret-token-1', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026, org_type: 'school', APP_URL })
    await form.choose('jp-department', 'Science')
    await form.choose('jp-title', 'Mathematics Teacher')

    const asked = form.calls.filter((call) => call.path === '/jobrole_library/create')
    assert.equal(asked.length, 1, 'the role\'s skills were asked for once')
    const [call] = asked
    // An earlier change of this call (24 Dec 2026) moved the token to the header while the route still read the input only and answered 401 "Token not provided". The back end now
    // accepts the bearer, so the header is the first try; an old back end gets the one retry with `token=` in the address (pinned in finish-lead-job-role-skills-token.test.ts).
    assert.equal(call.query.get('token'), null, 'no token in the address')
    assert.equal(call.headers.Authorization, 'Bearer secret-token-1', 'the token is in the header')
    assert.equal(call.query.get('type'), 'API', 'type=API stays: it is what lets the request past the menu middleware')
    assert.equal(call.query.get('sub_institute_id'), '6')
    assert.equal(call.query.get('org_type'), 'school')
    assert.equal(call.query.get('jobrole'), 'Mathematics Teacher')
    assert.equal(call.query.get('formType'), 'skills')
  })

  it('still show up in the skills list once they arrive', async () => {
    const form = await openForm({ token: 'secret-token-1', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026, org_type: 'school', APP_URL })
    await form.choose('jp-department', 'Science')
    await form.choose('jp-title', 'Mathematics Teacher')

    assert.match(textOf(form.k.w.document.body), /Algebra/, 'the role\'s own skill was added to the posting')
  })
})

describe('the organisation\'s reference data', () => {
  it('is asked for once, even when the shared session snapshot is replaced on every render (a session with no user id)', async () => {
    const form = await openForm({ token: 'secret-token-1', sub_institute_id: 6, user_profile_id: 4, syear: 2026, APP_URL })
    await settle(form.k, 10, 30)

    assert.equal(form.reference.count, 1, `asked ${form.reference.count} times`)
  })
})

describe('the publication status of a new posting', () => {
  it('can be Draft (not published), Active or Inactive, and starts on Active', async () => {
    const form = await openForm({ token: 'secret-token-1', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026, APP_URL })

    assert.match(textOf(form.k.one('#jp-status')), /Active/, 'a new posting starts Active')
    assert.deepEqual(await form.optionsOf('jp-status'), ['Draft, not published', 'Active', 'Inactive'])
  })
})
