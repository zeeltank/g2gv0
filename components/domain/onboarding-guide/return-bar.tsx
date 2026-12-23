'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { usePathname, useSearchParams } from 'next/navigation'

import { GUIDE_PATH, guideHref, moduleOfStepKey, parseReturnKey, tabOfScope } from '@/lib/onboarding-guide/guide'
import { rememberedGuideAddress } from '@/lib/onboarding-guide/return-memory'
import { fetchJourney } from '@/services/onboarding-guide/api'
import type { JourneyStep } from '@/services/onboarding-guide/types'
import { THEME_STYLE } from './onboarding-ui'

/**
 * A slim bar under the header of the screen a step opened, only while the address says `?ob=<step key>`:  "Onboarding: Add your leave types   Back to the steps".
 * It renders nothing otherwise, not an empty strip, so no other screen loses any height; the Group banner above it follows the same rule.
 *
 * It names the step by reading the step's journey; until that arrives, or if it cannot, it says "Onboarding" and still offers the way back, because the way back is the point.
 * It only links: it does not mark anything done, and it never writes. What the step shows when the person gets back is read from the server again.
 *
 * Mounted once in each of the two app shells (`gtg-app-shell.tsx`, `gtg-page-shell.tsx`), next to the Group banner.
 */
export function OnboardingReturnBar() {
  return (
    <Suspense fallback={null}>
      <ReturnBarContent />
    </Suspense>
  )
}

function ReturnBarContent() {
  const pathname = usePathname()
  const key = parseReturnKey(useSearchParams()?.get('ob'))

  // The guide itself never needs the way back to itself.
  if (!key || pathname?.startsWith(GUIDE_PATH)) return null

  return <ReturnBarFor stepKey={key} />
}

function ReturnBarFor({ stepKey }: { stepKey: string }) {
  // `remembered` is read once the answer is in, not while rendering: the first paint is the same on the server and in the browser.
  const [found, setFound] = useState<{ key: string; step: JourneyStep | null; remembered: string | null } | null>(null)
  const own = found?.key === stepKey ? found : null
  const step = own?.step ?? null

  useEffect(() => {
    let cancelled = false

    fetchJourney(moduleOfStepKey(stepKey))
      .then((journey) => {
        if (!cancelled) setFound({ key: stepKey, step: journey.steps.find((candidate) => candidate.key === stepKey) ?? null, remembered: rememberedGuideAddress(stepKey) })
      })
      .catch(() => {
        // The name is a courtesy. Without it the bar still says "Onboarding" and still links back.
        if (!cancelled) setFound({ key: stepKey, step: null, remembered: rememberedGuideAddress(stepKey) })
      })

    return () => {
      cancelled = true
    }
  }, [stepKey])

  const back = own?.remembered ?? guideHref({ module: moduleOfStepKey(stepKey), tab: step ? tabOfScope(step.scope) : undefined })

  return (
    <nav aria-label="Onboarding" data-onboarding-return style={THEME_STYLE} className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border border-l-4 border-l-primary bg-muted/40 px-4 py-1 text-sm md:px-6">
      <p className="min-w-0 break-words text-foreground">{step ? `Onboarding: ${step.title}` : 'Onboarding'}</p>
      <Link
        href={back}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to the steps
      </Link>
    </nav>
  )
}
