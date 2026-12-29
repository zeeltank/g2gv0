/**
 * What the Daily agents drawer says and decides, with no screen in it so it can be tested alone. The components render these; they do not invent words.
 *
 * Rules the words keep: a state is a word with its meaning in a sentence, never only a colour; an agent that posts without anyone checking says so in plain words; a time that
 * is not known is said not to be; and a run that did not finish gives the server's own one-sentence reason, never a code.
 */
import { RUN_STATUS_LABEL, STEP_LABEL, isRunWorking, runTimeLabel, weekdaysSummary } from '@/lib/social/agent-words'
import type { SocialAccount, SocialPlatform } from '@/services/social'
import type { AgentRun, AgentRunSummary, DailyAgent } from '@/services/social/agent'

/**
 * How often the drawer asks the server again, in milliseconds: every 3 s while an agent has a run being worked on, every 15 s otherwise. A plain object so that a test can
 * shorten the pace before it mounts the drawer; nothing in the screen changes it.
 */
export const POLL = { working: 3000, idle: 15000 }

/** How many runs the History section lists. */
export const HISTORY_LIMIT = 20

export const DRAWER_TITLE = 'Daily agents'
export const DRAWER_INTRO = 'Each agent writes a post for its products every day. By default the post waits for someone to approve it.'
export const EMPTY_TITLE = 'No daily agent yet'
export const EMPTY_TEXT = 'Open New post, choose “Let the agent write it” and switch on “Repeat every day”.'
export const AUTO_CAUTION = 'Posts without anyone checking. Pause it to stop.'
export const NO_PRODUCTS = 'The agent picks'
export const NOT_RUN_YET = 'It has not run yet.'
export const NO_HISTORY = 'This agent has not run yet.'
export const NO_RUN_PLANNED = 'No run is planned.'
export const PAUSED_NEXT = 'Paused: it does not run until you resume it.'
export const NO_DAY_CHOSEN = 'No day is chosen, so it never runs.'
export const NO_ACCOUNT_CHOSEN = 'No account is chosen.'
export const LIST_FAILED = 'The daily agents could not be opened.'
export const REFRESH_FAILED = 'The list could not be read again. What is shown may be out of date.'
export const NO_ACCESS = 'Your role does not have access to the daily agents.'

// ── the list ──────────────────────────────────────────────────────────────────

/** Agents that are on first, then by name (letters before case, numbers in order: "Agent 2" before "Agent 10"), then by id so the order never jumps between two reads. */
export function sortAgents(agents: readonly DailyAgent[]): DailyAgent[] {
  return [...agents].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    const byName = a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true })
    return byName !== 0 ? byName : a.id - b.id
  })
}

/** "Every day at 10:00 Asia/Kolkata", "Mon to Fri at 09:30 Asia/Kolkata". */
export function scheduleLine(agent: Pick<DailyAgent, 'weekdays' | 'run_time' | 'timezone'>): string {
  const days = weekdaysSummary(agent.weekdays)
  return days === 'Never' ? NO_DAY_CHOSEN : `${days} at ${runTimeLabel(agent.run_time, agent.timezone)}`
}

/** "The agent picks" or the product names. The agent carries keys; the names come from the products list when it has been read, and a readable form of the key until then. */
export function productsLine(keys: readonly string[], labels: Readonly<Record<string, string>> = {}): string {
  if (keys.length === 0) return NO_PRODUCTS
  return keys.map((key) => labels[key] || prettyKey(key)).join(', ')
}

/** "enterprise_brain" -> "Enterprise brain": only used while the real name is not known. */
export function prettyKey(key: string): string {
  const words = key.replace(/[_-]+/g, ' ').trim()
  return words === '' ? key : words.charAt(0).toUpperCase() + words.slice(1)
}

export interface AccountsView {
  /** Networks of the accounts that are still connected, without repeats. */
  platforms: SocialPlatform[]
  /** Names of the accounts that are still connected. */
  names: string[]
  /** Accounts the agent posts to that are no longer connected at all. */
  missing: number
  /** Connected accounts whose permission to publish needs renewing. */
  notReady: string[]
}

