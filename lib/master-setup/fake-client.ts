/**
 * Master setup: a stand-in for the server, for tests. Nothing here is used by the product.
 *
 * `createFakeClient()` answers every route of `MasterSetupClient` from fixtures shaped exactly like the contract (docs/platform-services/master-setup/briefs/track-3-frontend.md),
 * records every call with the `AbortSignal` it was given, and lets a test replace any one answer. The preview answer is worked out from the payload it is sent (a leave type's
 * amount becomes its sentence and its year), so a test can type a number and see the sentence follow.
 */

import { PlatformApiError, type MasterSetupClient } from '@/services/platform/master-setup'
import type {
  AreaDetail,
  AreaPickers,
  AreaSummary,
  AreasResponse,
  HistoryEntry,
  ImpactResult,
  LivePreview,
  PersonHit,
  PolicyLevel,
  PolicySentence,
  PreviewRequest,
  PreviewResult,
  ResolveResult,
  SaveRequest,
  SaveResult,
} from '@/types/master-setup'

export const TODAY = '2026-12-21'

export interface Call {
  name: keyof MasterSetupClient
  args: unknown[]
  signal: AbortSignal | undefined
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((label, index) => ({ value: index + 1, label }))

/** A full set of rules for one leave type: 21 days once a year, 5 carry over, extra days unpaid. */
export function rulesFixture(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    paid: true,
    arrives: 'yearly',
    amount: 21,
    joiner_proration: 'by_month',
    eligibility_after_months: 0,
    unused: 'carry_cap',
    carry_cap: 5,
    max_balance: null,
    carry_expiry_months: null,
    runs_out: 'unpaid_extra',
    negative_limit: 0,
    min_days: null,
    max_days: null,
    notice_days: 0,
    half_day: true,
    backdate_days: 0,
    ...over,
  }
}

export function sentencesFixture(amount = 21): PolicySentence[] {
  return [
    { key: 'arrives.12', label: 'Casual leave', sentence: `Everyone gets ${amount} days on 1 April each year.`, short: `${amount} days a year` },
    { key: 'unused.12', label: 'Casual leave', sentence: 'At the end of the year up to 5 unused days carry over.', short: 'up to 5 carry over' },
    { key: 'runs_out.12', label: 'Casual leave', sentence: 'When the days run out, extra days are unpaid.', short: 'extra days unpaid' },
  ]
}

export function levelFixture(over: Partial<PolicyLevel> & Pick<PolicyLevel, 'scope_type' | 'scope_id' | 'applies_to'>): PolicyLevel {
  const payload = { cycle_start_month: 4, leave_types: { '12': rulesFixture() } }

  return {
    status: 'in_force',
    in_force: {
      id: 1,
      version: 1,
      scope_type: over.scope_type,
      scope_id: over.scope_id,
      effective_from: '2026-04-01',
      state: 'set',
      payload,
      note: null,
      created_by: 3,
      created_at: '2026-03-20 10:00:00',
      sentences: sentencesFixture(),
    },
    scheduled: null,
    ...over,
  }
}

export function detailFixture(over: Partial<AreaDetail> = {}): AreaDetail {
  return {
    key: 'leave.policy',
    module: 'hrms',
    title: 'Leave policy',
    purpose: 'How many days of leave people get and what happens to the days they do not use',
    archetype: 'versioned_policy',
    scopes: ['organisation', 'department', 'category', 'employee'],
    settings: [
      { key: 'arrives', label: 'Days arrive', type: 'choice', unit: null, min: null, max: null, default: 'yearly', options: [{ value: 'yearly', label: 'Once a year' }, { value: 'monthly', label: 'Every month' }], help: null },
      { key: 'amount', label: 'Days', type: 'days', unit: 'days', min: 0, max: 366, default: 0, options: [], help: null },
      { key: 'carry_cap', label: 'Carry over', type: 'days', unit: 'days', min: 0, max: 366, default: 5, options: [], help: null },
      { key: 'half_day', label: 'Half days', type: 'flag', unit: null, min: null, max: null, default: true, options: [], help: null },
    ],
    today: TODAY,
    pickers: {
      months: MONTHS,
      leave_types: [{ id: 12, name: 'Casual leave' }, { id: 13, name: 'Sick leave' }, { id: 14, name: 'Earned leave' }],
      departments: [{ id: 5, name: 'Sales' }, { id: 6, name: 'Support' }],
      categories: [{ value: 'contract', label: 'Contract staff' }],
      category_field: true,
    },
    presets: [
      { key: 'yearly', label: 'Once a year', hint: '21 days arrive on 1 April and up to 5 carry over.', rules: { arrives: 'yearly', amount: 21, unused: 'carry_cap', carry_cap: 5 } },
      { key: 'monthly', label: 'Every month', hint: '1.75 days arrive each month and nothing carries over.', rules: { arrives: 'monthly', amount: 1.75, unused: 'expire' } },
    ],
    live: { live: false, from: null },
    levels: [levelFixture({ scope_type: 'organisation', scope_id: 0, applies_to: 'everyone' })],
    has_organisation_policy: true,
    can_edit: true,
    ...over,
  }
}

