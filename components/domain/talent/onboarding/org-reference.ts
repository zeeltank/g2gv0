'use client'

/**
 * The organisation's own masters, for the Talent lifecycle forms.
 *
 * Departments, work centres, job roles and reporting managers already exist
 * once, in the Employee Directory's reference-data call. The lifecycle screens
 * (onboarding, offboarding, mobility) used to ask people to TYPE a location, a
 * job title or a department name; two spellings of the same place then split a
 * report. They read the same lists the Add Employee form reads, and fall back to
 * a typed value only where the tenant has configured none.
 *
 * Nothing here is a hard-coded organisation master.
 */

import * as React from 'react'

import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import { EMPTY_ORG_REFERENCE, mapReferenceData, type OrgReference } from './org-reference-data'

export { EMPTY_ORG_REFERENCE, labelFor, mapReferenceData } from './org-reference-data'
export type { OrgOption, OrgReference } from './org-reference-data'

export interface OrgReferenceState extends OrgReference {
  loaded: boolean
  loading: boolean
  error: string | null
}

/**
 * Loads the lists once `enabled` is true (a form opening), never before: a
 * profile that cannot use the screen would only collect another refusal.
 * A failed load leaves the lists empty, which the forms treat as "none
 * configured" and offer a typed value, so it never blocks saving.
 */
export function useOrgReference(enabled: boolean): OrgReferenceState {
  const { user } = useAuth()
  const [state, setState] = React.useState<OrgReferenceState>({
    ...EMPTY_ORG_REFERENCE,
    loaded: false,
    loading: false,
    error: null,
  })
  const requested = React.useRef(false)
  const mounted = React.useRef(true)

  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  React.useEffect(() => {
    if (!enabled || requested.current) return
    const context = getLaravelContext(user)
    if (!isLaravelContextReady(context)) {
      // Nothing to ask with: report "loaded, empty" so a form never waits on it.
      queueMicrotask(() => {
        if (mounted.current) setState((current) => ({ ...current, loaded: true, error: 'You are not signed in.' }))
      })
      return
    }

    requested.current = true
    queueMicrotask(() => {
      if (mounted.current) setState((current) => ({ ...current, loading: true, error: null }))
    })

    employeeDirectoryService
      .referenceData(context)
      .then((response) => {
        if (!mounted.current) return
        setState({ ...mapReferenceData(response?.data), loaded: true, loading: false, error: null })
      })
      .catch((cause) => {
        if (!mounted.current) return
        requested.current = false
        setState({
          ...EMPTY_ORG_REFERENCE,
          loaded: true,
          loading: false,
          error: cause instanceof Error ? cause.message : 'Could not load the organisation lists.',
        })
      })
  }, [enabled, user])

  return state
}
