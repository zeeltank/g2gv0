'use client'

/**
 * G-UI-01 — the route container for the capability screen.
 *
 * `CmMyCapability` is PRESENTATIONAL: it takes a `gap` and renders it, which is
 * why it could be unit-reasoned about and still be unreachable. Content-map
 * components take no props, so it needed a container to fetch with. That missing
 * container is the whole of why Slice 1's deliverable could not be opened by
 * anyone — the component was correct, the API was correct, and nothing joined
 * them.
 *
 * THE SUBJECT IS THE TOKEN OWNER. There is no user_id picker here: an employee
 * sees their own gap, and the server returns 403 for a colleague (asserted by the
 * smoke suite). A picker for elevated roles is a separate screen with its own
 * permission, not a parameter on this one.
 *
 * DA3 (5 Dec 2026): THE READY STATE IS NOW THE OWNER'S CHOSEN LAYOUT (mock-up 1, "where I stand"), drawn by the props-only <CmMyCapabilityView>: how many requirements are met, the
 * one next step, every requirement with a level bar, what is coming up, and what the five levels mean. Everything below it stays exactly as it was - required learning, the
 * self-rating panel, the assessment, the history - and so do the loading, no-role, gated and error states, with their wording. The old table component (cm-my-capability.tsx)
 * is no longer mounted here; it is left in place and exported.
 *
 * THREE THINGS LOAD INDEPENDENTLY OF THE GAP, and a failure in any of them never blanks the page: the next step and the role name (GET /competency/my-capability?include=next_step),
 * and the three "coming up" reads (hooks/use-my-capability-coming-up.ts). They start only once the gap says the page is ready, so a person who sees the gated or no-role state fires
 * none of them.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Skeleton } from '@/components/ui/skeleton'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ClipboardList, UserRound, WifiOff } from 'lucide-react'
import { CmMyCapabilityView } from './cm-my-capability-view'
import { CmGapLearningPanel } from './cm-gap-learning-panel'
import { CmCapabilityProgress } from './cm-capability-progress'
// The employee's own assessment, below their capability. Mounted here rather
// than on a new menu because this screen ALREADY means 'my own capability' and
// already carries the employee's identity from their token — a separate menu
// would need its own rights row to say the same thing twice.
import { CmMyAssessment } from './cm-my-assessment'
// The rating control. It lives here because this screen already means 'my
// own capability' and already carries the employee's identity from their
// token. The only other rating UI sits in the Employee Directory, which
// employees do not have — so self-rating was unreachable by the people
// it is for.
import { CmSelfRatingPanel } from './cm-self-rating-panel'
import { competencyGapService, type CompetencyGap } from '@/services/competency/gap'
import { myRatingService, type MyNextStep } from '@/services/competency/my-rating'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { LMS_MY_LEARNING_ACCESS_LINK } from '@/lib/gtg-navigation'
import { hidesEmptyPanels, type Load } from '@/lib/competency/my-capability-view'
import { useMyCapabilityComingUp } from '@/hooks/use-my-capability-coming-up'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'

/**
 * WHAT THIS SCREEN IS FOR, IN PLAIN WORDS.
 *
 * Shown on every state where there is nothing to display. A person who lands on
 * an empty screen should learn what it is meant to do and what would fill it —
 * not be told a percentage and left to work it out.
 *
 * THE VOCABULARY IS DELIBERATELY ORDINARY. "Capability coverage at 50%" is a
 * sentence for whoever built the gate, not for the employee reading it. The same
 * fact stated as "your company has not finished checking people's skills yet"
 * needs no glossary.
 */
function WhatThisIs({ steps }: { steps: string[] }) {
  return (
    <Card className="mx-auto mt-6 max-w-xl p-5 text-left">
      <h4 className="text-sm font-semibold">What this page shows you</h4>
      <p className="mt-1 text-sm text-muted-foreground">
        Your job needs certain skills. This page lists them, shows which ones you have already been
        checked on, and points out the ones where you are not there yet — so you know what to work
        on next.
      </p>

      <h4 className="mt-5 text-sm font-semibold">How it gets filled in</h4>
      <ol className="mt-2 flex flex-col gap-2">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-3 text-sm text-muted-foreground">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-foreground">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>

      <p className="mt-5 text-xs text-muted-foreground">
        Nothing here is filled in by you. Your manager or HR team sets it up, and this page updates
        on its own once they do.
      </p>
    </Card>
  )
}

