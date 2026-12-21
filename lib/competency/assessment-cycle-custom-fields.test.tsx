/**
 * REVIEW CYCLE CUSTOM FIELDS (S12, 21 Dec 2026): the existing "New review cycle" dialog of the Competency Assessments screen carries the organisation's own questions.
 *
 * The real screen (`CmAssessmentWorkspace`) is rendered as an administrator against the fake back end, with the cycle list's own calls replaced by fakes (as lib/competency/cmB-assessment-workspace.test.tsx
 * does) and the two calls this test is about - the fields of the dialog and the cycle save - answered by the fake server, so the save goes out as a real request the test can read.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test must share one copy of the auth context and the query library with the harness */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness, waitFor } from '../screen-access/harness'
import { routerHarness } from '../signals/router-harness'
import { menuRow } from '../screen-access/fake-server'
import { textOf, typeInto } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const NOTE: ResolvedField = {
  id: 95,
  key: 'cycle_owner_note',
  label: 'Cycle owner note',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
}

const CYCLES = [
  { id: '11', name: 'Mid-year review 2026', type: null, framework_id: 7, framework_name: 'Analytics model', participants: 4, completion: 50, status: 'In Progress', date: '30 Jun 2026' },
]
const METRICS = { active_campaigns: 1, overall_completion_percent: 62, completed_assessments: 8, total_assessments: 13, pending_manager_ratings: 5, pending_calibration: 3 }

interface Options {
  canManage?: boolean
  post?: unknown
}

async function mountWorkspace(options: Options = {}) {
  const t = await harness({
    pathname: '/module/lms/assessments',
    configure: (server) => { server.state.menu = [menuRow(1, 'Home', '/dashboard')] },
    delegate: (call) => {
      if (call.path.includes('/field-settings/resolve/s_competency_assessment_cycles/create')) {
        return { status: 200, body: { success: true, message: 'ok', data: { entity: 's_competency_assessment_cycles', surface: 'create', can_manage: options.canManage !== false, fields: [NOTE] } } }
      }
      if (call.method === 'POST' && call.path.endsWith('/competency/assessment-cycles')) {
        return { status: 200, body: options.post ?? { status: 1, message: 'Campaign created successfully', data: { id: 12 } } }
      }
      return null
    },
  })
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  const { assessmentWorkspaceService } = require('../../services/competency/assessment-workspace') as typeof import('../../services/competency/assessment-workspace')
  const { assessmentReviewService } = require('../../services/competency/assessment-review') as typeof import('../../services/competency/assessment-review')
  const { aiAssessmentService } = require('../../services/competency/ai-assessment') as typeof import('../../services/competency/ai-assessment')
  const { CmAssessmentWorkspace } = require('../../components/domain/competency/cm-assessment-workspace') as typeof import('../../components/domain/competency/cm-assessment-workspace')

  mock.method(assessmentWorkspaceService, 'getMetrics', (async () => ({ status: 1, data: METRICS })) as never)
  mock.method(assessmentWorkspaceService, 'getCampaigns', (async () => ({ status: 1, data: CYCLES })) as never)
  mock.method(assessmentWorkspaceService, 'getParticipants', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getParticipantRatings', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getCalibration', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getApprovals', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentWorkspaceService, 'getClosedCampaigns', (async () => ({ status: 1, data: [] })) as never)
  mock.method(assessmentReviewService, 'tests', (async () => []) as never)
  mock.method(assessmentReviewService, 'attempts', (async () => []) as never)
  mock.method(assessmentReviewService, 'proposals', (async () => ({ rows: [], bands: {}, minQuestions: 2 })) as never)
  mock.method(aiAssessmentService, 'jobroles', (async () => ({ roles: [], total: 0, assessable: 0, empty_is_expected: false, empty_reason: null })) as never)

  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' }
  const router = await routerHarness('', '/module/lms/assessments')
  const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  await t.k.render(router.wrap(t.k.h(
    QueryClientProvider, { client: t.client },
    t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(CmAssessmentWorkspace, null)),
  )))
  await t.k.tick(60)
  await waitFor(t.k, () => textOf(t.k.w.document.body).includes('Mid-year review 2026'), 'the review cycles')

  // "New assessment" is the one way to start a review cycle: its menu opens on the pointer, as the screen's own test does it.
  const trigger = t.k.all('button').find((b) => textOf(b) === 'New assessment')
  assert.ok(trigger, 'a button named "New assessment"')
  await t.k.act(async () => { trigger.dispatchEvent(new t.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })) })
  await t.k.tick(30)
  await t.k.click(t.k.all('[role="menuitem"]').find((i) => textOf(i).includes('Review cycle'))!)
  await t.k.tick(30)

  return t
}

