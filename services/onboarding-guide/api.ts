/**
 * Platform Services > Onboarding: the client of `/api/platform/onboarding/*` (CONTRACT.md section 6).
 *
 * Identity is the token `platformRequest` sends; nothing here names a person or an organisation, so this file cannot ask for somebody else's steps. Every answer is read through
 * `lib/onboarding-guide/normalise.ts` once, so a screen draws a field the contract allows to be null without a guard of its own.
 *
 * Errors are `PlatformApiError` with the server's own sentence and status: 401 no token, 403 People without the right, 404 an unknown or invisible journey or step (never 403, so
 * existence is not revealed), 422 an invalid manual action (a step the server works out by itself, a step that cannot be skipped).
 */
import { platformRequest } from '@/lib/platform/client'
import { normaliseJourney, normaliseOverview, normalisePeople } from '@/lib/onboarding-guide/normalise'
import type { Journey, OnboardingModule, OnboardingOverview, PeoplePage, StepAction } from './types'

const BASE = '/onboarding'

/** The journeys the guide knows, in the order the contract lists them. `platform` is central only. */
export const ONBOARDING_MODULES: readonly OnboardingModule[] = ['organization', 'hrms', 'talent', 'lms', 'competency', 'task', 'crm', 'platform']

export const isOnboardingModule = (value: string | null | undefined): value is OnboardingModule => ONBOARDING_MODULES.includes(value as OnboardingModule)

/** The viewer's journeys with progress. `module` narrows the answer to one journey (the strip inside a module). */
export async function fetchOverview(module?: OnboardingModule): Promise<OnboardingOverview> {
  return normaliseOverview(await platformRequest<unknown>(`${BASE}/overview`, { module }))
}

/** The steps of one journey for the viewer. 404 when the viewer has no step in it. */
export async function fetchJourney(module: OnboardingModule): Promise<Journey> {
  return normaliseJourney(await platformRequest<unknown>(`${BASE}/journeys/${encodeURIComponent(module)}`))
}

/**
 * Skip, acknowledge or reopen one step. The answer carries nothing the screen uses: it reads the journey and the overview again, because what a step shows is worked out by the
 * server and an answer to a write is not the place to take it from. `note` is sent only when it says something.
 */
export async function changeStep(key: string, action: StepAction, note?: string): Promise<void> {
  const trimmed = note?.trim()

  await platformRequest<unknown>(`${BASE}/steps/${encodeURIComponent(key)}`, undefined, {
    method: 'POST',
    body: trimmed ? { action, note: trimmed } : { action },
  })
}

/** Marks journeys as opened, so they stop reading "Not opened yet". */
export async function markSeen(modules: OnboardingModule[]): Promise<void> {
  await platformRequest<unknown>(`${BASE}/seen`, undefined, { method: 'POST', body: { modules } })
}

/** Everyone in the organisation with their progress. Only for those the server lets (403 otherwise). 50 people at most per page. */
export async function fetchPeople(options: { module?: OnboardingModule; page?: number } = {}): Promise<PeoplePage> {
  return normalisePeople(await platformRequest<unknown>(`${BASE}/people`, { module: options.module, page: options.page }))
}
