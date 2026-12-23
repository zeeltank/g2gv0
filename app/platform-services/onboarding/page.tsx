'use client'

/**
 * Onboarding: which setup steps and first tasks are left for the signed-in person, and a button to open the real screen for each.
 *
 * One page, two doors. The nine-grid opens it central, with a list of journeys; a module's own strip opens it with `?module=hrms`, which pins the page to that module and
 * hides the list. Both read the same API with the same component, so what a person sees in one door is what they see in the other.
 *
 * `?tab=` (My start, Organisation setup, People) and `?journey=` (the open journey on the central page) are kept in the address, so a link opens the same place.
 * Everything the screen draws, and everything it decides, lives in `components/domain/onboarding-guide/` and `lib/onboarding-guide/`.
 */

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'

import { OnboardingGuideScreen } from '@/components/domain/onboarding-guide/onboarding-guide-screen'
import { useStepLinks } from '@/components/domain/onboarding-guide/use-step-links'
import { isDecentralizedModule } from '@/lib/platform/access-links'

import { ServiceShell } from '../_components/ServiceShell'

export default function OnboardingPage() {
  return (
    <Suspense fallback={null}>
      <OnboardingRoute />
    </Suspense>
  )
}

function OnboardingRoute() {
  const rawModule = useSearchParams().get('module')
  const moduleKey = isDecentralizedModule(rawModule) ? rawModule : undefined
  const links = useStepLinks()

  return (
    <ServiceShell slug="onboarding" quietHeader>
      <OnboardingGuideScreen module={moduleKey} links={links} />
    </ServiceShell>
  )
}
