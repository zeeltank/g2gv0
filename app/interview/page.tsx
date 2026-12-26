'use client'

/**
 * THE PAGE AN OUTSIDE GUEST INTERVIEWER OPENS (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5; plan Pillar 3, "Door 2").
 *
 * An outside expert has no account of ours. They are sent a link (`/interview?id=IV-ABCD2345`), an Interview ID and a passcode. This page asks for the passcode, and once the details are right
 * it shows the brief of ONE interview (the candidate's tests as a band and gaps, the resume, the panel, the time and the place) and the same scorecard an employee files.
 *
 * LIKE THE OFFER AND THE ASSESSMENT PAGES it is public: `/interview` is a top-level segment that `proxy.ts` never guards, and it mounts neither GtgAppShell nor GtgPageShell (both need a staff
 * token). UNLIKE THEM it also keeps the employee app's providers, the AI field assistant and analytics off (components/portal/portal-boundary.tsx treats it as a bare page), and
 * `next.config.mjs` gives it the headers of every secret-link page (no cache, no referrer, no index, no frame).
 *
 *   - NOTHING IS CALLED UNTIL THE PERSON PRESSES "Open" (the ID in `?id=` only fills the first box). The one exception is a tab that already holds a session in sessionStorage: a reload then asks
 *     the server for the brief again instead of asking for the passcode a second time.
 *   - The passcode lives in a form field and nowhere else: it is not kept after "Open", not in the address, not in storage. The SESSION the server gives back is held in memory and in the tab's
 *     sessionStorage, never localStorage, never the address (lib/interview-guest-api.ts).
 *   - EVERY failure of the door is ONE sentence: "These details did not work, or the access has ended. Ask the hiring team for new ones." A limit says how long to wait.
 *   - Nothing here reads a staff session, sends an Authorization header, or loads a script or a font from elsewhere.
 */

import * as React from 'react'
import { useSearchParams } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { GuestInterviewBrief, type BriefDoor } from '@/components/domain/talent/interviews/interview-brief'
import { MyLoading, formatDay } from '@/components/domain/talent/my-talent-shared'
import { GUEST_FAULT_SENTENCE, GuestDoorError, guestSessionStore, interviewGuestApi, type GuestPage } from '@/lib/interview-guest-api'

/** What the page says when a session that was working stops (it ran out, or HR switched the access off or made new details). Not exported: a Next.js page file may export only the names Next knows. */
const GUEST_SESSION_ENDED_SENTENCE = 'Your session has ended. Type the Interview ID and the passcode again.'

function failureWords(error: unknown): string {
  return error instanceof GuestDoorError ? error.message : GUEST_FAULT_SENTENCE
}

function SignInForm({ initialId, notice, onOpen }: { initialId: string; notice: string | null; onOpen: (accessId: string, passcode: string) => Promise<string | null> }) {
  const idField = React.useId()
  const passField = React.useId()
  const hintId = React.useId()
  const [accessId, setAccessId] = React.useState(initialId)
  const [passcode, setPasscode] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || accessId.trim() === '' || passcode.trim() === '') return

    setBusy(true)
    setProblem(null)
    const failed = await onOpen(accessId.trim(), passcode.trim())

    // on success the page replaces this form; on failure the passcode is cleared so it is typed again on purpose
    setBusy(false)
    if (failed !== null) {
      setProblem(failed)
      setPasscode('')
    }
  }

  return (
    <section aria-labelledby="interview-guest-title" className="mx-auto w-full max-w-md">
      <h1 id="interview-guest-title" className="text-xl font-medium tracking-tight text-foreground">
        Your interview
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Type the Interview ID and the passcode from your invitation. You will see what you need to know about the candidate, and you can give your feedback once the interview has started.
      </p>

      {notice ? (
        <p role="status" className="mt-4 rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground">
          {notice}
        </p>
      ) : null}

      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        <div className="space-y-1.5">
          <label htmlFor={idField} className="text-sm font-medium text-foreground">
            Interview ID
          </label>
          <Input
            id={idField}
            name="interview-id"
            value={accessId}
            onChange={(event) => setAccessId(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="IV-ABCD2345"
            aria-describedby={hintId}
            className="h-10 text-base"
          />
          <p id={hintId} className="text-xs text-muted-foreground">
            It starts with IV-.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={passField} className="text-sm font-medium text-foreground">
            Passcode
          </label>
          <Input
            id={passField}
            name="passcode"
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            placeholder="ABCD-2KQ7"
            className="h-10 text-base"
          />
          <p className="text-xs text-muted-foreground">Eight letters and numbers. Capital letters and the dash do not matter.</p>
        </div>

        <div aria-live="polite" className="empty:hidden">
          {problem ? (
            <p role="alert" className="rounded-lg border border-border bg-card px-4 py-2 text-sm text-foreground">
              {problem}
            </p>
          ) : null}
        </div>

        <Button type="submit" size="lg" disabled={busy || accessId.trim() === '' || passcode.trim() === ''} className="w-full">
          {busy ? 'Opening' : 'Open'}
        </Button>
      </form>

      <p className="mt-6 text-xs text-muted-foreground">This page is for guest interviewers. If you work here, sign in and open My interviews instead.</p>
    </section>
  )
}

function OpenedPage({ page, session, onLeave, onReload, onEnded }: { page: GuestPage; session: string; onLeave: () => void; onReload: () => void; onEnded: () => void }) {
  const door = React.useMemo<BriefDoor>(
    () => ({ loadResumeLink: () => interviewGuestApi.resumeLink(session), transport: interviewGuestApi.transport(session, onEnded), guest: true }),
    [session, onEnded],
  )
  const until = formatDay(page.guest.access_ends_at)

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-border pb-4">
        <div>
          {page.organisation ? <p className="text-sm text-muted-foreground">{page.organisation}</p> : null}
          <p className="text-sm text-foreground">
            Guest interviewer: <span className="font-medium">{page.guest.name}</span>
          </p>
          {until ? <p className="text-xs text-muted-foreground">Your access ends on {until}.</p> : null}
        </div>
        <Button variant="outline" size="sm" onClick={onLeave}>
          Close this page
        </Button>
      </div>

      <GuestInterviewBrief brief={page.brief} door={door} onReload={onReload} />
    </div>
  )
}

