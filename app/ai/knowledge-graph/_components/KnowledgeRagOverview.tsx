'use client'

/**
 * Knowledge & RAG — no dedicated interactive screen exists for this capability yet, so this
 * reuses the same registry-driven description `app/ai/[capability]/page.tsx` renders for any
 * capability without one: what it is for, why it has to be shared rather than rebuilt per
 * product, what G2G does about it today, and what is left — plus the live/empty/unavailable
 * rollup from `CapabilityLiveData`. Unlike that generic page, this has no `CapabilityShell` of
 * its own: the Knowledge Graph page's shell above already provides the back-link and header.
 */

import { getCapabilityBySlug } from '@shared/ai-intelligence-core'

import { CapabilityLiveData } from '../../_components/CapabilityLiveData'
import { PointList, SectionCard } from '../../_components/console-ui'

export function KnowledgeRagOverview() {
  const capability = getCapabilityBySlug('knowledge-rag')

  if (!capability) return null

  return (
    <div className="mt-8">
      <CapabilityLiveData slug={capability.slug} name={capability.name} />

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <SectionCard title="Where this stands today" description={capability.todayInG2g} />
        <SectionCard title="Why it is one shared service" description={capability.whyCentral} />
        <SectionCard title="What is left to do">
          <PointList points={capability.toCentralise} />
        </SectionCard>
        <SectionCard title="What the platform gains">
          <PointList points={capability.afterCentralisation} />
        </SectionCard>
      </div>
    </div>
  )
}
