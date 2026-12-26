import type {
  AgentEnvelope, AgentEvidenceRef, AgentOrgState, AgentProposal, AgentRunsResponse, AgentRunSummary, AgentTraceStep, AutonomyAction, AutonomyCounts, AutonomyState,
  ProposalCounts, ProposalsPage, QueuedProposal,
} from '../../services/agent/types'
import type { RunOrganisation, RunWithOrganisation } from './run-links'

/** Data for the agent screens' tests, shaped exactly as hp_erp's AgentPresenter writes it. */

export const ORG_ID = 7
export const NOW = '2026-11-03T15:22:57+00:00'

export const SIGNAL: AgentEvidenceRef = { type: 'signal', id: '39', label: 'Hillcrest is opening a new CBSE campus', url: '/signals?status=all&q=Hillcrest' }
export const CRM_ORG: AgentEvidenceRef = { type: 'crm_organization', id: '135', label: 'Hillcrest Academy', url: '/module/crm/marketing/organizations/135' }
export const DEAL: AgentEvidenceRef = { type: 'gtm_deal', id: '125', label: 'Hillcrest Academy - Opportunity', url: '/gtm/deals/125' }
export const SELF: AgentEvidenceRef = { type: 'org_account', id: String(ORG_ID), label: 'Hillcrest Academy', url: `/module/crm/organisation-360/${ORG_ID}` }
export const PAIR: AgentEvidenceRef = { type: 'link_suggestion', id: 'crm_organization:135|g2g_company:77', label: 'Possible link: Hillcrest Academy Pvt', url: `/module/crm/organisation-360/${ORG_ID}` }

export function proposal(over: Partial<AgentProposal> = {}): AgentProposal {
  return {
    id: 1, run_id: 10, action: 'add_note', status: 'pending', summary: 'Add a note: Hiring a principal for the new campus.',
    payload: { text: 'Hiring a principal for the new campus.' }, reason: 'A fresh hiring signal is not in the notes yet.', evidence: [SIGNAL],
    applied_via: null, applied_at: null, decided_by: null, decided_by_name: null, decided_at: null, decision_note: null, result_ref: null, error: null,
    created_at: NOW, ...over,
  }
}

export const taskApplied = (over: Partial<AgentProposal> = {}) => proposal({
  id: 2, action: 'add_task', status: 'applied', applied_via: 'policy', applied_at: NOW, summary: 'Add a task: Call the trustee (due 2026-11-17)',
  payload: { title: 'Call the trustee', due_date: '2026-11-17' }, reason: 'Open deal with no next step.', evidence: [DEAL, CRM_ORG], result_ref: 'task_management_calendar_events:470', ...over,
})

export const linkPending = (over: Partial<AgentProposal> = {}) => proposal({
  id: 3, action: 'confirm_link', status: 'pending', summary: 'Confirm they are the same organisation: Hillcrest Academy and Hillcrest Academy Pvt',
  payload: { pair_key: PAIR.id, left: { type: 'crm_organization', id: 135, name: 'Hillcrest Academy' }, right: { type: 'g2g_company', id: 77, name: 'Hillcrest Academy Pvt' } },
  reason: 'Same name and the same city.', evidence: [PAIR, SELF], ...over,
})

export const dismissed = (over: Partial<AgentProposal> = {}) => proposal({
  id: 4, status: 'dismissed', decided_by: 5, decided_by_name: 'Anil Shah', decided_at: NOW, decision_note: 'Already knew this', summary: 'Add a note: Old news.', ...over,
})

export const failed = (over: Partial<AgentProposal> = {}) => proposal({
  id: 5, action: 'confirm_link', status: 'failed', error: 'Both organisations already have a record from the same source, so they cannot be one.',
  summary: 'Confirm they are the same organisation: A and B', ...over,
})

export const TRACE: AgentTraceStep[] = [
  { seq: 1, tool: 'read_context', outcome: 'read', deny_reason: null, proposal_id: null, result_ref: null, latency_ms: null },
  { seq: 2, tool: 'model_call', outcome: 'read', deny_reason: null, proposal_id: null, result_ref: null, latency_ms: 3921 },
  { seq: 3, tool: 'write_brief', outcome: 'applied', deny_reason: null, proposal_id: null, result_ref: 'g2g_agent_runs:10', latency_ms: null },
  { seq: 4, tool: 'add_task', outcome: 'applied', deny_reason: null, proposal_id: 2, result_ref: 'task_management_calendar_events:470', latency_ms: null },
  { seq: 5, tool: 'send_email', outcome: 'denied', deny_reason: 'unknown_tool', proposal_id: null, result_ref: null, latency_ms: null },
]

const ZERO: ProposalCounts = { pending: 0, applied: 0, dismissed: 0, failed: 0 }

export function runSummary(over: Partial<AgentRunSummary> = {}): AgentRunSummary {
  return {
    id: 10, agent_key: 'organisation', trigger: 'manual', status: 'completed', subject: { type: 'org_account', id: ORG_ID, name: 'Hillcrest Academy' },
    user_id: 5, user_name: 'Anil Shah', started_at: '2026-11-03T15:22:48+00:00', finished_at: '2026-11-03T15:22:57+00:00', provider: 'deepseek', model: 'deepseek-flash',
    input_tokens: 1232, output_tokens: 343, cost: 0.075, cost_currency: 'INR', tool_calls: 5, error_code: null, message: null,
    proposal_counts: { ...ZERO, applied: 1, pending: 2 }, ...over,
  }
}

