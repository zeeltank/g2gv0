'use client'

import { useCallback, useRef, useState } from 'react'
import { archiveAutomation, pauseAutomation, resumeAutomation, runAutomationNow, type AutomationRow } from '@/lib/platform/automations'
import { PlatformApiError } from '@/lib/platform/client'
import type { ConfirmOptions } from '@/components/shared/scaffolds/use-confirm'
import { errorInfo } from '@/lib/automation/errors'
import { createKeyKeeper } from '@/lib/automation/keys'
import { aboutLine, archivedNotice, archiveQuestion, pauseQuestion, PAUSED_NOTICE, resumedNotice, runStartedNotice } from '@/lib/automation/questions'

export interface ActionNotice {
  tone: 'success' | 'error'
  text: string
  /** The notice is about a run that was just started, so it offers a way to see it in Run history. */
  started?: boolean
  /** The session ended: the notice offers "Sign in again". */
  signedOut?: boolean
  /** The workflow's name, so the sentence can be said away from its row ("“Weekly review”: Paused.") when the row has left the list. */
  about?: string
}

/** Said after a refusal that means the row on screen was not the truth: the list has been read again, and the row now is. */
const LIST_UPDATED = 'The list has been updated.'

/**
 * What the buttons of a workflow do: Run now, Pause, Start again, Archive. One place, so the list and the detail drawer behave the same.
 *
 * ── RUN NOW ─────────────────────────────────────────────────────────────────
 *
 * Each click gets a fresh key, and the server makes ONE run however many times a key reaches it. Two things keep a double click to one run: the button is disabled while the
 * call is out (a second click cannot happen), and `inFlight` refuses a second call for the same workflow even if React has not drawn the disabled button yet.
 *
 * When the call gets NO ANSWER (a dropped connection) nobody knows whether the run was made, so the key is kept: a press within the next two minutes is the same click as far as
 * the server is concerned, and it makes the run if it was not made and does nothing new if it was. The key is NOT kept for ever (lib/automation/keys.ts, `KEPT_KEY_MS`): the
 * server remembers a key for ever, so a press an hour later with the old key would be answered "It had already been started" for a run the person meant to start. A key is also
 * dropped as soon as the server answers, yes or no.
 *
 * ── ASKING FIRST ────────────────────────────────────────────────────────────
 *
 * Pause and Archive ask, in words that say what they do (lib/automation/questions.ts). Run now and Start again do not: they are what the person just chose to do and can be
 * undone by pausing.
 *
 * ── A ROW THAT WAS OUT OF DATE ──────────────────────────────────────────────
 *
 * A 404 ("There is no such workflow.") or a 409 ("Switch the workflow on before running it.") means somebody else changed the workflow after this list was read, so the row the
 * person pressed is not the truth. The list is read again (the `reload` that kept its pages), and the sentence says so. A 403 or a failure to reach the server says nothing of
 * the sort, and the list is left alone.
 *
 * Every action settles to true when what the server holds has changed under the person: the change was accepted, or the workflow turned out to be different from the row.
 * Either way a screen that shows the workflow (the drawer) has to read it again.
 */
