'use client'

/**
 * Leave encashment: the page's one hook.
 *
 * It reads what the person can cash in (`/options`) and the requests they may see (`/`) together, and after every write reads them again, so the balance, the list and the
 * money line are always the server's. Nothing is guessed: a refused write leaves the lists as they were and hands back the sentence the server wrote.
 *
 *  - `send` asks to cash in days. It answers `{ ok, sentence, fields }` so the card can put the sentence next to the box it is about.
 *  - `decide` and `cancel` act on one row. Their sentence (a refused approval says why in the server's words) is kept per row, and shown in that row.
 *  - `notice` is the one line that says what just happened, until the person does something else.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { COPY } from '@/components/domain/master-setup/copy'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { tell, type Told } from '@/lib/leave-encashment/failure'
import { readMessage, readNote, readOptions, readRows } from '@/lib/leave-encashment/read'
import { leaveEncashmentService } from '@/services/hrms/leave-encashment'
import type { EncashmentOptions, EncashmentRequestInput, EncashmentRow } from '@/types/leave-encashment'

export interface EncashmentNotice {
  tone: 'success' | 'error'
  text: string
}

export interface RowWork {
  busy: boolean
  error: string | null
}

export interface SendResult {
  ok: boolean
  /** The sentence for a refusal or a failure; empty on success. */
  sentence: string
  /** True when the server refused and said why (a sentence to put next to the days), false when the request did not get through at all. */
  refused: boolean
  fields: Record<string, string>
}

export interface LeaveEncashmentState {
  phase: 'loading' | 'ready' | 'error'
  failure: Told | null
  options: EncashmentOptions | null
  rows: EncashmentRow[]
  /** Who is signed in, as the server's rows name them, so "my" rows can be told from "waiting for me". */
  myId: string
  sending: boolean
  notice: EncashmentNotice | null
  work: Record<number, RowWork>
  reload: () => void
  send: (input: EncashmentRequestInput) => Promise<SendResult>
  decide: (row: EncashmentRow, status: 'approved' | 'rejected') => Promise<void>
  cancel: (row: EncashmentRow) => Promise<void>
  clearNotice: () => void
}

export function useLeaveEncashment(): LeaveEncashmentState {
  const { user } = useAuth()
  const userRef = useRef(user)
  const alive = useRef(true)
  const latest = useRef(0)

  const [phase, setPhase] = useState<LeaveEncashmentState['phase']>('loading')
  const [failure, setFailure] = useState<Told | null>(null)
  const [options, setOptions] = useState<EncashmentOptions | null>(null)
  const [rows, setRows] = useState<EncashmentRow[]>([])
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<EncashmentNotice | null>(null)
  const [work, setWork] = useState<Record<number, RowWork>>({})
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    userRef.current = user
  })

  useEffect(() => {
    alive.current = true

    return () => {
      alive.current = false
    }
  }, [])

  const context = useCallback(() => getLaravelContext(userRef.current), [])

  /** The two answers the page is made of, read into its shapes. Sets nothing: the callers decide what to draw. */
  const fetchAll = useCallback(async () => {
    const ctx = context()
    const [optionsBody, rowsBody] = await Promise.all([leaveEncashmentService.getOptions(ctx), leaveEncashmentService.getRequests(ctx)])

    return { options: readOptions(optionsBody), rows: readRows(rowsBody) }
  }, [context])

  const show = useCallback((answer: { options: EncashmentOptions; rows: EncashmentRow[] }) => {
    setOptions(answer.options)
    setRows(answer.rows)
    setFailure(null)
    setPhase('ready')
  }, [])

  /** A read that failed: on the first read there is nothing to show, so it is the error screen; after a write the last answer stays and a line says so. */
  const fail = useCallback((error: unknown, quiet: boolean) => {
    const told = tell(error)

    if (quiet) {
      setNotice({ tone: 'error', text: told.sentence })
      return
    }

    setFailure(told)
    setPhase('error')
  }, [])

  // The first read, and "Try again". Only an answer sets state, never the effect itself; a question that has been asked again meanwhile is dropped.
  useEffect(() => {
    const ticket = ++latest.current

    fetchAll().then(
      (answer) => {
        if (alive.current && ticket === latest.current) show(answer)
      },
      (error: unknown) => {
        if (alive.current && ticket === latest.current) fail(error, false)
      },
    )
  }, [fetchAll, attempt, show, fail])

  /** "Try again": the skeleton again, then the read. */
  const reload = useCallback(() => {
    setPhase('loading')
    setFailure(null)
    setAttempt((count) => count + 1)
  }, [])

  /** A read after a write: what is on screen stays until the new answer is in. */
  const refresh = useCallback(async () => {
    const ticket = ++latest.current

    try {
      const answer = await fetchAll()
      if (alive.current && ticket === latest.current) show(answer)
    } catch (error) {
      if (alive.current && ticket === latest.current) fail(error, true)
    }
  }, [fetchAll, show, fail])

  const send = useCallback(
    async (input: EncashmentRequestInput): Promise<SendResult> => {
      setSending(true)
      setNotice(null)

      try {
        const body = await leaveEncashmentService.requestCashIn(context(), input)
        if (alive.current) setNotice({ tone: 'success', text: readMessage(body) ?? COPY.cashSent })
        await refresh()

        return { ok: true, sentence: '', refused: false, fields: {} }
      } catch (error) {
        const told = tell(error)

        return { ok: false, sentence: told.sentence, refused: told.kind === 'refused', fields: told.fields }
      } finally {
        if (alive.current) setSending(false)
      }
    },
    [context, refresh],
  )

  const markWork = useCallback((id: number, next: RowWork | null) => {
    if (!alive.current) return
    setWork((current) => {
      const copy = { ...current }
      if (next === null) delete copy[id]
      else copy[id] = next

      return copy
    })
  }, [])

  const decide = useCallback(
    async (row: EncashmentRow, status: 'approved' | 'rejected') => {
      markWork(row.id, { busy: true, error: null })
      setNotice(null)

      try {
        const body = await leaveEncashmentService.decide(context(), row.id, status)
        const note = readNote(body)
        const said = status === 'approved' ? COPY.cashApproved(row.employee_name) : COPY.cashRejected(row.employee_name)

        if (alive.current) setNotice({ tone: 'success', text: note ? `${said} ${note}` : said })
        markWork(row.id, null)
        await refresh()
      } catch (error) {
        markWork(row.id, { busy: false, error: tell(error).sentence })
      }
    },
    [context, refresh, markWork],
  )

  const cancel = useCallback(
    async (row: EncashmentRow) => {
      markWork(row.id, { busy: true, error: null })
      setNotice(null)

      try {
        await leaveEncashmentService.cancel(context(), row.id)

        if (alive.current) setNotice({ tone: 'success', text: COPY.cashCancelled })
        markWork(row.id, null)
        await refresh()
      } catch (error) {
        markWork(row.id, { busy: false, error: tell(error).sentence })
      }
    },
    [context, refresh, markWork],
  )

  const clearNotice = useCallback(() => setNotice(null), [])

  return { phase, failure, options, rows, myId: String(getLaravelContext(user).userId), sending, notice, work, reload, send, decide, cancel, clearNotice }
}