/** The organisation the run is about, as hp_erp's AgentPresenter::runDetail writes it: the identity id, and the page of the CRM organisation (a different number, 135). */
export const RUN_ORGANISATION: RunOrganisation = { id: ORG_ID, name: 'Hillcrest Academy', href_hint: '/module/crm/marketing/organizations/135', removed: false }

export function run(over: Partial<RunWithOrganisation> = {}): RunWithOrganisation {
  return {
    ...runSummary(), organisation: RUN_ORGANISATION, brief: 'Hillcrest is opening a new campus and has an open deal with no next step. The only signal is fresh.', brief_evidence: [SIGNAL, DEAL],
    proposals: [taskApplied(), proposal(), linkPending()], trace: TRACE, ...over,
  }
}

export function orgState(over: Partial<AgentOrgState> = {}): AgentOrgState {
  return {
    org_account: { id: ORG_ID, name: 'Hillcrest Academy', has_crm_organization: true },
    can: { run: true, decide: true },
    agent: { enabled: true, unavailable_reason: null, runs_today: 1, daily_cap: 10, autonomy: { add_note: 'alone', add_task: 'alone', confirm_link: 'approval' } },
    last_run: run(), pending: [proposal(), linkPending()], recent: [taskApplied(), dismissed()], ...over,
  }
}

/** An organisation the agent has never run on. */
export const freshState = (over: Partial<AgentOrgState> = {}): AgentOrgState => orgState({ last_run: null, pending: [], recent: [], ...over })

export function runsResponse(rows: AgentRunSummary[] = [runSummary(), runSummary({ id: 9, status: 'unavailable', cost: null, cost_currency: null, message: 'No AI model is set up for your organisation, so the agent cannot run.', proposal_counts: { ...ZERO } })], over: Partial<AgentRunsResponse> = {}): AgentRunsResponse {
  return {
    status: 1, data: rows, meta: { page: 1, per_page: 20, total: rows.length, last_page: 1 },
    summary: { total: rows.length, completed: 1, failed: 0, unavailable: 1, running: 0, proposals_pending: 2, actions_applied: 1 }, ...over,
  }
}

// ── The waiting queue and the autonomy settings (S7b), shaped as hp_erp's AutonomySettings and AgentPresenter::queueRow write them ────────────────────

export const LEVELS = ['off', 'suggest', 'draft', 'approval', 'alone']
export const ZERO_COUNTS: AutonomyCounts = { proposed: 0, applied: 0, accepted: 0, dismissed: 0, failed: 0 }

const WORDS: Record<string, { label: string; description: string; default: string }> = {
  add_note: { label: 'Add a note', description: 'The agent writes a short note on the organisation, marked "Agent", that cites the records it rests on.', default: 'alone' },
  add_task: { label: 'Add a follow-up task', description: 'The agent adds a follow-up task with a due date, for the person who asked it to run.', default: 'alone' },
  confirm_link: { label: 'Confirm two records are the same organisation', description: 'The agent says that two records it found are one organisation, and they are joined into one.', default: 'approval' },
}

/** One action as the Autonomy tab shows it. With no `level` it is at its default, not overridden, with no change on record and no proposals in the last 30 days. */
export function autonomyAction(key: string, over: Partial<AutonomyAction> = {}): AutonomyAction {
  const words = WORDS[key] ?? { label: key, description: '', default: 'approval' }
  const level = over.level ?? words.default
  return {
    key, label: words.label, description: words.description, default: words.default, level, overridden: level !== words.default, levels: [...LEVELS],
    counts: { ...ZERO_COUNTS }, last_changed: null, ...over,
  }
}

export function autonomyState(over: Partial<AutonomyState> = {}): AutonomyState {
  return {
    kill_switch: { on: false, scope: null },
    actions: [
      autonomyAction('add_note', { counts: { proposed: 11, applied: 6, accepted: 2, dismissed: 2, failed: 1 } }),
      autonomyAction('add_task', { counts: { proposed: 1, applied: 0, accepted: 0, dismissed: 1, failed: 0 }, level: 'approval', last_changed: { at: '2026-11-03T15:22:57+00:00', by_name: 'Anil Shah' } }),
      autonomyAction('confirm_link'),
    ],
    can: { change: true },
    ...over,
  }
}

export const autonomyResponse = (over: Partial<AutonomyState> = {}): AgentEnvelope<AutonomyState> => ({ status: 1, data: autonomyState(over) })

/** A proposal of the tenant-wide queue: the organisation panel's proposal plus the action in words, the organisation and whether the caller may decide it. */
export function queuedProposal(over: Partial<QueuedProposal> = {}): QueuedProposal {
  return {
    ...proposal(), label: 'Add a note', organisation: { id: ORG_ID, name: 'Hillcrest Academy', href_hint: '/module/crm/marketing/organizations/135', removed: false },
    can: { decide: true }, ...over,
  }
}

export const queuedLink = (over: Partial<QueuedProposal> = {}): QueuedProposal => queuedProposal({
  ...linkPending(), label: 'Confirm two records are the same organisation', organisation: { id: 8, name: 'Greenfield Academy', href_hint: '/module/crm/marketing/organizations/140', removed: false }, ...over,
})

export function proposalsPage(rows: QueuedProposal[] = [queuedProposal(), queuedLink()], over: Partial<ProposalsPage['pagination']> = {}): AgentEnvelope<ProposalsPage> {
  return { status: 1, data: { rows, pagination: { page: 1, per_page: 25, total: rows.length, last_page: 1, ...over } } }
}
