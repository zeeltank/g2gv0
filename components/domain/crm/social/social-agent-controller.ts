'use client'

import { useEffect, useRef, useState } from 'react'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { isRunWorking } from '@/lib/social/agent-words'
import {
  POLL_MS, acceptedMessage, agentErrorSentence, blockedReason, chosenAttach, dailyPublishQuestion, draftChoice, editsFromDraft, formChangedSince, initialAgentForm, nextPollDelay, pendingSteps, postProblems,
  primaryAction, startCheck, toAcceptInput, toDailyInput, toRunInput, type AcceptChoice, type AgentForm, type DraftEdits,
} from '@/lib/social/agent-panel-state'
import { accountLabel, platformsOf, toggleAccount } from '@/lib/social/composer-state'
import { browserStorage, readRemembered, rememberKey, writeRemembered } from '@/lib/social/composer-storage'
import { socialAgentService, type AgentPictureMode, type AgentRun } from '@/services/social/agent'
import type { SocialAgentPanelProps } from './social-agent-panel'
import { platformLabel } from './social-platform'

/** A sentence about what just went wrong, and which part of the screen it belongs to (the form's button or the result's buttons). */
export interface AgentError {
  where: 'form' | 'result'
  message: string
}

/** What the person is waiting for. A finished run has three buttons; `origin` says which was pressed, so only that one shows it is working. */
export type AgentBusy =
  | { step: 'writing' }
  | { step: 'picture' }
  | { step: 'daily' }
  | { step: 'accepting'; origin: 'primary' | 'draft' | 'composer' }

/**
 * Everything the agent screen does that is not drawing: the form, the run and the calls to the server in their order. One place, so the screen reads as a layout.
 *
 * The order is the contract's: `createRun` answers once the words are written (the picture and the video are made afterwards), so the screen asks about the run every three seconds
 * for as long as it is working and not a moment longer; then the person reads, edits, and one `accept` makes the post. Nothing here sends anything to a network by itself: a post only
 * goes anywhere when the person presses the big button, and the server decides what that is allowed to do.
 */
