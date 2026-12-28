'use client'

import { useCallback } from 'react'

import { useMyResource } from '@/hooks/use-my-talent'
import { interviewDebriefService } from '@/services/talent/interview-debrief'
import { myInterviewsService } from '@/services/talent/me'
import type { InterviewDebrief, MyInterviewBrief, MyInterviewList } from '@/types/my-interviews'

/**
 * The data behind "My interviews" and an interview's brief (GET /me/talent/interviews and /interviews/{id}).
 *
 * The same loader as "My Talent", "My onboarding" and "My exit" (hooks/use-my-talent.ts): it loads on mount, keeps what is on screen when a later load fails, asks for nothing when the
 * sign-in is gone, and never sends who the person is: the server decides that from the token. `loading` is true until the first answer; `data === undefined` means nothing has arrived.
 */

const loadList = () => myInterviewsService.list()

/** The interviews the person is on, every page of them. */
export function useMyInterviews(refreshKey = 0) {
  return useMyResource<MyInterviewList>(loadList, 'Could not load your interviews. Try again.', refreshKey, true)
}

/** One interview's brief. Mount the screen with `key={interviewId}`: a different interview is a different brief, and the old one must not stay on screen while the new one loads. */
export function useMyInterviewBrief(interviewId: number, refreshKey = 0) {
  const load = useCallback(() => myInterviewsService.brief(interviewId), [interviewId])

  return useMyResource<MyInterviewBrief>(load, 'This interview could not be loaded. Try again.', refreshKey, true)
}

/** The debrief of one interview for HR (GET /interview-schedules/{id}/brief). Mount it with `key={interviewId}`. `retry` reloads it and keeps what is on screen meanwhile. */
export function useInterviewDebrief(interviewId: number, refreshKey = 0) {
  const load = useCallback(() => interviewDebriefService.get(interviewId), [interviewId])

  return useMyResource<InterviewDebrief>(load, 'This interview could not be loaded. Try again.', refreshKey, true)
}
