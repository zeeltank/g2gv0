'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  describeOfferTemplateFailure,
  offerTemplatesService,
  type OfferPlaceholder,
  type OfferTemplate,
  type OfferTemplateFailure,
  type OfferTemplateRow,
} from '@/services/talent/offer-templates'

/**
 * The data behind Talent > Administration > Templates.
 *
 * Same conventions as hooks/use-my-talent.ts: load on mount, `retry` for the error state, the first request started from a microtask so it never runs inside render,
 * and a failed RELOAD keeps what was already on screen (saving a template and then failing to refresh the list must not blank the list).
 * The three loaders send nothing about who is asking (see services/talent/offer-templates.ts), so they never change and cannot make the effect loop.
 */

export interface OfferTemplateResource<T> {
  /** `undefined` until the first answer arrives. */
  data: T | undefined
  /** There is nothing to show yet: the first request is on its way. */
  loading: boolean
  /** A later request is on its way while the earlier answer stays on screen. */
  refreshing: boolean
  failure: OfferTemplateFailure | null
  /** Asks again, from the error state or to pick up a change. */
  retry: () => void
}

function useResource<T>(load: () => Promise<T>, fallback: string, enabled = true): OfferTemplateResource<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [failure, setFailure] = useState<OfferTemplateFailure | null>(null)
  const [busy, setBusy] = useState(false)
  // Only the newest request may write: an older answer arriving late must not overwrite a newer one.
  const sequence = useRef(0)

  const fetchNow = useCallback(async () => {
    const mine = ++sequence.current
    setBusy(true)
    setFailure(null)
    try {
      const next = await load()
      if (mine !== sequence.current) return
      setData(next)
    } catch (error) {
      if (mine !== sequence.current) return
      setFailure(describeOfferTemplateFailure(error, fallback))
    } finally {
      if (mine === sequence.current) setBusy(false)
    }
  }, [load, fallback])

  useEffect(() => {
    if (!enabled) return
    queueMicrotask(() => {
      void fetchNow()
    })
  }, [enabled, fetchNow])

  return {
    data,
    loading: enabled && data === undefined && failure === null,
    refreshing: busy && data !== undefined,
    failure,
    retry: fetchNow,
  }
}

const loadList = () => offerTemplatesService.list()
const loadPlaceholders = () => offerTemplatesService.placeholders()

/** GET /talent/admin/offer-templates */
export function useOfferTemplates() {
  return useResource<OfferTemplateRow[]>(loadList, 'The letter templates could not be loaded.')
}

/** GET /talent/admin/offer-templates/placeholders - asked once per editor, not per keystroke. */
export function useOfferPlaceholders() {
  return useResource<OfferPlaceholder[]>(loadPlaceholders, 'The list of details could not be loaded.')
}

/** GET /talent/admin/offer-templates/{id}; nothing is asked while `id` is null (a new template). */
export function useOfferTemplate(id: number | null) {
  const load = useCallback(() => offerTemplatesService.get(id as number), [id])
  return useResource<OfferTemplate>(load, 'That template could not be loaded.', id !== null)
}