export function areaFixture(over: Partial<AreaSummary> = {}): AreaSummary {
  return {
    key: 'leave.policy',
    module: 'hrms',
    title: 'Leave policy',
    purpose: 'How many days of leave people get and what happens to the days they do not use',
    status: 'customised',
    scheduled_from: null,
    live: { live: true, from: '2027-04-01' },
    headline: 'Everyone gets 21 days on 1 April each year.',
    sentences: sentencesFixture(),
    more: 2,
    overrides: 2,
    changed: { by: 'Anita', at: '2026-12-12 09:30:00', from: '2027-04-01' },
    can_edit: true,
    ...over,
  }
}

export function areasFixture(over: Partial<AreasResponse> = {}): AreasResponse {
  return {
    today: TODAY,
    areas: [areaFixture()],
    hubs: [{ key: 'hrms.leave-types', module: 'hrms', title: 'Leave types and holidays', purpose: 'The kinds of leave and the days off in the year', href: '/module/hrit-solutions/leave-configuration' }],
    ...over,
  }
}

const SERIES_MONTHS = ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03']

/** The preview of a payload: each leave type with an amount becomes its sentence and a year of balances. */
export function previewFor(request: PreviewRequest): PreviewResult {
  const leaveTypes = ((request.payload as { leave_types?: Record<string, Record<string, unknown>> }).leave_types ?? {}) as Record<string, Record<string, unknown>>
  const names: Record<string, string> = { '12': 'Casual leave', '13': 'Sick leave', '14': 'Earned leave' }

  return {
    payload: request.payload,
    sentences: Object.entries(leaveTypes).flatMap(([id, rules]) => [
      { key: `arrives.${id}`, label: names[id] ?? 'Leave', sentence: `Everyone gets ${rules.amount} days on 1 April each year.`, short: `${rules.amount} days a year` },
    ]),
    person: {
      as_of: TODAY,
      typical: request.user_id === undefined,
      person: request.user_id === undefined ? null : { id: request.user_id, name: 'Priya Shah', joined: '2024-06-03' },
      leave_types: Object.entries(leaveTypes).map(([id, rules]) => {
        const amount = Number(rules.amount ?? 0)

        return {
          id: Number(id),
          name: names[id] ?? 'Leave',
          entitlement_to_date: amount,
          used: 4,
          balance: amount - 4,
          next_grant: { date: '2027-04-01', days: amount },
          year_end: { carry_days: Number(rules.carry_cap ?? 0), expire_days: 3 },
          series: SERIES_MONTHS.map((month, index) => ({ month, balance: Math.round(((amount * (index + 1)) / 12) * 100) / 100 })),
        }
      }),
    },
  }
}

export function historyFixture(): HistoryEntry[] {
  return [
    {
      version: 2,
      effective_from: '2027-04-01',
      state: 'set',
      payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture({ amount: 24 }) } },
      note: null,
      by: 'Anita',
      created_at: '2026-12-12 09:30:00',
      sentences: sentencesFixture(24),
    },
    {
      version: 1,
      effective_from: '2026-04-01',
      state: 'set',
      payload: { cycle_start_month: 4, leave_types: { '12': rulesFixture() } },
      note: 'First setup',
      by: 'Ravi',
      created_at: '2026-03-20 10:00:00',
      sentences: sentencesFixture(21),
    },
  ]
}

/** The organisation's list of grades as the server sends it in `pickers.grades`: the order the list is written in, `code` what a rule stores, `label` the grade as people read it. */
export const GRADES: NonNullable<AreaPickers['grades']> = [
  { code: 'g1', label: 'G1' },
  { code: 'g2', label: 'G2' },
  { code: 'g3', label: 'G3' },
]

export const PEOPLE: PersonHit[] = [
  { id: 41, name: 'Priya Shah', department: 'Sales' },
  { id: 42, name: 'Priyanka Rao', department: 'Support' },
  { id: 43, name: 'Ravi Menon', department: null },
]

/** The two ways to start, in the server's words. */
export const OPENING_MODES: LivePreview['modes'] = [
  { id: 'legacy', label: 'The days people have left now' },
  { id: 'policy', label: 'The new rules, as if they had applied since the leave year began' },
]