/** The agent's `connector_ids` read through the connected accounts. */
export function accountsView(agent: Pick<DailyAgent, 'connector_ids'>, accounts: readonly SocialAccount[]): AccountsView {
  const found = agent.connector_ids.map((id) => accounts.find((account) => account.id === id)).filter((account): account is SocialAccount => Boolean(account))
  return {
    platforms: Array.from(new Set(found.map((account) => account.platform))),
    names: Array.from(new Set(found.map((account) => account.name))),
    missing: agent.connector_ids.length - found.length,
    notReady: found.filter((account) => !account.ready).map((account) => account.name),
  }
}

/** The one sentence that says why an agent's accounts may not work, or null when they are fine. */
export function accountsCaution(agent: Pick<DailyAgent, 'connector_ids'>, view: AccountsView): string | null {
  if (agent.connector_ids.length === 0) return NO_ACCOUNT_CHOSEN
  const parts: string[] = []
  if (view.missing > 0) parts.push(`${view.missing} ${view.missing === 1 ? 'account is' : 'accounts are'} no longer connected.`)
  if (view.notReady.length > 0) parts.push(`Publishing needs renewing for ${view.notReady.join(', ')}.`)
  return parts.length > 0 ? parts.join(' ') : null
}

// ── when ──────────────────────────────────────────────────────────────────────

/** The calendar day (as a day count) an instant falls on in a time zone: two instants on the same local day give the same number. */
function dayNumber(date: Date, timeZone: string | undefined): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date)
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return Math.floor(Date.UTC(value('year'), value('month') - 1, value('day')) / 86_400_000)
}

function whenIn(at: Date, now: Date, timeZone: string | undefined): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? ''
  const time = `${part('hour')}:${part('minute')}`
  const ahead = dayNumber(at, timeZone) - dayNumber(now, timeZone)
  if (ahead === 0) return `Today ${time}`
  if (ahead === 1) return `Tomorrow ${time}`
  if (ahead >= 2 && ahead <= 6) return `${part('weekday')} ${time}`
  return `${part('weekday')} ${part('day')} ${part('month')}, ${time}`
}

/**
 * "Next: Tue 10:00". Said in the agent's own time zone, the one its schedule line names, so the two never seem to disagree. A paused agent has no next run, and a time the
 * server did not give (or gave in a form that is not a date) is said not to be known.
 */
export function nextRunLabel(agent: Pick<DailyAgent, 'status' | 'next_run_at' | 'timezone'>, now: Date): string {
  if (agent.status === 'paused') return PAUSED_NEXT
  const at = agent.next_run_at ? new Date(agent.next_run_at) : null
  if (!at || Number.isNaN(at.getTime())) return NO_RUN_PLANNED
  try {
    return `Next: ${whenIn(at, now, agent.timezone || undefined)}`
  } catch {
    // a zone name this browser does not know: say it in the viewer's own zone rather than not at all
    return `Next: ${whenIn(at, now, undefined)}`
  }
}

// ── the last run ──────────────────────────────────────────────────────────────

export type RunTone = 'none' | 'working' | 'attention' | 'good' | 'bad'

/** How the last run reads at a glance: working, waiting for a person (`ready`), done, or did not finish. No run at all is `none`. */
export function lastRunTone(run: Pick<AgentRunSummary, 'status'> | null): RunTone {
  if (!run) return 'none'
  if (isRunWorking(run.status)) return 'working'
  if (run.status === 'ready') return 'attention'
  return run.status === 'done' ? 'good' : 'bad'
}

/** The sentence under a run that did not finish: the server's own, or a plain one when it gave none. Null for a run that did not fail. */
export function runErrorSentence(run: Pick<AgentRunSummary, 'status' | 'error'>): string | null {
  if (run.status !== 'failed' && !run.error) return null
  const sentence = run.error?.message?.trim()
  return sentence ? sentence : 'The run did not finish and no reason was given.'
}

/** What a run is called in a list: its headline, or what it was doing when there is none. */
export function runHeadline(run: Pick<AgentRunSummary, 'status' | 'headline'>): string {
  const headline = run.headline?.trim()
  if (headline) return headline
  if (run.status === 'failed') return 'Nothing was written'
  return isRunWorking(run.status) ? RUN_STATUS_LABEL[run.status] : 'No headline'
}

/** The short form of a whole run, as the list of agents carries it. */
export function runToSummary(run: AgentRun): AgentRunSummary {
  return {
    id: run.id,
    status: run.status,
    source: run.source,
    agent_id: run.agent_id,
    product_label: run.product?.label ?? null,
    headline: run.draft?.headline ?? null,
    image_provider: run.picture?.provider ?? null,
    post: run.post,
    error: run.error,
    created_at: run.created_at,
  }
}

