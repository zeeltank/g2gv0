/**
 * Social publishing (Laravel /api/social/*). The organisation and the person are decided by the server from the token.
 *
 * THIS FILE IS THE FRONT END'S HALF OF THE CONTRACT in `hp_erp/Docs/agentic-crm/briefs/SOCIAL-CONTRACT.md`. The back end answers exactly these shapes. Times are ISO 8601 strings
 * with an offset (the server stores UTC); send an ISO instant (`new Date(...).toISOString()`), show it in the viewer's own zone.
 */

import { apiClient, ApiError, buildApiUrl } from '@/services/core'
import { readLaravelSession } from '@/lib/laravel-session'
import type { LaravelContext } from '@/lib/laravel-context'

/** `removed`: the post was live and an administrator deleted it from its accounts. The record and its history stay; a post is `removed` when every account is, a mix stays `published`. */
export type SocialStatus = 'draft' | 'pending_approval' | 'approved' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'needs_check' | 'removed'
export type SocialTargetStatus = 'pending' | 'publishing' | 'published' | 'failed' | 'needs_check' | 'removed'
export type SocialPlatform = 'facebook_page' | 'instagram_business' | 'linkedin' | 'youtube'
export type SocialMediaKind = 'image' | 'video'

/** Why an account did not publish, as a word the screen can act on. `token_expired`, `permission` and `not_enabled` are fixed by an administrator renewing publishing on the Connectors screen. */
export type SocialErrorCode = 'token_expired' | 'permission' | 'not_enabled' | 'media_rejected' | 'content_rejected' | 'rate_limited' | 'interrupted' | 'other'

export interface SocialCapabilities {
  /** A post with no file is allowed. */
  text: boolean
  image: boolean
  video: boolean
  /** A link may be attached (Instagram has no clickable links: the link only travels inside the caption). */
  link: boolean
  /** Longest text, in characters, with the link counted where it is added to the text. */
  max_chars: number
  image_types: string[]
  video_types: string[]
  min_video_seconds: number | null
  max_video_seconds: number | null
  /** The platform's own size limit for a video, in MB (null = none this module enforces). The organisation's `limits.max_video_mb` applies as well: the smaller one wins. */
  max_video_mb?: number | null
  /** Set when the platform wants a title with the post (YouTube): whether it is required and how long it may be. */
  title?: { required: boolean; max_chars: number } | null
  /** The platform asks whether the video is made for children (YouTube): the composer shows the question. */
  made_for_kids?: boolean
}

export interface SocialAccount {
  /** The connector id: this is what a post's `connector_ids` carries. */
  id: number
  platform: SocialPlatform
  name: string
  account_name: string | null
  /** Publishing is switched on and usable right now. */
  ready: boolean
  publish_status: string | null
  publish_error: string | null
  /** When the permission to publish stops working (null = no known end). */
  publish_expires_at: string | null
  /** The permission ended, was refused, or ends within a week: an administrator renews it on the Connectors screen. */
  needs_reconnect: boolean
  capabilities: SocialCapabilities
}

export interface SocialLimits {
  max_image_mb: number
  max_video_mb: number
  /** Accounts one post may go to. */
  max_accounts: number
  /** The longest text any platform allows; a post for one platform is limited by that platform's own `max_chars`. */
  max_chars: number
}

export interface SocialViewer {
  userId: number
  /** May approve, schedule, publish and retry (an administrator). Only decides which buttons show; the server refuses everyone else. */
  canDecide: boolean
  /** An administrator cannot approve what they wrote themselves. */
  requireSecondApprover: boolean
}

/** What the network lets this app do with a post that is already live on one account. */
export interface SocialRemote {
  /** The post may be deleted from this account (LinkedIn, Facebook). */
  can_remove: boolean
  /** Its words may be changed on this account (LinkedIn, Facebook). */
  can_edit: boolean
  /** For a LIVE account that allows neither (Instagram, YouTube, a post confirmed by hand with no saved id): the plain sentence that says why. Null for every other account. */
  why_not: string | null
}

