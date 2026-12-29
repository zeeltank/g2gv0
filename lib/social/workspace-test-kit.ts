/** Builders for the tests of the Social Media Publishing workspace: a post, an account, a viewer with only the fields a test names. Not used by the screen itself. */
import type { SocialAccount, SocialCalendarItem, SocialPlatform, SocialPost, SocialTarget, SocialViewer } from '@/services/social'

export function makeTarget(overrides: Partial<SocialTarget> = {}): SocialTarget {
  const platform: SocialPlatform = overrides.platform ?? 'facebook_page'
  return {
    id: 1, connector_id: 1, platform, account_name: 'Acme Academy', status: 'pending', permalink: null, published_at: null,
    error: null, error_code: null, attempts: 0, next_attempt_at: null, ...overrides,
  }
}

export function makePost(overrides: Partial<SocialPost> = {}): SocialPost {
  return {
    id: 1, message: 'Admissions are open for the new batch.', title: null, made_for_kids: false, link_url: null, image_url: null, media: null, status: 'draft', content_hash: null, decision_note: null,
    created_by: 9, created_by_name: 'Maya', approved_by_name: null, approved_at: null, scheduled_for: null, planned_for: null, created_at: null, updated_at: null,
    targets: [makeTarget()], deletable: null, locked: false, ...overrides,
  }
}

export function makeItem(overrides: Partial<SocialCalendarItem> & { at: string; at_kind?: SocialCalendarItem['at_kind'] }): SocialCalendarItem {
  const { events: _events, ...post } = makePost()
  void _events
  return { ...post, at_kind: 'planned', ...overrides }
}

export function makeAccount(overrides: Partial<SocialAccount> = {}): SocialAccount {
  return {
    id: 1, platform: 'facebook_page', name: 'Acme Academy', account_name: 'Acme Academy', ready: true, publish_status: 'granted', publish_error: null,
    publish_expires_at: null, needs_reconnect: false,
    capabilities: { text: true, image: true, video: true, link: true, max_chars: 3000, image_types: ['image/jpeg', 'image/png'], video_types: ['video/mp4'], min_video_seconds: null, max_video_seconds: 14400 },
    ...overrides,
  }
}

export function makeViewer(overrides: Partial<SocialViewer> = {}): SocialViewer {
  return { userId: 1, canDecide: false, requireSecondApprover: false, ...overrides }
}
