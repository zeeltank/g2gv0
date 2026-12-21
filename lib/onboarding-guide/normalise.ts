/**
 * Reading what `/api/platform/onboarding/*` sends, tolerantly.
 *
 * The contract (CONTRACT.md section 6) says which fields may be null, and the server is built at the same time as this screen, so every field a screen draws is read through
 * here once. A missing nullable field becomes `null`, a missing list becomes `[]`, a missing flag becomes `false`; nothing is invented (no default title, no default status),
 * and a step with no key or no title is dropped, because a row the person cannot name or act on is worse than no row.
 */
import type {
  Journey, JourneyStep, JourneySummary, NextStepRef, OnboardingOverview, OnboardingProgress, OnboardingViewer, PeoplePage, PersonProgress, StepState, StepStatus,
} from '@/services/onboarding-guide/types'

type Raw = Record<string, unknown>

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const str = (value: unknown): string | null => (typeof value === 'string' ? value : null)
const text = (value: unknown): string => (typeof value === 'string' ? value : '')
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0)
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isObject) : [])

const STATUSES: readonly StepStatus[] = ['done', 'todo', 'waiting', 'skipped']

function progress(value: unknown): OnboardingProgress {
  const raw = isObject(value) ? value : {}

  return { done: count(raw.done), total: count(raw.total), skipped: count(raw.skipped) }
}

function nextRef(value: unknown): NextStepRef | null {
  if (!isObject(value) || typeof value.key !== 'string' || typeof value.title !== 'string') return null

  return { key: value.key, title: value.title, scope: value.scope === 'user' ? 'user' : 'org' }
}

export function normaliseViewer(value: unknown): OnboardingViewer {
  const raw = isObject(value) ? value : {}

  return {
    role: text(raw.role),
    roleLabel: text(raw.roleLabel),
    canManage: raw.canManage === true,
    notice: raw.notice === 'no_role' ? 'no_role' : null,
  }
}

export function normaliseOverview(value: unknown): OnboardingOverview {
  const raw = isObject(value) ? value : {}

  const journeys = list(raw.journeys)
    .filter((journey) => typeof journey.module === 'string' && typeof journey.title === 'string')
    .map((journey): JourneySummary => ({
      module: journey.module as JourneySummary['module'],
      title: text(journey.title),
      blurb: text(journey.blurb),
      isNew: journey.isNew === true,
      setup: progress(journey.setup),
      mine: progress(journey.mine),
      next: nextRef(journey.next),
    }))

  return { viewer: normaliseViewer(raw.viewer), journeys }
}

function stepState(value: unknown): StepState | null {
  if (!isObject(value) || (value.status !== 'skipped' && value.status !== 'acknowledged')) return null

  return { status: value.status, by: str(value.by), at: str(value.at), note: str(value.note) }
}

function step(raw: Raw): JourneyStep | null {
  if (typeof raw.key !== 'string' || typeof raw.title !== 'string') return null

  const action = isObject(raw.action) ? raw.action : {}
  const have = isObject(raw.progress) ? raw.progress : null
  const waiting = isObject(raw.waitingOn) && typeof raw.waitingOn.key === 'string' && typeof raw.waitingOn.title === 'string' ? { key: raw.waitingOn.key, title: raw.waitingOn.title } : null

  return {
    key: raw.key,
    kind: raw.kind === 'use' ? 'use' : 'setup',
    scope: raw.scope === 'user' ? 'user' : 'org',
    title: raw.title,
    why: text(raw.why),
    doneWhen: text(raw.doneWhen),
    status: STATUSES.includes(raw.status as StepStatus) ? (raw.status as StepStatus) : 'todo',
    detail: str(raw.detail),
    progress: have && typeof have.have === 'number' && typeof have.need === 'number' ? { have: count(have.have), need: count(have.need) } : null,
    action: { label: text(action.label), link: text(action.link) },
    waitingOn: waiting,
    canSkip: raw.canSkip === true,
    canAcknowledge: raw.canAcknowledge === true,
    state: stepState(raw.state),
  }
}

export function normaliseJourney(value: unknown): Journey {
  const raw = isObject(value) ? value : {}

  return {
    module: raw.module as Journey['module'],
    title: text(raw.title),
    blurb: text(raw.blurb),
    steps: list(raw.steps).map(step).filter((entry): entry is JourneyStep => entry !== null),
  }
}

export function normalisePeople(value: unknown): PeoplePage {
  const raw = isObject(value) ? value : {}
  const people = list(raw.people)
    .filter((person) => typeof person.name === 'string')
    .map((person): PersonProgress => ({
      id: count(person.id),
      name: text(person.name),
      roleLabel: text(person.roleLabel),
      done: count(person.done),
      total: count(person.total),
      next: str(person.next),
    }))
  const page = Math.max(1, count(raw.page))

  return { people, page, pages: Math.max(page, count(raw.pages)), total: count(raw.total) }
}