export function useWorkflowActions({ confirm, reload }: { confirm: (options: ConfirmOptions) => Promise<boolean>; reload: () => void }) {
  const [busy, setBusy] = useState<ReadonlySet<number>>(() => new Set())
  const [notices, setNotices] = useState<Readonly<Record<number, ActionNotice>>>({})
  const [pageNotice, setPageNotice] = useState<ActionNotice | null>(null)
  const inFlight = useRef(new Set<number>())
  const keys = useRef<ReturnType<typeof createKeyKeeper> | null>(null)
  if (keys.current === null) keys.current = createKeyKeeper()

  const mark = useCallback((id: number, on: boolean) => {
    setBusy((previous) => {
      const next = new Set(previous)
      if (on) next.add(id)
      else next.delete(id)

      return next
    })
  }, [])

  const say = useCallback((id: number, notice: ActionNotice | null) => {
    setNotices((previous) => {
      const next = { ...previous }
      if (notice) next[id] = notice
      else delete next[id]

      return next
    })
  }, [])

  /** What the failed call said, on the row. True when the row on screen was out of date, and the list has been read again. */
  const failure = useCallback((row: AutomationRow, cause: unknown, fallback: string) => {
    const info = errorInfo(cause, fallback)
    const outOfDate = cause instanceof PlatformApiError && (cause.status === 404 || cause.status === 409)
    say(row.id, { tone: 'error', text: outOfDate ? `${info.message} ${LIST_UPDATED}` : info.message, signedOut: info.signedOut, about: row.name })
    if (outOfDate) reload()

    return { info, outOfDate }
  }, [say, reload])

  /**
   * Runs `work` for one workflow with its row marked busy, and does nothing at all when a call for that workflow is already out. True when what the server holds changed, so a
   * caller (the drawer) knows whether what it shows has to be read again.
   */
  const guarded = useCallback(async (id: number, work: () => Promise<boolean>): Promise<boolean> => {
    if (inFlight.current.has(id)) return false
    inFlight.current.add(id)
    mark(id, true)
    try {
      return await work()
    } finally {
      inFlight.current.delete(id)
      mark(id, false)
    }
  }, [mark])

  const runNow = useCallback((row: AutomationRow) => guarded(row.id, async () => {
    say(row.id, null)
    const key = keys.current!.take(row.id)
    try {
      const result = await runAutomationNow(row.id, key)
      keys.current!.drop(row.id)
      say(row.id, { tone: 'success', text: runStartedNotice(result.created), started: true, about: row.name })
      reload()

      return true
    } catch (cause) {
      const { info, outOfDate } = failure(row, cause, 'It could not be started. Check your connection and try again.')
      if (info.noAnswer) keys.current!.keep(row.id, key)
      else keys.current!.drop(row.id)

      return outOfDate
    }
  }), [guarded, say, failure, reload])

  const pause = useCallback(async (row: AutomationRow): Promise<boolean> => {
    if (inFlight.current.has(row.id)) return false
    if (!(await confirm({ ...pauseQuestion(row.name), tone: 'default' }))) return false

    return guarded(row.id, async () => {
      say(row.id, null)
      try {
        await pauseAutomation(row.id)
        say(row.id, { tone: 'success', text: PAUSED_NOTICE, about: row.name })
        reload()

        return true
      } catch (cause) {
        return failure(row, cause, 'It could not be paused. Check your connection and try again.').outOfDate
      }
    })
  }, [confirm, guarded, say, failure, reload])

  const resume = useCallback((row: AutomationRow) => guarded(row.id, async () => {
    say(row.id, null)
    try {
      await resumeAutomation(row.id)
      say(row.id, { tone: 'success', text: resumedNotice(row.trigger_kind), about: row.name })
      reload()

      return true
    } catch (cause) {
      return failure(row, cause, 'It could not be started again. Check your connection and try again.').outOfDate
    }
  }), [guarded, say, failure, reload])

  const archive = useCallback(async (row: AutomationRow): Promise<boolean> => {
    if (inFlight.current.has(row.id)) return false
    if (!(await confirm({ ...archiveQuestion(row.name), tone: 'destructive' }))) return false

    return guarded(row.id, async () => {
      say(row.id, null)
      setPageNotice(null)
      try {
        await archiveAutomation(row.id)
        // The row leaves the list, so the sentence cannot stay on it: it goes above the list instead.
        setPageNotice({ tone: 'success', text: archivedNotice(row.name) })
        reload()

        return true
      } catch (cause) {
        return failure(row, cause, 'It could not be archived. Check your connection and try again.').outOfDate
      }
    })
  }, [confirm, guarded, say, failure, reload])

  /** Forgets what was said about earlier actions, for a list that has changed under them (another filter): the sentences belonged to the list they were said in. */
  const clearNotices = useCallback(() => setNotices((previous) => (Object.keys(previous).length === 0 ? previous : {})), [])

  return { busy, notices, pageNotice, clearPageNotice: () => setPageNotice(null), clearNotices, runNow, pause, resume, archive }
}

/** The sentence of a notice, said away from its row: with the workflow's name in front. */
export function strayText(notice: ActionNotice): string {
  return notice.about ? aboutLine(notice.about, notice.text) : notice.text
}
