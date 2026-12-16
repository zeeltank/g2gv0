'use client'

/**
 * A Support Project's page - /module/crm/support/projects/[id]. Like `tickets/[id]`, it is a route of its own with its own shell, because the content map only matches exact access links. The work is
 * in components/domain/support-projects (the route, the page, its three tabs).
 */

import { SupportProjectDetailRoute } from '@/components/domain/support-projects/support-project-detail-route'

export default function CrmSupportProjectDetailPage() {
  return <SupportProjectDetailRoute />
}