type Screen = Awaited<ReturnType<typeof mountWorkspace>>

function noteInput(t: Screen) {
  const label = t.k.all('label').map((l) => l as HTMLLabelElement).find((l) => textOf(l).startsWith(NOTE.label))
  return t.k.all('input').map((input) => input as HTMLInputElement).find((input) => input.id === label?.htmlFor)
}

const create = (t: Screen) => t.k.all('button').find((b) => textOf(b) === 'Create review cycle')
const saves = (t: Screen) => t.server.calls('POST', '/competency/assessment-cycles')

describe('review cycle custom fields', () => {
  it('shows the shared custom section in the existing New review cycle dialog and sends its answer with the cycle', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => noteInput(t) !== undefined, 'the review cycle custom field')
    assert.ok(t.k.all('a').some((a) => textOf(a) === 'Add or change custom fields'), 'a person who may manage fields is shown the link to Field settings')

    await typeInto(t.k, t.k.one('#ca-cycle-name')!, 'Q4 review')
    await typeInto(t.k, noteInput(t)!, 'Owner note')
    await t.k.click(create(t)!)
    await waitFor(t.k, () => saves(t).length === 1, 'the review cycle save')

    const body = saves(t)[0].body as { custom_fields?: unknown; name?: unknown }
    assert.deepEqual(body.custom_fields, { '95': 'Owner note' })
    assert.equal(body.name, 'Q4 review')
  })

  it('does not send a review cycle while a required custom answer is empty', async () => {
    const t = await mountWorkspace()
    await waitFor(t.k, () => noteInput(t) !== undefined, 'the review cycle custom field')

    await typeInto(t.k, t.k.one('#ca-cycle-name')!, 'Q4 review')
    await t.k.click(create(t)!)
    await t.k.tick(100)

    assert.equal(saves(t).length, 0, 'the request was not sent')
    assert.ok(textOf(t.k.one('[role="dialog"]')).includes('This field is required.'), 'the missing answer is named beside its field')
  })

  it('says so on the screen when the cycle was made but its answers could not be saved', async () => {
    const t = await mountWorkspace({ post: { status: 1, message: 'Campaign created successfully', data: { id: 12 }, custom_fields: { error: 'The write failed.' } } })
    await waitFor(t.k, () => noteInput(t) !== undefined, 'the review cycle custom field')

    await typeInto(t.k, t.k.one('#ca-cycle-name')!, 'Q4 review')
    await typeInto(t.k, noteInput(t)!, 'Owner note')
    await t.k.click(create(t)!)

    await waitFor(t.k, () => textOf(t.k.w.document.body).includes('Its custom fields were NOT saved: The write failed.'), 'the notice about the unsaved answers')
  })

  it('hides the Field settings link from a person who may not manage fields', async () => {
    const t = await mountWorkspace({ canManage: false })
    await waitFor(t.k, () => noteInput(t) !== undefined, 'the review cycle custom field')
    assert.equal(t.k.all('a').some((a) => textOf(a) === 'Add or change custom fields'), false)
  })
})
