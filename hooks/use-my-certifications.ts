'use client'

import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { expiryWindowDays } from '@/lib/competency/expiry-window'
import { SUBMITTED_MESSAGE } from '@/lib/competency/my-credentials'
import { competencyDefinitionsService } from '@/services/competency/definitions'
import {
  myCertificationsService,
  type MyCertificationItem,
  type MyCertificationsSummary,
  type MyCredentialPayload,
} from '@/services/competency/my-certifications'

/**
 * THE EMPLOYEE'S OWN CERTIFICATIONS.
 *
 * Deliberately takes NO ARGUMENTS. `useCertifications(params)` takes a filter
 * object including `user_id_filter`, because the HR screen has to be able to
 * ask about a named person. This hook has no parameter to pass, so there is
 * nothing a caller could point at a colleague — the same structural guarantee
 * the endpoint behind it makes.
 *
 * PL4a (7 Dec 2026): the person may now submit a credential for HR to verify, change or
 * withdraw it while it waits, and attach a file. `submit`, `save`, `withdraw` and `attach`
 * are those writes; each answers { ok, message } (the server's own sentence on a refusal)
 * and reloads the list on success. HR remains the issuer of record: it alone verifies.
 */

/** What a write answers: the screen shows `message` either way. */
export interface MyCredentialResult {
  ok: boolean
  message: string
}

/** A file or a link to attach to a credential. */
export interface MyCredentialAttachment {
  title: string
  file?: File | null
  link?: string
}

interface UseMyCertificationsState {
  loading: boolean
  error: string | null
  items: MyCertificationItem[]
  summary: MyCertificationsSummary | null
  /** True when the server's 200-row backstop clipped the list. */
  truncated: boolean
  /** The server's "expiring soon" window (QF14), or the default for an older server. */
  windowDays: number
  reload: () => void
  /** True while a write is in flight. */
  saving: boolean
  /** Submit a new credential (and attach the file or link, if one was given). */
  submit: (payload: MyCredentialPayload, attachment?: MyCredentialAttachment | null) => Promise<MyCredentialResult>
  /** Change one of mine that still waits for HR (and attach, if one was given). */
  save: (id: number, payload: Partial<MyCredentialPayload>, attachment?: MyCredentialAttachment | null) => Promise<MyCredentialResult>
  /** Withdraw one of mine that still waits for HR. */
  withdraw: (id: number) => Promise<MyCredentialResult>
  /** Attach a file or a link to one of mine that still waits for HR. */
  attach: (id: number, attachment: MyCredentialAttachment) => Promise<MyCredentialResult>
}

/**
 * The competencies a credential can be said to support - the organisation's own picker list (archived ones are not offered). A failure leaves the list empty: the field is optional.
 * Loaded only when `enabled`, so the page does not fetch the library for a person who never opens the form.
 */
export function useCredentialCompetencies(enabled: boolean): { id: number; name: string; code: string | null }[] {
  const { user } = useAuth()
  const [list, setList] = useState<{ id: number; name: string; code: string | null }[]>([])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    competencyDefinitionsService
      .list(getLaravelContext(user))
      .then((response) => {
        if (!cancelled) setList((response.data ?? []).map((c) => ({ id: c.id, name: c.name, code: c.code ?? null })))
      })
      .catch(() => {
        if (!cancelled) setList([])
      })
    return () => {
      cancelled = true
    }
  }, [enabled, user])

  return list
}

function toMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** The Laravel context is rebuilt per call - it reads live storage, not React state. */
function useLaravelContext() {
  const { user } = useAuth()
  return useCallback(() => getLaravelContext(user), [user])
}

export function useMyCertifications(): UseMyCertificationsState {
  const resolveContext = useLaravelContext()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<MyCertificationItem[]>([])
  const [summary, setSummary] = useState<MyCertificationsSummary | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [windowDays, setWindowDays] = useState(expiryWindowDays(undefined))

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const response = await myCertificationsService.list(resolveContext())
      setItems(response.data ?? [])
      setSummary(response.summary ?? null)
      setTruncated(Boolean(response.meta?.truncated))
      setWindowDays(expiryWindowDays(response.meta?.window_days))
    } catch (loadError) {
      setError(toMessage(loadError, 'Could not load your certifications.'))
      setItems([])
      setSummary(null)
      setTruncated(false)
    } finally {
      setLoading(false)
    }
  }, [resolveContext])

  useEffect(() => {
    // Deferred out of the effect body: setLoading(true) runs synchronously
    // inside load(), and calling it directly here triggers a cascading render.
    // Same pattern as use-certifications.ts.
    queueMicrotask(() => {
      void load()
    })
  }, [load])

  const reload = useCallback(() => {
    void load()
  }, [load])

  const [saving, setSaving] = useState(false)

  /** Runs one write, reloads the list on success, and turns a refusal into the server's own sentence. */
  const write = useCallback(
    async (run: () => Promise<string | null>, fallback: string): Promise<MyCredentialResult> => {
      setSaving(true)
      try {
        const message = await run()
        await load()
        return { ok: true, message: message ?? '' }
      } catch (writeError) {
        return { ok: false, message: toMessage(writeError, fallback) }
      } finally {
        setSaving(false)
      }
    },
    [load],
  )

  /** Attaches after the credential itself was saved: a failure here must not read as "the credential was not saved". */
  const attachAfterSave = useCallback(
    async (id: number, attachment: MyCredentialAttachment | null | undefined): Promise<string | null> => {
      if (!attachment || (!attachment.file && !attachment.link)) return null
      try {
        await myCertificationsService.addDocument(resolveContext(), id, {
          title: attachment.title,
          file: attachment.file,
          link: attachment.link,
        })
        return null
      } catch (attachError) {
        return `The credential was saved, but the file could not be attached: ${toMessage(attachError, 'try again from the credential.')}`
      }
    },
    [resolveContext],
  )

  const submit = useCallback<UseMyCertificationsState['submit']>(
    (payload, attachment) =>
      write(async () => {
        const response = await myCertificationsService.create(resolveContext(), payload)
        const id = response.data?.id
        const attachProblem = id ? await attachAfterSave(id, attachment) : null
        return attachProblem ?? SUBMITTED_MESSAGE
      }, 'Could not submit the credential.'),
    [write, resolveContext, attachAfterSave],
  )

  const save = useCallback<UseMyCertificationsState['save']>(
    (id, payload, attachment) =>
      write(async () => {
        await myCertificationsService.update(resolveContext(), id, payload)
        return (await attachAfterSave(id, attachment)) ?? 'Credential updated.'
      }, 'Could not update the credential.'),
    [write, resolveContext, attachAfterSave],
  )

  const withdraw = useCallback<UseMyCertificationsState['withdraw']>(
    (id) =>
      write(async () => {
        await myCertificationsService.remove(resolveContext(), id)
        return 'Credential withdrawn.'
      }, 'Could not withdraw the credential.'),
    [write, resolveContext],
  )

  const attach = useCallback<UseMyCertificationsState['attach']>(
    (id, attachment) =>
      write(async () => {
        await myCertificationsService.addDocument(resolveContext(), id, {
          title: attachment.title,
          file: attachment.file,
          link: attachment.link,
        })
        return 'File attached.'
      }, 'Could not attach the file.'),
    [write, resolveContext],
  )

  return { loading, error, items, summary, truncated, windowDays, reload, saving, submit, save, withdraw, attach }
}