export function livePreviewFixture(over: Partial<LivePreview> = {}): LivePreview {
  return {
    ready: true,
    blockers: [],
    people: 124,
    modes: OPENING_MODES,
    default_mode: 'legacy',
    opening: [
      { person: 'Priya Shah', leave_type: 'Casual leave', remaining: 12, by_policy: 21 },
      { person: 'Ravi Menon', leave_type: 'Casual leave', remaining: 9, by_policy: 11 },
    ],
    differences: [{ person: 'Ravi Menon', leave_type: 'Casual leave', old: 9, new: 11, reason: 'The new rule counts his joining month' }],
    ...over,
  }
}

type Handlers = {
  [K in keyof MasterSetupClient]?: (...args: Parameters<MasterSetupClient[K]>) => ReturnType<MasterSetupClient[K]>
}

/** A refusal as the server writes it: 422 and a sentence for each field path. */
export function refusal(errors: Record<string, string>, status = 422): PlatformApiError {
  return new PlatformApiError('The change was refused.', status, Object.fromEntries(Object.entries(errors).map(([path, sentence]) => [path, [sentence]])))
}

export function createFakeClient(handlers: Handlers = {}) {
  const calls: Call[] = []

  const record = <K extends keyof MasterSetupClient>(name: K, args: unknown[], signal?: AbortSignal) => calls.push({ name, args, signal })

  const client: MasterSetupClient = {
    getAreas: async (module, signal) => {
      record('getAreas', [module], signal)
      return handlers.getAreas ? handlers.getAreas(module, signal) : areasFixture()
    },
    getArea: async (key, signal) => {
      record('getArea', [key], signal)
      return handlers.getArea ? handlers.getArea(key, signal) : detailFixture()
    },
    getHistory: async (key, scope, signal) => {
      record('getHistory', [key, scope], signal)
      return handlers.getHistory ? handlers.getHistory(key, scope, signal) : historyFixture()
    },
    getImpact: async (key, scope, signal): Promise<ImpactResult> => {
      record('getImpact', [key, scope], signal)
      if (handlers.getImpact) return handlers.getImpact(key, scope, signal)

      if (scope.scope_type === 'organisation') return { people: 124, names: ['Anita Joshi', 'Ravi Menon'], total_people: 124, applies_to: 'everyone' }
      if (scope.scope_type === 'department') return String(scope.scope_id) === '5' ? { people: 12, names: ['Priya Shah'], total_people: 12, applies_to: 'the Sales department' } : { people: 8, names: ['Dev Patel'], total_people: 8, applies_to: 'the Support department' }
      if (scope.scope_type === 'grade') return { people: 6, names: ['Asha Patel'], total_people: 6, applies_to: `grade ${GRADES.find((grade) => grade.code === String(scope.scope_id))?.label ?? scope.scope_id}` }

      return { people: 3, names: ['Meera Iyer'], total_people: 3, applies_to: scope.scope_type === 'category' ? 'Contract staff' : 'Priya Shah' }
    },
    getWhy: async (key, query, signal): Promise<ResolveResult> => {
      record('getWhy', [key, query], signal)
      if (handlers.getWhy) return handlers.getWhy(key, query, signal)

      return { source: 'department', has_policy: true, version: 3, considered: [], applies_to: 'the Sales department', sentences: [] }
    },
    previewPolicy: async (key, body, signal): Promise<PreviewResult> => {
      record('previewPolicy', [key, body], signal)
      return handlers.previewPolicy ? handlers.previewPolicy(key, body, signal) : previewFor(body)
    },
    saveChange: async (key, body: SaveRequest): Promise<SaveResult> => {
      record('saveChange', [key, body])
      return handlers.saveChange ? handlers.saveChange(key, body) : { version: 3, sentences: sentencesFixture(), applies_to: 'everyone' }
    },
    searchPeople: async (q, signal) => {
      record('searchPeople', [q], signal)
      return handlers.searchPeople ? handlers.searchPeople(q, signal) : PEOPLE.filter((person) => person.name.toLowerCase().includes(q.trim().toLowerCase()))
    },
    getLivePreview: async (key, signal) => {
      record('getLivePreview', [key], signal)
      return handlers.getLivePreview ? handlers.getLivePreview(key, signal) : livePreviewFixture()
    },
    turnOn: async (key, from, opening) => {
      record('turnOn', [key, from, opening])
      return handlers.turnOn ? handlers.turnOn(key, from, opening) : { live: { live: true, from }, opening_mode: opening ?? null }
    },
    turnOff: async (key) => {
      record('turnOff', [key])
      return handlers.turnOff ? handlers.turnOff(key) : {}
    },
  }

  return {
    client,
    calls,
    callsTo: (name: keyof MasterSetupClient) => calls.filter((call) => call.name === name),
  }
}

export type FakeClient = ReturnType<typeof createFakeClient>