/**
 * THE READY STATE (DA3). A component of its own so the reads that only make sense once the gap is ready - the next step and the three "coming up" parts - start here and not
 * before: a person shown the gated or no-role page asks for none of them.
 *
 * `version` goes up whenever the person saves a self-rating, so the next step is read again and the card never says "0.73 short" about a level they have just raised.
 */
function ReadyPage({
  gap,
  version,
  selfRating,
  assessment,
  progress,
}: {
  gap: CompetencyGap | null
  version: number
  selfRating: ReactNode
  assessment: ReactNode
  progress: ReactNode
}) {
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  const levelNames = useProficiencyNames()
  const comingUp = useMyCapabilityComingUp()
  const [roleName, setRoleName] = useState<string | null>(null)
  const [nextStep, setNextStep] = useState<Load<MyNextStep | null>>({ status: 'loading' })
  const selfRatingRef = useRef<HTMLDivElement>(null)
  const assessmentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const context = getLaravelContext()
    let cancelled = false
    if (!isLaravelContextReady(context)) {
      // Deferred out of the effect body (react-hooks/set-state-in-effect), as the self-rating panel's load is.
      queueMicrotask(() => {
        if (!cancelled) setNextStep({ status: 'error', message: 'You are not signed in.' })
      })
      return () => {
        cancelled = true
      }
    }

    myRatingService
      .capability(context, { nextStep: true })
      .then((res) => {
        if (cancelled) return
        setRoleName(res.data?.jobrole ?? null)
        // An older server does not send the key: that is "no card", not an error.
        setNextStep({ status: 'ready', data: res.data?.next_step ?? null })
      })
      .catch((e: unknown) => {
        if (cancelled) return
        // A re-read after a self-rating keeps the card that is already on screen rather than swapping it for an apology.
        setNextStep((previous) =>
          previous.status === 'ready'
            ? previous
            : { status: 'error', message: e instanceof Error && e.message ? e.message : 'The request failed.' },
        )
      })

    return () => {
      cancelled = true
    }
  }, [version])

  const scrollTo = (el: HTMLElement | null) => {
    if (!el) return
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView?.({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }

  /*
   * "Update my self-rating" TAKES THE PERSON TO THAT COMPETENCY IN THE EXISTING PANEL, which is left exactly as it is: its competency blocks carry no id, so the block is found by
   * the competency's name in its heading. If it is not found (the panel is still loading, or has nothing for that competency) the person lands on the panel itself - never nowhere.
   */
  const goToSelfRating = (_competencyId: number, competencyName: string) => {
    const host = selfRatingRef.current
    if (!host) return
    const heading = Array.from(host.querySelectorAll('h4')).find((h) => h.textContent?.trim() === competencyName)
    const block = (heading?.parentElement?.parentElement as HTMLElement | null | undefined) ?? host
    scrollTo(block)
    block.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true })
  }

  const openCourse = (courseId: number) => {
    router.push(`${resolveAccessLink(LMS_MY_LEARNING_ACCESS_LINK)}?course_id=${courseId}`)
  }

  return (
    <div className="flex flex-col gap-8">
      <CmMyCapabilityView
        gap={gap}
        roleName={roleName}
        nextStep={nextStep}
        comingUp={comingUp}
        levelNames={levelNames}
        onUpdateSelfRating={goToSelfRating}
        onOpenCourse={openCourse}
        onGoToAssessment={() => scrollTo(assessmentRef.current)}
      />
      {/* The report is the first evidence surface after the role requirements. It reads the shared
       * capability-progress contract, so the employee sees the same history and source facts as
       * the separate Capability Progress screen. */}
      <div className="empty:hidden">{progress}</div>
      {/*
       * Sibling panel, directly under the requirements — reads the SAME `gap` object rather than fetching again. `assigned_course` / `no_course_available` ride on the same
       * CompetencyGapRow this screen already has in hand, so there is no second request to fail independently of the table above it.
       */}
      <CmGapLearningPanel gap={gap} />
      {/* Takes no props. It cannot be pointed at another person because it accepts no subject — the endpoints behind it have no user_id. */}
      <div ref={selfRatingRef} className="empty:hidden">{selfRating}</div>
      <div ref={assessmentRef} className="empty:hidden">{assessment}</div>
    </div>
  )
}

