/** Social publishing (Laravel /api/social/*). The organisation and the person are decided by the server from the token. */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'

export type SocialStatus = 'draft' | 'pending_approval' | 'approved' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'needs_check'
export type SocialPlatform = 'facebook_page' | 'instagram_business' | 'linkedin' | 'youtube'

export interface SocialAccount {
  id: number
  platform: SocialPlatform
  name: string
  account_name: string | null
  ready: boolean
  publish_status: string | null
  publish_error: string | null
}

export interface SocialTarget {
  id: number
  connector_id: number
  platform: SocialPlatform
  account_name: string | null
  status: 'pending' | 'publishing' | 'published' | 'failed' | 'needs_check'
  permalink: string | null
  published_at: string | null
  error: string | null
}

export interface SocialEvent {
  action: string
  detail: string | null
  by: string | null
  at: string
}

export interface SocialPost {
  id: number
  message: string
  link_url: string | null
  /** Null for a video post. */
  image_url: string | null
  video_url?: string | null
  media_type?: 'image' | 'video' | null
  title?: string | null
  made_for_kids?: boolean | number | null
  status: SocialStatus
  content_hash: string
  decision_note: string | null
  created_by: number
  created_by_name: string | null
  approved_by_name: string | null
  approved_at: string | null
  scheduled_for: string | null
  created_at: string | null
  targets: SocialTarget[]
  events?: SocialEvent[]
  /** False once a post has been approved: its history is kept. */
  deletable: boolean
}

export interface SocialPostInput {
  message: string
  linkUrl: string
  connectorIds: number[]
  image: File | null
  video: File | null
  /** Removes the saved image or video. */
  removeImage: boolean
  /** YouTube only. */
  title: string
  madeForKids: boolean
}

type PostResponse = { status: number; data: SocialPost }

const qs = (c: LaravelContext, extra: Record<string, string> = {}) =>
  new URLSearchParams({ sub_institute_id: c.subInstituteId, ...(c.token ? { token: c.token } : {}), ...extra }).toString()

function form(input: SocialPostInput): FormData {
  const body = new FormData()
  body.append('message', input.message)
  body.append('link_url', input.linkUrl.trim())
  input.connectorIds.forEach((id) => body.append('connector_ids[]', String(id)))
  body.append('title', input.title.trim())
  body.append('made_for_kids', input.madeForKids ? '1' : '0')
  if (input.image) body.append('image', input.image)
  if (input.video) body.append('video', input.video)
  if (input.removeImage) body.append('remove_image', '1')
  return body
}

export const socialService = {
  accounts: (c: LaravelContext) =>
    apiClient.get<{ status: number; data: SocialAccount[]; user_id: number; can_decide: boolean; require_second_approver: boolean; max_video_mb?: number }>(`/social/accounts?${qs(c)}`),
  posts: (c: LaravelContext, status: SocialStatus | '', page: number) =>
    apiClient.get<{ status: number; data: { items: SocialPost[]; total: number; page: number; last_page: number } }>(
      `/social/posts?${qs(c, { page: String(page), ...(status ? { status } : {}) })}`,
    ),
  /** Posts falling in a range of time, for the calendar. */
  postsBetween: (c: LaravelContext, from: string, to: string, page = 1) =>
    apiClient.get<{ status: number; data: { items: SocialPost[]; total: number; page: number; last_page: number } }>(
      `/social/posts?${qs(c, { from, to, per_page: '100', page: String(page) })}`,
    ),
  post: (c: LaravelContext, id: number) => apiClient.get<PostResponse>(`/social/posts/${id}?${qs(c)}`),
  create: (c: LaravelContext, input: SocialPostInput) => apiClient.postForm<PostResponse>(`/social/posts?${qs(c)}`, form(input)),
  update: (c: LaravelContext, id: number, input: SocialPostInput) => apiClient.postForm<PostResponse>(`/social/posts/${id}?${qs(c)}`, form(input)),
  remove: (c: LaravelContext, id: number) => apiClient.delete<{ status: number }>(`/social/posts/${id}?${qs(c)}`),
  act: (c: LaravelContext, id: number, action: 'submit' | 'approve' | 'reject' | 'schedule' | 'unschedule' | 'publish', body: Record<string, unknown> = {}) =>
    apiClient.post<PostResponse>(`/social/posts/${id}/${action}?${qs(c)}`, body),
  /** Approve the content that was read and schedule it; `scheduledFor` null publishes at once. */
  approveSchedule: (c: LaravelContext, id: number, contentHash: string, scheduledFor: string | null) =>
    apiClient.post<PostResponse>(`/social/posts/${id}/approve-schedule?${qs(c)}`, { content_hash: contentHash, scheduled_for: scheduledFor }),
  retry: (c: LaravelContext, id: number, targetId: number) => apiClient.post<PostResponse>(`/social/posts/${id}/targets/${targetId}/retry?${qs(c)}`, {}),
  resolve: (c: LaravelContext, id: number, targetId: number, body: { result: 'published' | 'not_published'; permalink?: string; confirm?: boolean }) =>
    apiClient.post<PostResponse>(`/social/posts/${id}/targets/${targetId}/resolve?${qs(c)}`, body),
}
