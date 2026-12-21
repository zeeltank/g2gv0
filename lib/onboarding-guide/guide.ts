/**
 * What the Onboarding screen decides, without a browser: which tabs and journeys to offer, which step is next, the words for a status, the "Found ..." line, the progress text,
 * where a step's button goes, and how the return bar recognises a step in the address.
 *
 * Everything here is a function of what `/api/platform/onboarding/*` sent. Nothing is remembered and nothing is worked out that the server owns: whether a step is done is the
 * server's answer (`status`), never a guess made here, which is why there is no function in this file that turns one step into another status.
 */
import type {
  Journey, JourneyStep, JourneySummary, OnboardingModule, OnboardingOverview, OnboardingProgress, StepScope, StepStatus,
} from '@/services/onboarding-guide/types'

// ── tabs ──────────────────────────────────────────────────────────────────────

export type GuideTab = 'start' | 'setup' | 'people'

/** Every tab the screen can have, in order. The first is the default the address leaves out. */
export const GUIDE_TABS: readonly GuideTab[] = ['setup', 'start', 'people']

export const TAB_LABEL: Record<GuideTab, string> = {
  start: 'My start',
  setup: 'Organisation setup',
  people: 'People',
}

/**
 * Which steps each of the two journey tabs lists: by SCOPE, not by kind (CONTRACT.md section 11). "Organisation setup" is the steps shared by the whole organisation (`org`, the
 * overview's `setup` group); "My start" is the person's own (`user`, the `mine` group). A step of kind `use` can be an organisation step (the Talent hiring steps are), so the
 * kind says what sort of step it is and the scope says which tab it sits on.
 */
export const SCOPE_OF_TAB: Record<'start' | 'setup', StepScope> = { start: 'user', setup: 'org' }

export const hasStepsOf = (progress: OnboardingProgress): boolean => progress.total + progress.skipped > 0

/**
 * The tabs this person is offered, in order. A journey tab is offered only when the person has at least one step of that scope to see, so nobody is handed a tab that is empty
 * for them: "My start" when a journey has a step of the person's own (scope `user`), "Organisation setup" when one has a step shared by the organisation (scope `org`); a skipped step still counts, it is still theirs to see. "People" is
 * the management view: only when the server says the viewer may manage. A viewer with a notice (no role) has nothing to open, so no tabs at all.
 */
export function tabsFor(overview: OnboardingOverview | null): GuideTab[] {
  if (!overview || overview.viewer.notice !== null) return []

  // Organisation setup comes first for anyone who has it: a person who may configure the organisation starts there, and the first tab is the one the page opens on. A person
  // with only their own first steps (an ordinary employee) simply has "My start" first.
  const tabs: GuideTab[] = []
  if (overview.journeys.some((journey) => hasStepsOf(journey.setup))) tabs.push('setup')
  if (overview.journeys.some((journey) => hasStepsOf(journey.mine))) tabs.push('start')
  if (overview.viewer.canManage) tabs.push('people')

  return tabs
}

// ── journeys ──────────────────────────────────────────────────────────────────

export const progressOf = (journey: JourneySummary, tab: 'start' | 'setup'): OnboardingProgress => (tab === 'setup' ? journey.setup : journey.mine)

/** A group still has something to do when fewer steps are done than there are (skipped steps are not counted in `total`). */
export const isUnfinished = (progress: OnboardingProgress): boolean => progress.done < progress.total

/**
 * The journeys listed for a tab: only those with at least one step on that tab, the ones with something left first, each group in the order the server gave.
 */
export function journeysForTab(journeys: readonly JourneySummary[], tab: 'start' | 'setup'): JourneySummary[] {
  const shown = journeys.filter((journey) => hasStepsOf(progressOf(journey, tab)))

  return [...shown.filter((journey) => isUnfinished(progressOf(journey, tab))), ...shown.filter((journey) => !isUnfinished(progressOf(journey, tab)))]
}

/** The journey the page opens on: the one asked for in the address when the person has it, else the first one listed. */
export function pickJourney(listed: readonly JourneySummary[], asked: string | null): OnboardingModule | null {
  return listed.find((journey) => journey.module === asked)?.module ?? listed[0]?.module ?? null
}

/** The first journey after `current` in the list that still has something to do, for the "all done, next is ..." line. */
export function nextUnfinished(listed: readonly JourneySummary[], current: OnboardingModule | null, tab: 'start' | 'setup'): JourneySummary | null {
  return listed.find((journey) => journey.module !== current && isUnfinished(progressOf(journey, tab))) ?? null
}