/**
 * One line for a run that is being worked on, from its real steps: "Making the picture… step 2 of 3." and the step's own note when it has one ("Hugging Face credit is
 * finished, so the card is used."). A step the run does not need (no video wanted) is not counted. A finished run says how it ended.
 */
export function progressLine(run: Pick<AgentRun, 'status' | 'steps' | 'error'>): string {
  if (run.status === 'failed') return run.error?.message?.trim() || 'The run did not finish and no reason was given.'
  if (run.status === 'done' || run.status === 'ready') return RUN_STATUS_LABEL[run.status]
  const counted = run.steps.filter((step) => step.state !== 'skipped')
  const position = counted.findIndex((step) => step.state === 'working')
  if (position < 0) return `${RUN_STATUS_LABEL[run.status]}…`
  const step = counted[position]
  const note = step.note?.trim()
  return `${STEP_LABEL[step.key]}… step ${position + 1} of ${counted.length}.${note ? ` ${note}` : ''}`
}

/**
 * Which run the last-run area shows. While the run this person started from the row is worked on, that run (it carries the steps). Once it has ended, the list's own summary of it
 * (the list also carries what happens to the post afterwards). And whenever the list has a newer run than the one this person started, the list's.
 */
export function shownRun(last: AgentRunSummary | null, live: AgentRun | null): AgentRunSummary | null {
  if (!live) return last
  if (isRunWorking(live.status)) return last && last.id > live.id ? last : runToSummary(live)
  return last && last.id >= live.id ? last : runToSummary(live)
}

/** The line under a run that is being worked on: the detailed one when this person is following it, the plain status otherwise. Null when nothing is being worked on. */
export function runProgress(shown: Pick<AgentRunSummary, 'id' | 'status'> | null, live: AgentRun | null): string | null {
  if (!shown || !isRunWorking(shown.status)) return null
  return live && live.id === shown.id ? progressLine(live) : `${RUN_STATUS_LABEL[shown.status]}…`
}

/** True while at least one agent's last run is being worked on: the list is then read every few seconds instead of every fifteen. */
export function anyRunWorking(agents: readonly DailyAgent[] | null): boolean {
  return Boolean(agents?.some((agent) => agent.last_run && isRunWorking(agent.last_run.status)))
}

/** The pace the list is read at right now. */
export function pollDelay(agents: readonly DailyAgent[] | null): number {
  return anyRunWorking(agents) ? POLL.working : POLL.idle
}

// ── what a button does ────────────────────────────────────────────────────────

/** Pause when it is on, Resume when it is paused: the label, the status to ask for, and the words while it is being saved. */
export function statusSwitch(agent: Pick<DailyAgent, 'status'>): { next: 'active' | 'paused'; label: string; busy: string } {
  return agent.status === 'active'
    ? { next: 'paused', label: 'Pause', busy: 'Pausing…' }
    : { next: 'active', label: 'Resume', busy: 'Resuming…' }
}

/** The sentence after the server changed an agent's status, from the agent as the server now has it. */
export function statusNotice(agent: Pick<DailyAgent, 'name' | 'status' | 'next_run_at' | 'timezone'>, now: Date): string {
  return agent.status === 'paused'
    ? `“${agent.name}” is paused. It does not run until you resume it.`
    : `“${agent.name}” is on again. ${nextRunLabel(agent, now)}`
}

/** The question before "Run now" on an agent that posts without anyone checking: the one click that could put an unread post in front of the public. */
export function runAutoWords(agent: Pick<DailyAgent, 'name'>): { title: string; description: string; label: string } {
  return {
    title: `Run “${agent.name}” now?`,
    description: 'This agent posts without anyone checking, so the post it writes can go out without being read first. Pause it instead if you want to read posts before they go out.',
    label: 'Run now',
  }
}

/** The question before an agent is deleted: what it costs, in plain words. */
export function deleteWords(agent: Pick<DailyAgent, 'name'>): { title: string; description: string; label: string } {
  return {
    title: `Delete “${agent.name}”?`,
    description: 'It stops writing posts and cannot be brought back. Posts it already made stay in Social Media Publishing.',
    label: 'Delete agent',
  }
}
