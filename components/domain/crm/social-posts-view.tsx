'use client'

/**
 * Sales & Marketing > Marketing > Social Media Publishing.
 *
 * The screen itself lives in components/domain/crm/social/ (the workspace: calendar, posts list, post drawer and the composer). This file stays only because the content map
 * (hooks/content-map-crm.ts) mounts the screen by this name and passes it nothing.
 */
import { SocialWorkspace } from './social/social-workspace'

export function SocialPostsView() {
  return <SocialWorkspace />
}
