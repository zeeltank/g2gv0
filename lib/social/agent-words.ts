/** The words the agent screens use, in one place so the panel and the daily list never disagree. Plain sentences, no jargon. */

import type { AgentPictureSource, AgentReview, AgentRunStatus, AgentStepKey } from '@/services/social/agent'

export const PICTURE_SOURCE_LABEL: Record<AgentPictureSource, string> = {
  huggingface: 'AI photo (Hugging Face)',
  cloudflare: 'AI photo (Cloudflare)',
  pollinations: 'AI photo (Pollinations)',
  card: 'Designed card',
}

export const REVIEW_LABEL: Record<AgentReview, string> = {
  review: 'Waits for approval',
  auto: 'Posts by itself',
}

export const RUN_STATUS_LABEL: Record<AgentRunStatus, string> = {
  writing: 'Writing the post',
  picture: 'Making the picture',
  video: 'Making the video',
  ready: 'Ready to check',
  done: 'Post created',
  failed: 'Did not finish',
}

export const STEP_LABEL: Record<AgentStepKey, string> = {
  write: 'Writing the post',
  picture: 'Making the picture',
  video: 'Making the video',
  ready: 'Ready to check',
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

/** "Every day", "Mon to Fri", or the days named ("Mon, Wed, Fri"). `weekdays` is seven characters, Monday first, 1 = runs. */
export function weekdaysSummary(weekdays: string): string {
  const on = DAYS.filter((_, index) => weekdays[index] === '1')
  if (on.length === 0) return 'Never'
  if (on.length === 7) return 'Every day'
  if (on.length === 5 && weekdays.startsWith('11111')) return 'Mon to Fri'
  return on.join(', ')
}

/** "10:00" -> "10:00 Asia/Kolkata". */
export function runTimeLabel(time: string, timezone: string): string {
  return `${time} ${timezone}`.trim()
}

/** A run that is still being worked on (the screen keeps asking until it is not). */
export function isRunWorking(status: AgentRunStatus): boolean {
  return status === 'writing' || status === 'picture' || status === 'video'
}