export interface SocialTarget {
  id: number
  connector_id: number
  platform: SocialPlatform
  account_name: string | null
  status: SocialTargetStatus
  permalink: string | null
  published_at: string | null
  error: string | null
  error_code: SocialErrorCode | null
  attempts: number
  /** When the next automatic attempt happens, for a target waiting out a back-off. */
  next_attempt_at: string | null
  /** Absent from an older server: nothing is then offered on a live account. */
  remote?: SocialRemote
}

export interface SocialEvent {
  action: string
  detail: string | null
  by: string | null
  at: string
  target_id: number | null
}

export interface SocialMedia {
  kind: SocialMediaKind
  url: string
  mime: string | null
  size: number | null
  width: number | null
  height: number | null
  duration_ms: number | null
}

export interface SocialPost {
  id: number
  message: string
  link_url: string | null
  /** Kept for old callers: the file's address when it is an image, null for a video or no file. Prefer `media`. */
  image_url: string | null
  media: SocialMedia | null
  /** YouTube: the video's title (null for every other post). */
  title: string | null
  /** YouTube: the answer to "is it made for kids?". */
  made_for_kids: boolean
  status: SocialStatus
  /** What an approval covers. Null in a list or calendar answer: open the post (`socialService.post`) before approving. */
  content_hash: string | null
  decision_note: string | null
  created_by: number
  created_by_name: string | null
  approved_by_name: string | null
  approved_at: string | null
  /** The binding time it is (or was) due to go out. */
  scheduled_for: string | null
  /** The time the author wants it out; set before a post is scheduled so the calendar can hold its place. */
  planned_for: string | null
  created_at: string | null
  updated_at: string | null
  targets: SocialTarget[]
  events?: SocialEvent[]
  /** False once a post has been approved: its history is kept. Null in a list or calendar answer. */
  deletable: boolean | null
  /** Being published, or already on an account: it can no longer be changed or deleted. */
  locked: boolean
}

/** One post on the calendar: `at` is where it sits (its scheduled time, else its planned time), `at_kind` says which. */
export type SocialCalendarItem = Omit<SocialPost, 'events'> & { at: string; at_kind: 'scheduled' | 'planned' | 'published' }

export type SocialStatusCounts = Record<SocialStatus | 'all', number>

export interface SocialPostInput {
  message: string
  linkUrl: string
  connectorIds: number[]
  /** At most one of image / video. */
  image: File | null
  video: File | null
  /** Take the file that is on the post off it. */
  removeMedia: boolean
  /** YouTube only: the video's title (at most 100 characters) and the "made for kids" answer. Empty / false for every other post. */
  title?: string
  madeForKids?: boolean
  /** When the author wants it out, an ISO instant, or null for no date. */
  plannedFor: string | null
}

export interface SocialPostQuery {
  status?: SocialStatus | ''
  platforms?: SocialPlatform[]
  connectorIds?: number[]
  q?: string
  /** ISO instants; the range applies to the time a post sits at (scheduled, else planned, else created). */
  from?: string
  to?: string
  sort?: 'newest' | 'oldest' | 'schedule'
  page?: number
  perPage?: number
}

export interface SocialCalendarQuery {
  from: string
  to: string
  platforms?: SocialPlatform[]
  connectorIds?: number[]
  statuses?: SocialStatus[]
}

type PostResponse = { status: number; data: SocialPost }

/** What happened to one live account when its words were changed: `skipped` is an account whose network does not allow it (`message` says why). */
export type SocialEditOutcome = 'updated' | 'failed' | 'skipped'

export interface SocialEditResult {
  target_id: number
  platform: SocialPlatform
  account_name: string | null
  outcome: SocialEditOutcome
  /** The reason for a `failed` or `skipped` account; null when it was updated. */
  message: string | null
}

export interface SocialEditPublishedResponse extends PostResponse {
  results: SocialEditResult[]
}

export interface SocialAccountsResponse {
  status: number
  data: SocialAccount[]
  user_id: number
  can_decide: boolean
  require_second_approver: boolean
  limits: SocialLimits
  /** The organisation's own zone (IANA name), a hint for labels. Times are still sent and received as instants. */
  timezone: string
  server_time: string
}

