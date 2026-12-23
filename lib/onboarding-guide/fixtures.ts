/**
 * Test support: builders for the shapes of `/api/platform/onboarding/*` (CONTRACT.md section 6). Imported only by tests.
 *
 * The defaults are one plausible step and one plausible journey in the contract's own words, so a test overrides only what it is about.
 */
import type {
  Journey, JourneyStep, JourneySummary, OnboardingOverview, OnboardingProgress, OnboardingViewer, PeoplePage, PersonProgress,
} from '@/services/onboarding-guide/types'

export const progress = (done: number, total: number, skipped = 0): OnboardingProgress => ({ done, total, skipped })

export const viewer = (over: Partial<OnboardingViewer> = {}): OnboardingViewer => ({
  role: 'hr_manager',
  roleLabel: 'HR manager',
  canManage: false,
  notice: null,
  ...over,
})

export const step = (over: Partial<JourneyStep> = {}): JourneyStep => ({
  key: 'hrms.leave_types',
  kind: 'setup',
  scope: 'org',
  title: 'Add your leave types',
  why: 'Employees cannot apply for leave until a type exists.',
  doneWhen: 'At least one leave type exists',
  status: 'todo',
  detail: null,
  progress: null,
  action: { label: 'Open leave types', link: '/module/hrit-solutions/leave-management/leave-configuration' },
  waitingOn: null,
  canSkip: false,
  canAcknowledge: false,
  state: null,
  ...over,
})

/**
 * A step of kind `use` that belongs to the whole organisation: the Talent hiring steps are these (CONTRACT.md section 11). It sits on "Organisation setup" because of its scope,
 * whatever its kind says.
 */
export const useOrgStep = (over: Partial<JourneyStep> = {}): JourneyStep => step({
  key: 'talent.first_job',
  kind: 'use',
  scope: 'org',
  title: 'Post your first job',
  why: 'Candidates can only apply once a job is open.',
  doneWhen: 'At least one job is open',
  action: { label: 'Open job postings', link: '/module/talent-management/recruitment' },
  ...over,
})

/** The other way round: a step of kind `setup` that is the person's own. It sits on "My start". */
export const setupUserStep = (over: Partial<JourneyStep> = {}): JourneyStep => step({
  key: 'hrms.my_bank',
  kind: 'setup',
  scope: 'user',
  title: 'Add your bank details',
  why: 'Payroll needs them to pay you.',
  doneWhen: 'Your bank details are filled in',
  action: { label: 'Open my profile', link: '/profile' },
  ...over,
})

export const summary = (over: Partial<JourneySummary> = {}): JourneySummary => ({
  module: 'hrms',
  title: 'HRMS',
  blurb: 'Leave, attendance, payroll',
  isNew: false,
  setup: progress(3, 8),
  mine: progress(1, 3),
  next: { key: 'hrms.holidays', title: 'Add your holidays', scope: 'org' },
  ...over,
})

export const overview = (journeys: JourneySummary[], over: Partial<OnboardingViewer> = {}): OnboardingOverview => ({ viewer: viewer(over), journeys })

export const journey = (steps: JourneyStep[], over: Partial<Journey> = {}): Journey => ({
  module: 'hrms',
  title: 'HRMS',
  blurb: 'Leave, attendance, payroll',
  steps,
  ...over,
})

export const person = (over: Partial<PersonProgress> = {}): PersonProgress => ({
  id: 12,
  name: 'Asha Patel',
  roleLabel: 'Employee',
  done: 1,
  total: 3,
  next: 'Apply for your first leave',
  ...over,
})

export const peoplePage = (people: PersonProgress[], over: Partial<PeoplePage> = {}): PeoplePage => ({ people, page: 1, pages: 1, total: people.length, ...over })
