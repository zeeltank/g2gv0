/**
 * THE POLICY LIST OF THE ONBOARDING JOURNEY (24 Dec 2026, finish run, track FE-3b, decision D8; the back end is BE-7: `GET /onboarding/filters` answers `policies: [{id, title, version}]`,
 * the organisation's policies from its Document Library, `[]` when it has none).
 *
 * The Compliance step offers the organisation's own list when it is not empty and the six fixed policies otherwise (`[]`, or no `policies` key at all), never both. A version is told only
 * when the policy has one. A library policy is acknowledged under its own key and its current version, and a version that was acknowledged and is no longer on offer stays on the page.
 * Pinned on the rule itself, on the panel, and on the real screen (the list comes through the filters call).
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { waitFor } from '../screen-access/harness'
import { myTalentScreen, type Call } from './my-talent-kit'
import { buttonNamed, pageText } from './my-test-kit'
import type { OnbFilterOptions, OnbPolicyOption, OnbWorkstreamData } from '../../services/talent/onboarding'

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SIX = [
  'Employee handbook',
  'Code of conduct',
  'IT acceptable use policy',
  'Data protection and confidentiality',
  'Prevention of sexual harassment (POSH)',
  'Leave and attendance policy',
]

const LIBRARY: OnbPolicyOption[] = [
  { id: 12, title: 'Group Travel Policy', version: 3 },
  { id: 14, title: 'Anti-bribery Policy', version: null },
]

// ── the rule ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('which policies the Compliance step offers', () => {
  it('uses the organisation\'s own list when it has one, and not the six besides', async () => {
    const { offeredPolicies } = await import('../../components/domain/talent/onboarding/onboarding-tabs')
    const offered = offeredPolicies(LIBRARY)

    assert.deepEqual(offered.map((policy) => policy.title), ['Group Travel Policy', 'Anti-bribery Policy'])
    assert.ok(!offered.some((policy) => SIX.includes(policy.title)), 'never both lists')
  })

  it('falls back to the six for an empty list, for no list at all and for a server that does not send the key', async () => {
    const { offeredPolicies } = await import('../../components/domain/talent/onboarding/onboarding-tabs')

    for (const nothing of [[], undefined, null]) {
      const offered = offeredPolicies(nothing as OnbPolicyOption[] | undefined)
      assert.deepEqual(offered.map((policy) => policy.title), SIX)
      assert.ok(offered.every((policy) => policy.shownVersion === '1.0' && policy.version === '1.0'), 'the six carry their 1.0, as they always did')
    }
  })

  it('tells a version only when the policy has one, and records a policy without one under the server\'s default (1.0)', async () => {
    const { offeredPolicies } = await import('../../components/domain/talent/onboarding/onboarding-tabs')
    const [travel, bribery] = offeredPolicies(LIBRARY)

    assert.equal(travel.shownVersion, '3')
    assert.equal(travel.version, '3')
    assert.equal(bribery.shownVersion, null)
    assert.equal(bribery.version, '1.0')
    assert.equal(offeredPolicies([{ id: 1, title: 'Blank', version: '' }])[0].shownVersion, null, 'an empty version is no version')
    assert.equal(offeredPolicies([{ id: 1, title: 'Dotted', version: '2.1' }])[0].shownVersion, '2.1', 'a text version is told as it is')
  })

  it('gives each library policy a key of its own, built from the document\'s id, so a new version of the same document is a new thing to acknowledge', async () => {
    const { offeredPolicies } = await import('../../components/domain/talent/onboarding/onboarding-tabs')
    const keys = offeredPolicies(LIBRARY).map((policy) => policy.key)
    assert.deepEqual(keys, ['library_12', 'library_14'])
    assert.ok(keys.every((key) => key.length <= 100), 'within what the server accepts')
  })

  it('names a policy with no title rather than printing nothing', async () => {
    const { offeredPolicies } = await import('../../components/domain/talent/onboarding/onboarding-tabs')
    assert.equal(offeredPolicies([{ id: 5, title: '  ', version: 1 }])[0].title, 'Untitled policy')
  })
})

// ── the panel ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function workstream(policies: OnbWorkstreamData['policies'] = []): OnbWorkstreamData {
  return {
    journey_id: 77, employee_id: 5, assets: [], benefits: [], policies,
    payroll: { employee_id: 5, fields: {}, complete: false, missing: [] },
    learning: { total: 0, completed: 0, courses: [] },
    options: { asset_types: {}, asset_statuses: [], benefit_types: {}, benefit_statuses: [] },
  }
}

async function mountPanel(libraryPolicies: OnbPolicyOption[] | undefined, acknowledged: OnbWorkstreamData['policies'] = []) {
  const { kit } = await import('../scaffolds/dom-test-kit')
  const k = await kit()
  const tabs = await import('../../components/domain/talent/onboarding/onboarding-tabs')
  const sent: Array<{ journeyId: number; payload: { policy_key: string; policy_title: string; policy_version: string } }> = []
  await k.render(
    k.h(tabs.WorkstreamPanel, {
      panel: 'compliance', data: workstream(acknowledged), libraryPolicies, journeyId: 77, saving: false,
      onIssueAsset: () => {}, onReturnAsset: () => {}, onEnrolBenefit: () => {}, onSavePayroll: () => {},
      onAcknowledgePolicy: (journeyId: number, payload: { policy_key: string; policy_title: string; policy_version: string }) => { sent.push({ journeyId, payload }) },
    }),
  )
  await k.tick(20)
  return { k, sent }
}

const ack = (id: number, key: string, version: string, title: string | null = null) => ({ id, policy_key: key, policy_title: title, policy_version: version, acknowledged_at: '23 Dec 2026' })

describe('the Compliance panel', () => {
  it('lists the organisation\'s policies, with a version only where there is one', async () => {
    const { k } = await mountPanel(LIBRARY)
    const text = pageText({ k })

    assert.ok(text.includes('Group Travel Policy'))
    assert.ok(text.includes('Version 3'))
    assert.ok(text.includes('Anti-bribery Policy'))
    assert.equal((text.match(/Version/g) ?? []).length, 1, 'the policy with no version says nothing about one')
    for (const six of SIX) assert.ok(!text.includes(six), `${six} is not offered beside the organisation's own`)
  })

  it('lists the six, each at version 1.0, when the organisation has no policy in the library', async () => {
    for (const nothing of [[], undefined]) {
      const { k } = await mountPanel(nothing)
      const text = pageText({ k })
      for (const six of SIX) assert.ok(text.includes(six), six)
      assert.equal((text.match(/Version 1\.0/g) ?? []).length, 6)
      assert.ok(!text.includes('Group Travel Policy'))
      await disposeAll()   // one panel on the page at a time: the next round must not count this one's words too
    }
  })

  it('records an acknowledgement under the library key, the title and the version it was shown with', async () => {
    const { k, sent } = await mountPanel(LIBRARY)
    const buttons = k.all('button').filter((button) => (button.textContent ?? '').includes('Record acknowledgement'))
    assert.equal(buttons.length, 2)
    await k.click(buttons[0])
    await k.click(buttons[1])

    assert.deepEqual(sent, [
      { journeyId: 77, payload: { policy_key: 'library_12', policy_title: 'Group Travel Policy', policy_version: '3' } },
      { journeyId: 77, payload: { policy_key: 'library_14', policy_title: 'Anti-bribery Policy', policy_version: '1.0' } },
    ])
  })

  it('still records the six under their own keys when the library is empty', async () => {
    const { k, sent } = await mountPanel([])
    await k.click(k.all('button').find((button) => (button.textContent ?? '').includes('Record acknowledgement'))!)
    assert.deepEqual(sent, [{ journeyId: 77, payload: { policy_key: 'handbook', policy_title: 'Employee handbook', policy_version: '1.0' } }])
  })

  it('marks a policy signed only for the version that was signed (v2 signed is not v3 signed), and keeps the older one on the page as history', async () => {
    const { k } = await mountPanel(LIBRARY, [ack(1, 'library_12', '2', 'Group Travel Policy'), ack(2, 'library_14', '1.0', 'Anti-bribery Policy')])
    const text = pageText({ k })

    assert.equal((text.match(/Acknowledged/g) ?? []).length, 1, 'only the policy signed at the version on offer')
    assert.ok(text.includes('signed 23 Dec 2026'))
    assert.ok(text.includes('Group Travel Policy · v2'), 'the version signed before stays, as history')
    assert.equal(k.all('button').filter((button) => (button.textContent ?? '').includes('Record acknowledgement')).length, 1, 'v3 of the travel policy is still to be acknowledged')
  })

  it('keeps an acknowledgement of one of the six on the page as history when the library list is in use', async () => {
    const { k } = await mountPanel(LIBRARY, [ack(3, 'handbook', '1.0', 'Employee handbook')])
    const text = pageText({ k })
    assert.ok(text.includes('Employee handbook · v1.0'), 'it happened, so the trail keeps it')
    assert.equal((text.match(/Acknowledged/g) ?? []).length, 0)
  })
})

// ── the real screen ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

function options(policies: OnbPolicyOption[] | undefined): OnbFilterOptions {
  return {
    journeys: [{ value: '77', label: 'Asha Rao', journey_code: 'ONB-77', position: 'Teacher', stage: 'preboarding', status: 'in-progress', joining_date: '2027-01-12' }],
    departments: [], owners: [], employees: [], offers: [], document_types: [],
    ...(policies === undefined ? {} : { policies }),
    categories: [], task_statuses: [], journey_statuses: [], stages: [], document_statuses: [], confirmation_statuses: [],
  }
}

function respond(policies: OnbPolicyOption[] | undefined) {
  return (call: Call): unknown => {
    const path = call.path
    if (path.endsWith('/onboarding/filters')) return { status: 1, message: 'ok', data: options(policies) }
    if (path.endsWith('/onboarding/overview')) return { status: 1, message: 'ok', data: { kpis: [], totals: { total_journeys: 1, open_journeys: 1, total_tasks: 0, completed_tasks: 0, overdue_tasks: 0, completion_pct: 0, probation_due: 0, first_day_thisweek: 0 } } }
    if (call.method === 'GET' && path.endsWith('/onboarding/tasks')) return { status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 25, total: 0, last_page: 1 }, summary: { total: 0, completed: 0, pending: 0, sent: 0 } }
    if (path.endsWith('/onboarding/workstreams')) {
      return { status: 1, message: 'ok', data: [{ id: 'compliance', category: 'compliance', title: 'Compliance', icon: 'compliance', description: 'Policies', status: 'Not Started', total: 2, completed: 0, progress_pct: 0 }] }
    }
    if (path.endsWith('/onboarding/journeys/77/workstream-data')) return { status: 1, message: 'ok', data: workstream() }
    if (path.endsWith('/onboarding/journeys/77/stages')) return { status: 1, message: 'ok', data: { stages: [], total: 0, completed: 0, progress_pct: 0 } }
    if (path.endsWith('/onboarding/journeys/77')) {
      return { status: 1, message: 'ok', data: { id: 77, journey_code: 'ONB-77', name: 'Asha Rao', initials: 'AR', email: null, employee_no: null, image: null, employee_id: 5, position: 'Teacher', department: 'Science', location: 'Surat Campus', stage: 'preboarding', stage_label: 'Preboarding', status: 'in-progress', confirmation_status: 'pending', task_total: 0, task_completed: 0, progress_pct: 0 } }
    }
    return undefined
  }
}

async function openCompliance(policies: OnbPolicyOption[] | undefined): Promise<Screen> {
  const screen = await myTalentScreen({ role: 'hr_manager', pathname: '/module/talent-management/onboarding', respond: respond(policies) })
  active = screen
  const { OnboardingCenter } = await import('../../components/domain/talent/onboarding/onboarding-center')
  await screen.mount(screen.k.h(OnboardingCenter, null), 150)
  await waitFor(screen.k, () => screen.to('/onboarding/workstreams').length > 0 && pageText(screen).includes('Compliance'), 'the workstream cards', 100)
  await screen.k.tick(30)

  const card = screen.k.all('span, h3, h4, p, div').find((element) => (element.textContent ?? '').trim() === 'Compliance' && element.children.length === 0)
  assert.ok(card, 'the Compliance card')
  await screen.k.click(card)
  await waitFor(screen.k, () => screen.to('/onboarding/journeys/77/workstream-data').length > 0 && pageText(screen).includes('Record acknowledgement'), 'the compliance panel', 100)
  return screen
}

describe('the real Onboarding screen: the list comes through the filters call', () => {
  it('offers the organisation\'s policies when the filters carry them', async () => {
    const screen = await openCompliance(LIBRARY)
    const text = pageText(screen)

    assert.ok(text.includes('Group Travel Policy'))
    assert.ok(text.includes('Anti-bribery Policy'))
    assert.ok(!text.includes('Employee handbook'), 'the six are not offered beside them')
    assert.equal(screen.to('/onboarding/filters').length >= 1, true)
  })

  it('offers the six when the filters carry an empty list, and when they carry none', async () => {
    for (const policies of [[], undefined] as const) {
      const screen = await openCompliance(policies as OnbPolicyOption[] | undefined)
      const text = pageText(screen)
      for (const six of SIX) assert.ok(text.includes(six), six)
      assert.ok(!text.includes('Group Travel Policy'))
      active?.restore()
      active = null
      await disposeAll()
    }
  })

  it('sends the acknowledgement of a library policy with its own key', async () => {
    const screen = await openCompliance(LIBRARY)
    const button = buttonNamed(screen, 'Record acknowledgement')
    assert.ok(button)
    await screen.k.click(button)
    await waitFor(screen.k, () => screen.to('/onboarding/journeys/77/acknowledge-policy', 'POST').length > 0, 'the acknowledgement', 80)

    const body = screen.to('/onboarding/journeys/77/acknowledge-policy', 'POST')[0].body as Record<string, unknown>
    assert.equal(body.policy_key, 'library_12')
    assert.equal(body.policy_title, 'Group Travel Policy')
    assert.equal(body.policy_version, '3')
  })
})