export function CmMyCapabilityScreen() {
  const [gap, setGap] = useState<CompetencyGap | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'no-role' | 'gated'>('loading')
  // The readiness gate's OWN words. It says which gate, why, and what clears it —
  // replacing that with a generic message throws away the only actionable part.
  const [gate, setGate] = useState<{ message: string; remedy: string | null } | null>(null)
  // Goes up when the person saves a self-rating, so the numbers above it are read again (a silent re-read: see the effect).
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    const context = getLaravelContext()
    let cancelled = false
    if (!isLaravelContextReady(context)) {
      // Deferred out of the effect body (react-hooks/set-state-in-effect), as the self-rating panel's load is.
      queueMicrotask(() => {
        if (!cancelled) setState('error')
      })
      return () => {
        cancelled = true
      }
    }

    competencyGapService
      .mine(context, Number(context.userId))
      .then((res) => {
        if (cancelled) return
        setGap(res.data ?? null)
        setState('ready')
      })
      .catch((err) => {
        if (cancelled) return
        // A re-read after a self-rating that fails keeps what is on screen: the person did nothing wrong, and the last good numbers are better than an error page.
        if (version > 0) return
        // 422 is the server saying "this employee has no job role", which is a
        // real state and not a failure. Reporting it as an error would tell
        // someone their screen is broken when their record is simply incomplete.
        // 409 = A READINESS GATE IS BLOCKING THIS, and it is not a failure at
        // all. The server returns which gate, the shortfall, and the remedy.
        // Reporting that as "a connection problem" sends someone to look at the
        // network for a state the server just explained in words.
        if (err?.status === 409) {
          // ApiError carries `status` and `message` — and NOTHING ELSE. It is
          // constructed as `new ApiError(payload.message, response.status,
          // payload.errors)`, so the gate's `remedy` field is DROPPED before it
          // reaches here. Reading err.body would have silently shown the
          // fallback text instead of the server's real one.
          //
          // err.message DOES carry the server's sentence, which names the gate,
          // the threshold and the current value. That is the useful half.
          setGate({
            message: String(err?.message ?? 'This screen is waiting on a readiness gate.'),
            remedy: null,
          })
          setState('gated')
          return
        }
        setState(err?.status === 422 ? 'no-role' : 'error')
      })

    return () => {
      cancelled = true
    }
  }, [version])

  /*
   * THE ASSESSMENT IS NOT PART OF THE GAP, AND MUST NOT SHARE ITS FATE.
   *
   * <CmMyAssessment /> used to sit at the bottom of this component, AFTER four
   * early returns for the capability-gap fetch: loading, no-role, gated and
   * error. So if the gap call 422'd (no job role), 409'd (readiness gate) or
   * simply failed, the employee never saw a published assessment they were
   * perfectly entitled to take - two features with completely independent
   * preconditions, coupled by nothing but render order.
   *
   * It is rendered FIRST now and outside every one of those branches, because
   * `/competency/ai-assessment/mine` answers for itself: it returns its own
   * empty state with its own reason, and needs nothing this screen fetched.
   */
  // P2: on the ready page of a role with no requirements, the three panels below hide when they loaded and are empty; in every other state they stay exactly as they were
  const hideEmpty = hidesEmptyPanels(state, gap)
  const assessment = <CmMyAssessment hideWhenEmpty={hideEmpty} />

  /*
   * SELF-RATING SURVIVES EVERY BRANCH BELOW, for the same reason the
   * assessment does — it answers for itself.
   *
   * The gap fetch can 422 (no job role), 409 (a readiness gate) or simply
   * fail. None of those stop an employee recording their own view:
   * /my-capability is a different endpoint with different preconditions and
   * its own empty state. Rendering this only in the happy branch would
   * repeat exactly the coupling the assessment was moved out of.
   */
  // `onSaved`: a rating just saved here changes the numbers drawn above it, so they are read again.
  const selfRating = <CmSelfRatingPanel onSaved={refresh} hideWhenEmpty={hideEmpty} />
  /*
   * How each of those numbers got there.
   *
   * Mounted outside every early-return branch, like the two panels above it and
   * for the same documented reason: a failure fetching the gap says nothing
   * about whether this record can be read, and hiding it because an unrelated
   * call failed is how a real answer becomes invisible.
   *
   * No userId — the endpoint defaults to the caller, so this cannot be pointed
   * at anybody else however the page is loaded.
   */
  const progress = <CmCapabilityProgress title="How your capability has changed" hideWhenEmpty={hideEmpty} />

  if (state === 'loading') {
    // SKELETON, NOT A SENTENCE. The design system ships one; a hand-written
    // "Loading…" line is a second loading language in the same product, and it
    // gives no sense of what is arriving. The shapes match the real content.
    return (
      <div className="flex flex-col gap-4 p-6">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80" />
        <div className="flex flex-col gap-3 pt-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        {/* THE ASSESSMENT SURVIVES THIS BRANCH.
            Whatever the capability gap could not answer, a published assessment
            is still takeable - it depends on none of it. */}
        {selfRating}
        {assessment}
      </div>
    )
  }

  if (state === 'no-role') {
    return (
      <div className="p-6">
        <EmptyState
          icon={<UserRound className="size-8" />}
          title="Your job role has not been set yet"
          description="This page compares you against the role you hold, so it needs to know what that role is."
        />
        <WhatThisIs
          steps={[
            'Your HR team records which job role you hold.',
            'They list the skills that role needs.',
            'Someone checks how you are doing on each one.',
            'This page then shows where you stand.',
          ]}
        />
        {/* THE ASSESSMENT SURVIVES THIS BRANCH.
            Whatever the capability gap could not answer, a published assessment
            is still takeable - it depends on none of it. */}
        {selfRating}
        {assessment}
      </div>
    )
  }

  if (state === 'gated') {
    // THE RAW GATE SENTENCE IS NO LONGER SHOWN. It read "This needs capability
    // coverage at 50% or above. It is currently 0%." — accurate, and meaningless
    // to the person reading it. They cannot act on a percentage, and it sounds
    // like a fault rather than a normal early state.
    //
    // The server message is kept in `gate.message` and rendered only as small
    // print, so support can still see the exact reason without it being the
    // headline.
    return (
      <div className="p-6">
        <EmptyState
          icon={<ClipboardList className="size-8" />}
          title="Not enough people have been checked yet"
          description="Your company is still setting this up. Once enough people have had their skills checked, your own results appear here automatically."
        />
        <WhatThisIs
          steps={[
            'HR lists the skills each job role needs.',
            'Managers check how people are doing on those skills.',
            'Once about half the team has been checked, this page opens.',
            'You will then see your own skills and where the gaps are.',
          ]}
        />
        {gate?.message && (
          <p className="mx-auto mt-4 max-w-xl text-center text-xs text-muted-foreground">
            Technical detail for your IT team: {gate.message}
          </p>
        )}
        {/* THE ASSESSMENT SURVIVES THIS BRANCH.
            Whatever the capability gap could not answer, a published assessment
            is still takeable - it depends on none of it. */}
        {selfRating}
        {assessment}
      </div>
    )
  }

  if (state === 'error') {
    // A LOAD FAILURE IS NOT AN EMPTY PROFILE. Reporting a connection problem as
    // "nothing to show" is the dead-bell lie: it tells someone their record is
    // empty when in fact nothing was ever fetched.
    return (
      <div className="p-6">
        <EmptyState
          icon={<WifiOff className="size-8" />}
          title="We could not load your page"
          description="Something went wrong while fetching your details. This is a connection problem, not an empty record — please try again in a moment."
          action={
            <Button variant="outline" onClick={() => window.location.reload()}>
              Try again
            </Button>
          }
        />
        {/* THE BRANCH THAT MOST NEEDED THIS. A failure fetching the capability
            gap says nothing about whether an assessment is takeable, and
            hiding one because an unrelated call failed is how a published
            test becomes invisible. */}
        {selfRating}
        {assessment}
        {progress}
      </div>
    )
  }

  return <ReadyPage gap={gap} version={version} selfRating={selfRating} assessment={assessment} progress={progress} />
}
