'use client'

import { useCallback, useEffect, useRef } from 'react'

import { PageTabs, TabPanel, useUrlTab } from '@/components/shared/scaffolds'
import { GUIDE_TABS, TAB_LABEL, journeysForTab, nextUnfinished, pickJourney, tabsFor, type GuideTab } from '@/lib/onboarding-guide/guide'
import { fetchOverview, markSeen } from '@/services/onboarding-guide/api'
import type { JourneySummary, OnboardingModule, OnboardingOverview } from '@/services/onboarding-guide/types'
import { LoadingRows, Notice } from './guide-parts'
import { JourneyView, type StepLinks } from './journey-view'
import { ModuleCards } from './module-cards'
import { THEME_STYLE } from './onboarding-ui'
import { PeopleTab } from './people-tab'
import { useJourneyParam, useLoaded, useRefetchOnFocus, useRefresh } from './use-guide-data'

const ID_PREFIX = 'onboarding'

/** A module-level constant: `useUrlTab` takes it as a dependency. The first id is the default tab. */
const TAB_IDS: readonly string[] = GUIDE_TABS

const NO_ROLE = 'Your account has no role yet, so there are no steps to show. Contact your administrator to have one given to you.'

/**
 * The Onboarding screen, central or pinned to one module.
 *
 * - Central (`module` undefined): a grid of journey cards above, the chosen journey below it (a select instead of the grid below 640px).
 * - Pinned (`module` set, from `?module=` in a module's strip): the cards are not drawn and the journey fills the page. The whole screen is in the K12 onboarding look (the violet comes from `THEME_STYLE` in onboarding-ui.tsx).
 *
 * It reads the overview once for the whole page and the journey it shows; both are read again when the person comes back to the window and after every change they make.
 * What it shows is whatever the server last said. `links` turns a step's address into this person's own path (their menu is the only thing that can), and is a prop so the
 * screen can be rendered without the shell.
 */
export function OnboardingGuideScreen({ module: pinned, links }: { module?: OnboardingModule; links: StepLinks }) {
  const [refresh, bump] = useRefresh()
  const overview = useLoaded(() => fetchOverview(pinned), 'Your steps could not be loaded.', pinned ?? 'all', refresh)
  const [urlTab, setUrlTab] = useUrlTab(TAB_IDS)
  const [journeyParam, setJourneyParam] = useJourneyParam()
  const seen = useRef(new Set<string>())

  // Coming back to this window (from the screen a step opened) reads everything again, so the step has flipped when the person sees it.
  useRefetchOnFocus(bump)

  /** A journey was opened for the first time: tell the server once, then read again so "Not opened yet" goes. A failure is not shown; the journey simply reads as unopened. */
  const opened = useCallback((journey: JourneySummary) => {
    if (!journey.isNew || seen.current.has(journey.module)) return
    seen.current.add(journey.module)
    markSeen([journey.module]).then(bump, () => undefined)
  }, [bump])

  const data = overview.data

  if (data === null) {
    if (overview.loading) return <div className="mt-6" style={THEME_STYLE}><LoadingRows rows={5} label="Loading your steps…" /></div>

    return (
      <div className="mt-6" style={THEME_STYLE}>
        <Notice tone="error" message={overview.error ?? 'Your steps could not be loaded.'} action={overview.denied ? undefined : { label: 'Try again', onClick: overview.reload }} />
      </div>
    )
  }

  if (data.viewer.notice === 'no_role') {
    return <div className="mt-6" style={THEME_STYLE}><Notice tone="plain" message={NO_ROLE} /></div>
  }

  const tabs = tabsFor(data)

  if (tabs.length === 0) {
    return (
      <div className="mt-6" style={THEME_STYLE}>
        <p className="text-sm text-muted-foreground">
          {pinned ? 'There is nothing to set up or start in this module for your role yet.' : 'There is nothing to set up or start for your role yet.'}
        </p>
      </div>
    )
  }

  const active: GuideTab = (tabs as readonly string[]).includes(urlTab) ? (urlTab as GuideTab) : tabs[0]

  return (
    <div className="mt-6" style={THEME_STYLE}>
      {overview.error && <Notice tone="error" message={`Your steps could not be refreshed. ${overview.error}`} action={{ label: 'Try again', onClick: overview.reload }} />}
      {data.viewer.roleLabel && <p className="mb-3 text-sm text-muted-foreground">{`Steps for your role: ${data.viewer.roleLabel}`}</p>}

      <PageTabs tabs={tabs.map((id) => ({ id, label: TAB_LABEL[id] }))} active={active} onChange={setUrlTab} label="Onboarding sections" idPrefix={ID_PREFIX} />

      {tabs.map((id) => (
        <TabPanel key={id} id={id} active={active} idPrefix={ID_PREFIX}>
          {id === 'people' ? (
            <PeopleTab pinned={pinned} journeys={data.journeys} refresh={refresh} />
          ) : (
            <JourneyTab
              tab={id}
              overview={data}
              pinned={pinned}
              asked={journeyParam}
              onChoose={setJourneyParam}
              links={links}
              refresh={refresh}
              onChanged={bump}
              onOpened={opened}
            />
          )}
        </TabPanel>
      ))}
    </div>
  )
}

function JourneyTab({ tab, overview, pinned, asked, onChoose, links, refresh, onChanged, onOpened }: {
  tab: 'start' | 'setup'
  overview: OnboardingOverview
  pinned?: OnboardingModule
  asked: string | null
  onChoose: (module: OnboardingModule) => void
  links: StepLinks
  refresh: number
  onChanged: () => void
  onOpened: (journey: JourneySummary) => void
}) {
  const listed = journeysForTab(overview.journeys, tab)
  const chosen = pinned ?? pickJourney(listed, asked)
  const selected = listed.find((journey) => journey.module === chosen) ?? null
  const showList = !pinned && listed.length > 1

  useEffect(() => {
    if (selected) onOpened(selected)
  }, [selected, onOpened])

  if (!selected) {
    return (
      <p className="mt-6 text-sm text-muted-foreground">
        {tab === 'setup' ? 'There is nothing to set up here for your role.' : 'There is nothing to start here for your role yet.'}
      </p>
    )
  }

  return (
    <div className="mt-6 flex flex-col gap-6">
      {showList && <ModuleCards journeys={listed} tab={tab} selected={selected.module} onSelect={onChoose} />}
      <JourneyView
        key={`${selected.module}:${tab}`}
        module={selected.module}
        tab={tab}
        summary={selected}
        refresh={refresh}
        links={links}
        nextJourney={nextUnfinished(listed, selected.module, tab)}
        onOpenJourney={onChoose}
        onChanged={onChanged}
      />
    </div>
  )
}