export function useAgentController(props: SocialAgentPanelProps) {
  const { context, accounts, viewer, limits, options, initialPlannedFor, initialConnectorIds, onAccepted, onOpenInComposer, onDailyStarted, onClose, pollMs } = props

  const [first] = useState(() => {
    const now = new Date()
    return {
      now,
      form: initialAgentForm({
        accounts, now, initialConnectorIds, initialPlannedFor, remembered: readRemembered(browserStorage(), rememberKey(context)), maxAccounts: limits.max_accounts,
      }),
    }
  })
  const [form, setForm] = useState<AgentForm>(first.form)
  const [now, setNow] = useState(first.now)
  const [run, setRun] = useState<AgentRun | null>(null)
  const [edits, setEdits] = useState<DraftEdits | null>(null)
  const [wantedAttach, setWantedAttach] = useState<'picture' | 'video' | null>(null)
  const [busy, setBusy] = useState<AgentBusy | null>(null)
  const [error, setError] = useState<AgentError | null>(null)
  const [pollProblem, setPollProblem] = useState(false)
  const [pollRound, setPollRound] = useState(0)
  const [runsLeft, setRunsLeft] = useState(options.runs_left_today)
  // The form the post on screen was written from. "The form changed" compares the form with THIS, never with what the server answered (it cleans words, writes times its own way and
  // reads "without review" from the words, none of which is a change the person made).
  const [written, setWritten] = useState<AgentForm | null>(null)
  const [dialog, setDialog] = useState<'leave' | 'publish' | 'again' | 'daily' | null>(null)
  const alive = useRef(true)
  // A second press in the same moment must not send a second request (a state flag only changes after the next render).
  const inFlight = useRef(false)
  // Where focus goes back to when a question is answered: the button that asked it (every question of this screen uses this one).
  const returnFocus = useReturnFocus()

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  // the clock the checks read: a time that is far enough away can become too close while the screen is open
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // ── what the form means now ─────────────────────────────────────────────────

  // The options with the runs left as this screen counts them (each run it starts uses one).
  const live = { ...options, runs_left_today: runsLeft }
  // A daily agent has its own time, so a time picked for one post is not part of it.
  const asked: AgentForm = form.daily && form.whenChoice !== 'words' ? { ...form, whenChoice: 'words' } : form
  const working = run !== null && isRunWorking(run.status)
  const writing = busy?.step === 'writing'
  const locked = busy !== null || working
  const runCheck = startCheck(asked, { options: live, accounts, now, target: 'run' })
  const dailyCheck = startCheck(asked, { options: live, accounts, now, target: 'daily' })
  const stale = run !== null && written !== null && formChangedSince(asked, written)
  const chosen = accounts.filter((account) => form.connectorIds.includes(account.id))
  const platforms = platformsOf(form.connectorIds, accounts)
  const attach = run ? chosenAttach(run, wantedAttach, platforms, accounts) : null
  const hasDraft = edits !== null && run !== null && run.status !== 'done'

  // ── the result ──────────────────────────────────────────────────────────────

  const names = chosen.map((account) => `${platformLabel(account.platform)} ${accountLabel(account)}`)
  const primary = run && run.draft ? primaryAction({ connectorIds: form.connectorIds, accountNames: names, run, viewer, now }) : null
  const saveAsDraft = run && run.draft ? draftChoice(run, now) : null
  const problems = run && edits ? postProblems({ edits, run, attach, connectorIds: form.connectorIds, accounts }) : []
  const primaryBlocked = run && primary ? blockedReason({ choice: primary, run, edits, problems }) : null
  const draftBlocked = run && saveAsDraft ? blockedReason({ choice: saveAsDraft, run, edits, problems: [] }) : null
  // While the request that writes the post is still on its way there is no run yet: the track shows the one step the server is on.
  const steps = run ? run.steps : writing ? pendingSteps(asked) : null

  // ── asking about a working run ──────────────────────────────────────────────
  // One timer at a time, started when a run begins to work and cleared the moment it stops (or the screen goes), so nothing asks once it is no longer needed. An answer is only used for
  // the run it was asked about, and only while this effect is the current one.
  const runId = run?.id ?? null
  useEffect(() => {
    if (runId === null || !working) return
    const id = runId
    const scale = (pollMs ?? POLL_MS) / POLL_MS
    let cancelled = false
    let failures = 0
    let timer: number | undefined

    function later() {
      const delay = nextPollDelay('picture', failures)
      if (delay === null) { setPollProblem(true); return }
      timer = window.setTimeout(ask, Math.max(1, Math.round(delay * scale)))
    }
    async function ask() {
      try {
        const next = (await socialAgentService.run(context, id)).data
        if (cancelled) return
        failures = 0
        setRun((current) => (current && current.id === next.id ? next : current))
        setEdits((current) => current ?? (next.draft ? editsFromDraft(next.draft) : null))
        if (isRunWorking(next.status)) later()
      } catch {
        if (cancelled) return
        failures += 1
        later()
      }
    }

    timer = window.setTimeout(ask, Math.max(1, Math.round(POLL_MS * scale)))
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [context, runId, working, pollMs, pollRound])

  // the browser's own "leave this page?" question, only while there is a post the agent wrote that nobody has saved
  useEffect(() => {
    if (!hasDraft) return
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [hasDraft])

  // ── editing ─────────────────────────────────────────────────────────────────

  const change = (patch: Partial<AgentForm>) => { setForm((before) => ({ ...before, ...patch })); setError(null) }
  const toggle = (id: number) => {
    setForm((before) => ({ ...before, connectorIds: toggleAccount(before.connectorIds, id, accounts, limits.max_accounts, new Date()) }))
    setError(null)
  }
  const setDaily = (daily: boolean) => change(daily ? { daily, whenChoice: 'words' } : { daily })
  const edit = (patch: Partial<DraftEdits>) => { setEdits((before) => (before ? { ...before, ...patch } : before)); setError(null) }
  const attachChoice = (next: 'picture' | 'video') => { setWantedAttach(next); setError(null) }

  // ── calls ───────────────────────────────────────────────────────────────────

  const begin = () => {
    if (inFlight.current) return false
    inFlight.current = true
    return true
  }

  /** Writes the post (and the preview of a daily agent): one run. Nothing is sent anywhere. */
  const write = async () => {
    if (busy !== null || working || !runCheck.ok || !begin()) return
    const sent = asked
    setError(null)
    setBusy({ step: 'writing' })
    setRun(null)
    setWritten(null)
    setEdits(null)
    setWantedAttach(null)
    setPollProblem(false)
    try {
      const created = (await socialAgentService.createRun(context, toRunInput(sent))).data
      if (!alive.current) return
      setRun(created)
      setWritten(sent)
      setEdits(created.draft ? editsFromDraft(created.draft) : null)
      setRunsLeft((left) => Math.max(0, left - 1))
    } catch (reason) {
      if (alive.current) setError({ where: 'form', message: agentErrorSentence(reason, 'The agent could not write the post.') })
    } finally {
      inFlight.current = false
      if (alive.current) setBusy(null)
    }
  }

  /** "Start daily agent": from now on a post is written every day at the chosen time. */
  const startDaily = async () => {
    if (busy !== null || !dailyCheck.ok || !begin()) return
    setError(null)
    setBusy({ step: 'daily' })
    try {
      const agent = (await socialAgentService.createAgent(context, toDailyInput(asked, options))).data
      writeRemembered(browserStorage(), rememberKey(context), form.connectorIds)
      if (alive.current) onDailyStarted(agent)
    } catch (reason) {
      if (alive.current) setError({ where: 'form', message: agentErrorSentence(reason, 'The daily agent could not be started.') })
    } finally {
      inFlight.current = false
      if (alive.current) setBusy(null)
    }
  }

  /** A new picture (or the card) for the same words; the video is made again when it was asked for. */
  const newPicture = async (mode: AgentPictureMode) => {
    if (!run || busy !== null || working || !begin()) return
    setError(null)
    setBusy({ step: 'picture' })
    setPollProblem(false)
    try {
      const next = (await socialAgentService.newPicture(context, run.id, mode)).data
      if (!alive.current) return
      setRun(next)
      setWantedAttach(null)
    } catch (reason) {
      if (alive.current) setError({ where: 'result', message: agentErrorSentence(reason, 'The picture could not be made again.') })
    } finally {
      inFlight.current = false
      if (alive.current) setBusy(null)
    }
  }

  /** Makes the post from the run as the person edited it. `origin` says which button was pressed. */
  const accept = async (choice: AcceptChoice, origin: 'primary' | 'draft' | 'composer') => {
    if (!run || !edits || busy !== null || !begin()) return
    setDialog(null)
    setError(null)
    setBusy({ step: 'accepting', origin })
    try {
      const answer = (await socialAgentService.accept(context, run.id, toAcceptInput(choice, edits, form.connectorIds, attach))).data
      if (form.connectorIds.length > 0) writeRemembered(browserStorage(), rememberKey(context), form.connectorIds)
      if (!alive.current) return
      if (origin === 'composer') onOpenInComposer(answer.post)
      else onAccepted(answer.post, acceptedMessage(choice, answer))
    } catch (reason) {
      if (alive.current) setError({ where: 'result', message: agentErrorSentence(reason, 'The post could not be saved.') })
    } finally {
      inFlight.current = false
      if (alive.current) setBusy(null)
    }
  }

  /** The big button: publishing goes public at once, so it asks first; everything else just does it. */
  const pressPrimary = () => {
    if (!primary || primaryBlocked !== null || busy !== null) return
    if (primary.confirm) setDialog('publish')
    else void accept(primary, 'primary')
  }
  const saveDraft = () => { if (saveAsDraft && draftBlocked === null) void accept(saveAsDraft, 'draft') }
  const openInComposer = () => { if (saveAsDraft && draftBlocked === null) void accept(saveAsDraft, 'composer') }

  /** "Write the post" / "Write it again": when a post is on screen that would be lost, ask first. */
  const pressWrite = () => {
    if (busy !== null || working || !runCheck.ok) return
    if (edits !== null) setDialog('again')
    else void write()
  }
  const confirmAgain = () => { setDialog(null); void write() }

  /** "Start daily agent": an agent that publishes by itself asks first, in plain words; one that waits for approval does not. */
  const pressStartDaily = () => {
    if (busy !== null || !dailyCheck.ok) return
    if (asked.review === 'auto') setDialog('daily')
    else void startDaily()
  }
  const confirmDaily = () => { setDialog(null); void startDaily() }
  const dailyQuestion = dailyPublishQuestion(asked, options, names)

  /** Asks about the run once more after the screen gave up (six answers in a row did not come). */
  const checkAgain = () => { setPollProblem(false); setPollRound((round) => round + 1) }

  const leave = () => {
    if (busy !== null) return
    if (hasDraft) setDialog('leave')
    else onClose()
  }

  return {
    // data
    context, accounts, viewer, limits, options: live, form, now, run, edits, error, pollProblem, dialog, busy, returnFocus, dailyQuestion,
    // derived
    asked, working, writing, locked, runCheck, dailyCheck, stale, chosen, platforms, attach, hasDraft, steps, primary, saveAsDraft, problems, primaryBlocked, draftBlocked, names,
    // actions
    change, toggle, setDaily, edit, attachChoice, write, startDaily, newPicture, accept, pressPrimary, saveDraft, openInComposer, pressWrite, confirmAgain, pressStartDaily, confirmDaily, checkAgain, leave, setDialog, onClose,
  }
}

export type AgentController = ReturnType<typeof useAgentController>