function InterviewGuest() {
  const searchParams = useSearchParams()
  const initialId = searchParams?.get('id') ?? ''

  // The first render is the form, on the server and in the browser alike. It used to read the tab's storage right here, so a reload (a tab that holds a session) drew something different
  // from the HTML the server had sent, and React said "Hydration failed" (found in a real browser run, 26 Dec 2026). The held session is noticed once the page has mounted, just below.
  const [phase, setPhase] = React.useState<'resuming' | 'form' | 'open'>('form')
  const [session, setSession] = React.useState<string | null>(null)
  const [page, setPage] = React.useState<GuestPage | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const [fault, setFault] = React.useState<string | null>(null)
  const [attempt, setAttempt] = React.useState(0)

  const backToForm = React.useCallback((words: string | null) => {
    guestSessionStore.clear()
    setSession(null)
    setPage(null)
    setNotice(words)
    setFault(null)
    setPhase('form')
  }, [])

  const ended = React.useCallback(() => backToForm(GUEST_SESSION_ENDED_SENTENCE), [backToForm])

  // once mounted: a tab that holds a session (a reload) goes on to ask for the brief again; a first visit stays on the form and calls nothing
  React.useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => {
      if (!cancelled && guestSessionStore.read()) setPhase((current) => (current === 'form' ? 'resuming' : current))
    })

    return () => {
      cancelled = true
    }
  }, [])

  // a tab that already holds a session asks for the brief again; nothing else is ever called before "Open"
  React.useEffect(() => {
    if (phase !== 'resuming') return
    const held = guestSessionStore.read()
    let cancelled = false

    // nothing held after all (it was cleared a moment ago): the form, once this render has finished
    if (!held) {
      void Promise.resolve().then(() => {
        if (!cancelled) setPhase('form')
      })

      return () => {
        cancelled = true
      }
    }

    void interviewGuestApi
      .brief(held)
      .then((next) => {
        if (cancelled) return
        setSession(held)
        setPage(next)
        setPhase('open')
      })
      .catch((error) => {
        if (cancelled) return
        if (error instanceof GuestDoorError && error.kind === 'refused') return backToForm(GUEST_SESSION_ENDED_SENTENCE)
        // no connection or a fault: the session is still the tab's, so say so and let the person try again
        setFault(failureWords(error))
      })

    return () => {
      cancelled = true
    }
  }, [phase, attempt, backToForm])

  const open = React.useCallback(
    async (accessId: string, passcode: string): Promise<string | null> => {
      try {
        const opened = await interviewGuestApi.open(accessId, passcode)
        guestSessionStore.write(opened.session)
        setSession(opened.session)
        setPage({ organisation: opened.organisation, guest: opened.guest, brief: opened.brief })
        setNotice(null)
        setPhase('open')
        return null
      } catch (error) {
        return failureWords(error)
      }
    },
    [],
  )

  const reload = React.useCallback(() => {
    if (!session) return
    void interviewGuestApi
      .brief(session)
      .then((next) => setPage(next))
      .catch((error) => {
        if (error instanceof GuestDoorError && error.kind === 'refused') ended()
      })
  }, [session, ended])

  if (phase === 'resuming') {
    return fault ? (
      <div className="mx-auto w-full max-w-md">
        <p role="alert" className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
          {fault}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFault(null)
              setAttempt((count) => count + 1)
            }}
          >
            Try again
          </Button>
          <Button variant="ghost" size="sm" onClick={() => backToForm(null)}>
            Type the details again
          </Button>
        </div>
      </div>
    ) : (
      <div className="mx-auto w-full max-w-3xl">
        <MyLoading label="Opening your interview" rows={6} />
      </div>
    )
  }

  if (phase === 'open' && page && session) {
    return <OpenedPage key={session} page={page} session={session} onLeave={() => backToForm('You have closed the page. Your details still work until the access ends.')} onReload={reload} onEnded={ended} />
  }

  return <SignInForm initialId={initialId} notice={notice} onOpen={open} />
}

export default function InterviewGuestPage() {
  return (
    <main className="min-h-screen bg-background px-4 py-8 sm:px-6 sm:py-12">
      <React.Suspense fallback={null}>
        <InterviewGuest />
      </React.Suspense>
    </main>
  )
}