/** Journeys the person has not opened yet, as the plain count the list shows. */
export const unopenedCount = (journeys: readonly JourneySummary[]): number => journeys.filter((journey) => journey.isNew).length

// ── progress words ────────────────────────────────────────────────────────────

/** "3 of 8". Never a percentage: the contract gives counts and the screen writes counts. */
export const progressFraction = (progress: Pick<OnboardingProgress, 'done' | 'total'>): string => `${progress.done} of ${progress.total}`

/** "3 of 8 done", with the skipped steps named apart, never folded in: "3 of 8 done, 1 skipped". */
export function progressSentence(progress: OnboardingProgress): string {
  if (progress.total === 0) return progress.skipped > 0 ? `Nothing left, ${progress.skipped} skipped` : 'Nothing to do'

  return `${progress.done} of ${progress.total} done${progress.skipped > 0 ? `, ${progress.skipped} skipped` : ''}`
}

/** The filled part of the thin bar, 0 to 1. A group with no steps has none. */
export const barShare = (progress: OnboardingProgress): number => (progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0)

// ── steps ─────────────────────────────────────────────────────────────────────

export const STATUS_LABEL: Record<StepStatus, string> = {
  done: 'Done',
  todo: 'To do',
  waiting: 'Waiting',
  skipped: 'Skipped',
}

/** The status written as text, always next to the checkbox. A waiting step names what it waits for. */
export function statusText(step: Pick<JourneyStep, 'status' | 'waitingOn'>): string {
  if (step.status === 'waiting') return step.waitingOn ? `Waiting on ${step.waitingOn.title}` : STATUS_LABEL.waiting

  return STATUS_LABEL[step.status]
}

/**
 * The line that says what the system found: `Found 3 departments`. It reads `detail` as the server wrote it.
 *  - A detail that starts with a figure is a count, so it follows "Found" ("Found 4 leave types").
 *  - Any other sentence is already a whole sentence and is shown as it is ("Still blank: address, industry", "Filled in"); putting "Found" in front of it reads wrongly.
 *  - Without a detail, a step that counts says how far it is ("Found 1 of 2"), but only once there is something to count: at zero the "Done when ..." line already says what is
 *    needed, and "Found 0 of 1" means nothing to a person (the 1 is a table row).
 * A step that has nothing to count (a manual one) has no line.
 */
export function foundLine(step: Pick<JourneyStep, 'detail' | 'progress'>): string | null {
  const detail = step.detail?.trim()
  if (detail) return /^\d/.test(detail) ? `Found ${detail}` : detail
  if (step.progress && step.progress.have > 0) return `Found ${step.progress.have} of ${step.progress.need}`

  return null
}

/** `Done when at least one leave type exists`: the server's `doneWhen` with its first word lowered, unless that word is an acronym or a name ("HR ..."). */
export function doneWhenLine(doneWhen: string): string | null {
  const text = doneWhen.trim().replace(/\.$/, '')
  if (!text) return null

  const lowered = /^[A-Z][a-z]/.test(text) ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : text

  return `Done when ${lowered}`
}

/** "n of m" worked out from the steps on screen, so the sentence above a list always agrees with the list. Skipped steps are not in `total`, as in the contract. */
export function progressFromSteps(steps: readonly JourneyStep[]): OnboardingProgress {
  const skipped = steps.filter((step) => step.status === 'skipped').length

  return { done: steps.filter((step) => step.status === 'done').length, total: steps.length - skipped, skipped }
}

/** The steps on one tab of a journey: those whose scope the tab lists. */
export function stepsOfScope(journey: Journey | null, scope: StepScope): JourneyStep[] {
  return journey ? journey.steps.filter((step) => step.scope === scope) : []
}

/** The first step still to do. A waiting step is not next (something else comes first) and a skipped one is not asked for again. */
export const pickNextStep = (steps: readonly JourneyStep[]): JourneyStep | null => steps.find((step) => step.status === 'todo') ?? null

export interface SplitSteps {
  next: JourneyStep | null
  /** To do, waiting and skipped steps, in the server's order. Includes `next`. */
  open: JourneyStep[]
  /** Done steps, in the server's order. */
  completed: JourneyStep[]
}

export function splitSteps(steps: readonly JourneyStep[]): SplitSteps {
  return {
    next: pickNextStep(steps),
    open: steps.filter((step) => step.status !== 'done'),
    completed: steps.filter((step) => step.status === 'done'),
  }
}

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function dateOf(iso: string | null): string | null {
  if (!iso) return null
  const time = Date.parse(iso)

  return Number.isNaN(time) ? null : DATE.format(new Date(time))
}

