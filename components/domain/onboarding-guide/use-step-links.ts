'use client'

import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { resolveStepHref } from '@/lib/onboarding-guide/guide'
import type { StepLinks } from './journey-view'

/**
 * Turns a step's screen address into this person's own path, from their own menu: the module routes are built from menu-row ids that differ between deployments, so only the
 * signed-in person's rights-filtered menu can say where `/module/hrit-solutions/leave-management/leave-configuration` is for them.
 */
export function useStepLinks(): StepLinks {
  const { resolveAccessLink, loading } = useSidebarNavigation()

  return { resolve: (link) => resolveStepHref(link, resolveAccessLink), ready: !loading }
}
