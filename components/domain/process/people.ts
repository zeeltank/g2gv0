'use client'

import { useEffect, useState } from 'react'

import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { messageOf } from '@/lib/process/errors'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import { organizationService } from '@/services/organization'

/**
 * The two lists a step is given its people and its documents from, which the Process builder API does not own: the organisation's active employees, and a department's
 * SOPs, policies and rules. Each is a small source object a screen can be handed, so a test or an embed supplies its own and the screens never reach for the session.
 * The defaults read the same services the rest of the product reads them from.
 */

export interface PersonOption {
  id: number
  name: string
  hint: string | null
}

export interface PeopleSource {
  list: () => Promise<PersonOption[]>
}

export interface DocumentOption {
  id: number
  title: string
}

export interface DocumentLists {
  sops: DocumentOption[]
  policies: DocumentOption[]
  rules: DocumentOption[]
}

export interface DocumentsSource {
  list: (departmentId: number) => Promise<DocumentLists>
}

export const defaultPeopleSource: PeopleSource = {
  async list() {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return []
    const result = await employeeDirectoryService.list(context, { status: '1' })
    const rows = (result?.data ?? []) as unknown as Array<Record<string, unknown>>

    return rows
      .map((row) => ({
        id: Number(row.id),
        name: String(row.full_name ?? row.first_name ?? `Person ${String(row.id)}`).trim(),
        hint: typeof row.jobrole === 'string' && row.jobrole ? row.jobrole : typeof row.department_name === 'string' && row.department_name ? row.department_name : null,
      }))
      .filter((person) => Number.isFinite(person.id) && person.id > 0)
  },
}

export const defaultDocumentsSource: DocumentsSource = {
  async list(departmentId) {
    const context = getLaravelContext()
    if (!isLaravelContextReady(context)) return { sops: [], policies: [], rules: [] }
    const id = String(departmentId)
    const pick = (answer: { data?: unknown } | undefined): DocumentOption[] =>
      ((answer?.data ?? []) as Array<{ id: number | string; title?: string | null }>).map((row) => ({ id: Number(row.id), title: String(row.title ?? `Document ${row.id}`) }))
    const [sops, policies, rules] = await Promise.all([
      organizationService.getDepartmentSops(context, id),
      organizationService.getDepartmentPolicies(context, id),
      organizationService.getDepartmentRules(context, id),
    ])

    return { sops: pick(sops), policies: pick(policies), rules: pick(rules) }
  },
}

export interface Loaded<T> {
  value: T
  loading: boolean
  error: string | null
}

/** A list read once when `enabled` turns true (a drawer opens), and kept. A failure leaves the list empty and says why, so the picker can say it instead of looking empty. */
export function useSource<T>(read: (() => Promise<T>) | null, empty: T, failure: string, key = ''): Loaded<T> {
  const [state, setState] = useState<{ ticket: string; value: T; error: string | null }>({ ticket: '', value: empty, error: null })
  const ticket = read ? key || 'on' : ''

  useEffect(() => {
    if (!read) return
    let cancelled = false

    read()
      .then((value) => {
        if (!cancelled) setState({ ticket, value, error: null })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ ticket, value: empty, error: messageOf(cause, failure) })
      })

    return () => {
      cancelled = true
    }
    // `read` and `empty` are rebuilt every render by their callers; what decides a new read is `ticket`, which names what is being read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticket, failure])

  return { value: state.value, loading: ticket !== '' && state.ticket !== ticket, error: state.error }
}