export interface SocialPostsResponse {
  status: number
  data: { items: SocialPost[]; total: number; page: number; last_page: number; counts: SocialStatusCounts }
}

export interface SocialCalendarResponse {
  status: number
  data: {
    items: SocialCalendarItem[]
    /** Drafts and posts waiting for approval that have no date yet. */
    unplanned_count: number
    from: string
    to: string
    /** True when the range holds more posts than one answer carries (narrow the range or the filters). */
    truncated: boolean
  }
}

const qs = (c: LaravelContext, extra: Record<string, string> = {}) =>
  new URLSearchParams({ sub_institute_id: c.subInstituteId, ...(c.token ? { token: c.token } : {}), ...extra }).toString()

function form(input: SocialPostInput): FormData {
  const body = new FormData()
  body.append('message', input.message)
  body.append('link_url', input.linkUrl.trim())
  input.connectorIds.forEach((id) => body.append('connector_ids[]', String(id)))
  if (input.image) body.append('image', input.image)
  if (input.video) body.append('video', input.video)
  if (input.removeMedia) body.append('remove_media', '1')
  body.append('title', (input.title ?? '').trim())
  body.append('made_for_kids', input.madeForKids ? '1' : '0')
  body.append('planned_for', input.plannedFor ?? '')
  return body
}

/**
 * POST a form with upload progress (fetch cannot report it, and a video can take a minute to send). Same headers and error shape as `apiClient.postForm`:
 * a refused request becomes an `ApiError` carrying the server's own sentence.
 */
function postFormWithProgress<T>(endpoint: string, params: Record<string, string>, body: FormData, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', buildApiUrl(endpoint, params))
    request.setRequestHeader('Accept', 'application/json')
    const token = readLaravelSession()?.token
    if (token) request.setRequestHeader('Authorization', `Bearer ${token}`)
    request.upload.onprogress = (event) => { if (event.lengthComputable && event.total > 0) onProgress(Math.min(1, event.loaded / event.total)) }
    request.onerror = () => reject(new ApiError('The upload could not reach the server. Check your connection and try again.', 0))
    request.ontimeout = () => reject(new ApiError('The upload took too long. Try a smaller file or a faster connection.', 0))
    request.onabort = () => reject(new ApiError('The upload was cancelled.', 0))
    request.onload = () => {
      let payload: { message?: string; errors?: Record<string, string[]> } | null = null
      try { payload = JSON.parse(request.responseText) } catch { payload = null }
      if (request.status >= 200 && request.status < 300 && payload) { onProgress(1); resolve(payload as T); return }
      // 413 = the web server's own upload limit was hit before Laravel saw the request.
      const fallback = request.status === 413 ? 'The file is larger than this server accepts. Choose a smaller file.' : `The upload failed (${request.status}).`
      reject(new ApiError(payload?.message || fallback, request.status, payload?.errors))
    }
    signal?.addEventListener('abort', () => request.abort(), { once: true })
    request.send(body)
  })
}

const list = (values: readonly (string | number)[] | undefined) => (values && values.length > 0 ? values.join(',') : undefined)

function compact(values: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== ''))
}

