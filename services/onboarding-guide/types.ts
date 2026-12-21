/**
 * Platform Services > Onboarding: the shapes of `/api/platform/onboarding/*`.
 *
 * Mirrors section 6 of `Docs/platform-services/onboarding/CONTRACT.md` in hp_erp, field for field. If the contract changes, it changes THERE first and this file follows; a field
 * added here that the contract does not name is a field the server may never send.
 *
 * Three rules from the contract that the screen depends on:
 * - Nothing about a step the person may not open is ever in a response, so there is nothing to hide on this side: whatever arrives is theirs.
 * - `status` is worked out by the server from real records at request time. A `done` step cannot be marked done by hand (422), and the screen never changes it itself.
 * - There is no percentage. The screen writes "3 of 8" from `done` and `total`.
 */

/** The seven module journeys, plus `platform`, which only the central page offers. */
export type OnboardingModule = 'organization' | 'hrms' | 'talent' | 'lms' | 'competency' | 'task' | 'crm' | 'platform'

/** What sort of step it is: `setup` is configuring something, `use` is a first real action. It does NOT decide the tab: the scope does (a `use` step can be shared by the organisation). */
export type StepKind = 'setup' | 'use'

/** `org`: shared by the whole organisation, shown on "Organisation setup". `user`: this person only, shown on "My start". */
export type StepScope = 'org' | 'user'

/** `waiting`: a step it follows is not done yet (`waitingOn` names it). `skipped` is never counted as done. */
export type StepStatus = 'done' | 'todo' | 'waiting' | 'skipped'

/** What a person can do to a step by hand. Only steps the server marks `canSkip` / `canAcknowledge` accept the first two; `reopen` undoes either. */
export type StepAction = 'skip' | 'acknowledge' | 'reopen'

/** The only reason a response carries no journeys: the account has no role the guide can read. */
export type ViewerNotice = 'no_role'

export interface OnboardingViewer {
  /** The role key, for example `hr_manager`. Kept for tests and links; the screen shows `roleLabel`. */
  role: string
  roleLabel: string
  /** May open the People tab. */
  canManage: boolean
  notice: ViewerNotice | null
}

/** "n of m" for one group of steps. `skipped` steps are not in `total`. */
export interface OnboardingProgress {
  done: number
  total: number
  skipped: number
}

export interface NextStepRef {
  key: string
  title: string
  scope: StepScope
}

export interface JourneySummary {
  module: OnboardingModule
  title: string
  blurb: string
  /** The person has not opened this journey yet. */
  isNew: boolean
  /** The steps whose scope is `org`: shared by the whole organisation (CONTRACT.md section 11: grouped by scope, not by kind). */
  setup: OnboardingProgress
  /** The steps whose scope is `user`: this person's own. */
  mine: OnboardingProgress
  /** The first step still to do, or null when nothing is left. */
  next: NextStepRef | null
}

export interface OnboardingOverview {
  viewer: OnboardingViewer
  journeys: JourneySummary[]
}

export interface StepProgress {
  have: number
  need: number
}

/** Where the primary button goes. `link` is a screen address of the product: a menu link that still has to be turned into this person's own path, or an application route. */
export interface StepActionLink {
  label: string
  link: string
}

export interface WaitingOn {
  key: string
  title: string
}

/** The manual state a step carries (skipped, or acknowledged by hand). `at` is an ISO time. */
export interface StepState {
  status: 'skipped' | 'acknowledged'
  by: string | null
  at: string | null
  note: string | null
}

export interface JourneyStep {
  key: string
  kind: StepKind
  scope: StepScope
  title: string
  /** Why the step matters, one sentence. */
  why: string
  /** What the system looks for, for example "At least one leave type exists". */
  doneWhen: string
  status: StepStatus
  /** What the system found, for example "4 leave types". */
  detail: string | null
  progress: StepProgress | null
  action: StepActionLink
  waitingOn: WaitingOn | null
  canSkip: boolean
  canAcknowledge: boolean
  state: StepState | null
}

export interface Journey {
  module: OnboardingModule
  title: string
  blurb: string
  steps: JourneyStep[]
}

export interface PersonProgress {
  id: number
  name: string
  roleLabel: string
  done: number
  total: number
  /** The title of the person's next step, or null. */
  next: string | null
}

export interface PeoplePage {
  people: PersonProgress[]
  page: number
  pages: number
  total: number
}