/** Who set a step aside or marked it by hand, and when: "Skipped by Asha Patel on 21 Dec 2026". Null when the step carries no manual state. */
export function stateLine(step: Pick<JourneyStep, 'state'>): string | null {
  const { state } = step
  if (!state) return null

  const verb = state.status === 'skipped' ? 'Skipped' : 'Marked as done'
  const who = state.by ? ` by ${state.by}` : ''
  const when = dateOf(state.at)

  return `${verb}${who}${when ? ` on ${when}` : ''}`
}

/** What the People table says in the "Next step" column: the step's title, or why there is none. */
export function personNextText(person: { done: number; total: number; next: string | null }): string {
  if (person.next) return person.next
  if (person.total === 0) return 'No steps for this role'

  return person.done >= person.total ? 'Everything is done' : 'Nothing to do right now'
}

// ── where a step's button goes ────────────────────────────────────────────────

const CONCRETE_MODULE_ROUTE = /^\/module\/\d+(\/|$)/

/**
 * The address a step's button opens, or null when this person's menu has no such screen.
 *
 * `link` is the screen's address in the product. For a menu screen it is the stable menu link (`/module/hrit-solutions/leave-management/leave-configuration`), which only the
 * person's own menu can turn into a path (`resolveAccessLink`, which answers `/dashboard` when the person cannot see the screen: not a destination anybody asked for, so null here).
 * Anything that is not a menu link (`/platform-services/communication`) is an application route and is used as it is.
 */
export function resolveStepHref(link: string, resolveAccessLink: (link: string) => string): string | null {
  const trimmed = link.trim()
  if (!trimmed.startsWith('/')) return null

  const resolved = resolveAccessLink(trimmed)
  if (resolved && resolved !== '/dashboard') return resolved
  if (trimmed === '/dashboard') return trimmed
  if (CONCRETE_MODULE_ROUTE.test(trimmed)) return trimmed
  if (!trimmed.startsWith('/module/')) return trimmed

  return null
}

/** Marks an address as opened from a step, so the screen it leads to can show the way back. */
export function withReturnMarker(href: string, stepKey: string): string {
  const hash = href.indexOf('#')
  const base = hash === -1 ? href : href.slice(0, hash)
  const tail = hash === -1 ? '' : href.slice(hash)

  return `${base}${base.includes('?') ? '&' : '?'}ob=${encodeURIComponent(stepKey)}${tail}`
}

// ── the return bar ────────────────────────────────────────────────────────────

/** A step key as the catalogue writes it: the module, a dot, then the step (`hrms.leave_types`). At most 96 characters (the width of the stored key). */
const STEP_KEY = /^([a-z]+)\.[a-z0-9_.-]+$/

const MODULES: readonly string[] = ['organization', 'hrms', 'talent', 'lms', 'competency', 'task', 'crm', 'platform']

/** The step key an address names in `?ob=`, or null when it is missing or is not a key the guide could have written. */
export function parseReturnKey(value: string | null | undefined): string | null {
  if (!value || value.length > 96) return null
  const match = STEP_KEY.exec(value)

  return match && MODULES.includes(match[1]) ? value : null
}

/** The journey a step key belongs to. */
export const moduleOfStepKey = (key: string): OnboardingModule => key.slice(0, key.indexOf('.')) as OnboardingModule

export const GUIDE_PATH = '/platform-services/onboarding'

/**
 * The address of the guide for one journey and tab. In a module's own strip (`pinned`) the module is pinned with `?module=` and the list is not drawn; on the central page the
 * journey is chosen with `?journey=`. The first tab (Organisation setup) is the default and is left out of the address.
 */
export function guideHref(options: { module: OnboardingModule; tab?: GuideTab; pinned?: boolean }): string {
  const params = new URLSearchParams()
  if (options.pinned) params.set('module', options.module)
  if (options.tab && options.tab !== GUIDE_TABS[0]) params.set('tab', options.tab)
  if (!options.pinned) params.set('journey', options.module)
  const query = params.toString()

  return query ? `${GUIDE_PATH}?${query}` : GUIDE_PATH
}

/** The tab a step belongs under: an organisation step on Organisation setup, a personal one on My start. */
export const tabOfScope = (scope: StepScope): 'start' | 'setup' => (scope === 'org' ? 'setup' : 'start')