export const socialService = {
  accounts: (c: LaravelContext) => apiClient.get<SocialAccountsResponse>(`/social/accounts?${qs(c)}`),

  posts: (c: LaravelContext, query: SocialPostQuery = {}) =>
    apiClient.get<SocialPostsResponse>(`/social/posts?${qs(c, compact({
      status: query.status || undefined, platforms: list(query.platforms), connector_ids: list(query.connectorIds), q: query.q?.trim() || undefined,
      from: query.from, to: query.to, sort: query.sort, page: String(query.page ?? 1), per_page: query.perPage ? String(query.perPage) : undefined,
    }))}`),

  calendar: (c: LaravelContext, query: SocialCalendarQuery) =>
    apiClient.get<SocialCalendarResponse>(`/social/calendar?${qs(c, compact({
      from: query.from, to: query.to, platforms: list(query.platforms), connector_ids: list(query.connectorIds), statuses: list(query.statuses),
    }))}`),

  post: (c: LaravelContext, id: number) => apiClient.get<PostResponse>(`/social/posts/${id}?${qs(c)}`),

  /** `onProgress` (0 to 1) is for a file upload; without it the plain request is used. */
  create: (c: LaravelContext, input: SocialPostInput, onProgress?: (fraction: number) => void, signal?: AbortSignal) =>
    onProgress && (input.video || input.image)
      ? postFormWithProgress<PostResponse>('/social/posts', Object.fromEntries(new URLSearchParams(qs(c))), form(input), onProgress, signal)
      : apiClient.postForm<PostResponse>(`/social/posts?${qs(c)}`, form(input)),

  update: (c: LaravelContext, id: number, input: SocialPostInput, onProgress?: (fraction: number) => void, signal?: AbortSignal) =>
    onProgress && (input.video || input.image)
      ? postFormWithProgress<PostResponse>(`/social/posts/${id}`, Object.fromEntries(new URLSearchParams(qs(c))), form(input), onProgress, signal)
      : apiClient.postForm<PostResponse>(`/social/posts/${id}?${qs(c)}`, form(input)),

  remove: (c: LaravelContext, id: number) => apiClient.delete<{ status: number }>(`/social/posts/${id}?${qs(c)}`),

  act: (c: LaravelContext, id: number, action: 'submit' | 'approve' | 'reject' | 'schedule' | 'unschedule' | 'publish', body: Record<string, unknown> = {}) =>
    apiClient.post<PostResponse>(`/social/posts/${id}/${action}?${qs(c)}`, body),

  /**
   * An administrator's one step: submit, approve and schedule (an ISO instant) or publish right now (`'now'`), exactly the steps the separate calls take, in one request.
   * Refused when a second approver is required and the caller wrote the post, when an account cannot publish, or when the content breaks a platform's rules.
   */
  release: (c: LaravelContext, id: number, when: 'now' | string, contentHash?: string | null) =>
    apiClient.post<PostResponse>(`/social/posts/${id}/release?${qs(c)}`, contentHash ? { when, content_hash: contentHash } : { when }),

  /** Move the date the author wants it out (a draft, a post waiting for approval, or an approved one); null clears it. A scheduled post moves with `act(..., 'schedule')`. */
  plan: (c: LaravelContext, id: number, plannedFor: string | null) => apiClient.post<PostResponse>(`/social/posts/${id}/plan?${qs(c)}`, { planned_for: plannedFor }),

  /** A new draft with the same words, link, file and accounts. */
  duplicate: (c: LaravelContext, id: number) => apiClient.post<PostResponse>(`/social/posts/${id}/duplicate?${qs(c)}`, {}),

  retry: (c: LaravelContext, id: number, targetId: number) => apiClient.post<PostResponse>(`/social/posts/${id}/targets/${targetId}/retry?${qs(c)}`, {}),

  resolve: (c: LaravelContext, id: number, targetId: number, body: { result: 'published' | 'not_published'; permalink?: string; confirm?: boolean }) =>
    apiClient.post<PostResponse>(`/social/posts/${id}/targets/${targetId}/resolve?${qs(c)}`, body),

  /**
   * Delete the post from ONE account where it is live (an administrator; LinkedIn and Facebook only). It cannot be undone on the network, so the server wants `confirm: true`
   * (409 `confirmation_required` without it). The account stays in our history with the status `removed`; the answer is the post.
   */
  removeTarget: (c: LaravelContext, id: number, targetId: number) =>
    apiClient.post<PostResponse & { message?: string }>(`/social/posts/${id}/targets/${targetId}/remove?${qs(c)}`, { confirm: true }),

  /** Change the words of a post that is already live, on every live account whose network allows it. The answer is the post and one result per live account. */
  editPublished: (c: LaravelContext, id: number, message: string) =>
    apiClient.post<SocialEditPublishedResponse>(`/social/posts/${id}/edit-published?${qs(c)}`, { message }),
}
