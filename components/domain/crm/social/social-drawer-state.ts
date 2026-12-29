'use client'

/**
 * The post that is open in the drawer, and the one way every action on it runs.
 *
 * The post is read FRESH when the drawer opens (the list and the calendar carry no content hash and no history), and again after anything that went wrong: somebody else may have
 * acted, or a request may have timed out while the server carried on, so what the screen shows afterwards is always what the server holds, never what it hoped. While a post is being
 * published the drawer asks again every few seconds so the delivery tracks move by themselves.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { LaravelContext } from '@/lib/laravel-context'
import { postSignature, shouldWatch } from '@/lib/social/workspace-actions'
import { errorSentence, isAccessDenied } from '@/lib/social/workspace-errors'
import { ApiError } from '@/services/core'
import { socialService, type SocialPost } from '@/services/social'

const WHILE_PUBLISHING_MS = 4000

export type DrawerWork = () => Promise<{ data: SocialPost } | { status: number }>

export interface DrawerState {
  /** The post as the server last said it, or null before the first answer. */
  post: SocialPost | null
  loading: boolean
  /** The post could not be read at all. */
  loadError: string
  /** The last action was refused or failed. */
  actionError: string
  busy: boolean
  clearActionError: () => void
  /** Run a change. Resolves to whether it worked; the server's own sentence is in `actionError` when it did not. `null` data means the post was deleted. */
  run: (work: DrawerWork, success: string | ((post: SocialPost) => string) | null, fallback: string) => Promise<boolean>
  reload: () => Promise<void>
}

export function useDrawerPost(context: LaravelContext, postId: number | null, handlers: { onChanged: (post: SocialPost | null) => void; onNotify: (message: string) => void; onGone: () => void }): DrawerState {
  // The handlers are the workspace's inline functions: a new one on every render. Nothing here may depend on their identity, or the open post would be reset and read again each
  // time the workspace redraws (a refresh, a toast). They are read through a ref instead, which is only written after a render has been committed.
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })
  const [post, setPost] = useState<SocialPost | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [busy, setBusy] = useState(false)
  const sequence = useRef(0)
  const idRef = useRef(postId)
  useEffect(() => {
    idRef.current = postId
  })

  const read = useCallback(async (id: number, quiet: boolean): Promise<SocialPost | null> => {
    const mine = ++sequence.current
    if (!quiet) { setLoading(true); setLoadError('') }
    try {
      const fresh = (await socialService.post(context, id)).data
      if (mine !== sequence.current) return null
      setPost(fresh)
      return fresh
    } catch (reason) {
      if (mine !== sequence.current) return null
      if (reason instanceof ApiError && reason.status === 404) { handlersRef.current.onGone(); return null }
      if (!quiet) setLoadError(isAccessDenied(reason) ? 'Your role does not have access to this post.' : errorSentence(reason, 'The post could not be opened.'))
      return null
    } finally {
      if (mine === sequence.current && !quiet) setLoading(false)
    }
  }, [context])

  // Opening a different post starts clean.
  useEffect(() => {
    if (postId === null) return
    queueMicrotask(() => {
      setPost(null)
      setActionError('')
      void read(postId, false)
    })
  }, [postId, read])

  // While it is being sent, or is due about now (the server's clock sends it within a minute), watch it, and tell the lists when what it shows has changed.
  const postRef = useRef<SocialPost | null>(null)
  useEffect(() => {
    postRef.current = post
  })
  const status = post?.status
  useEffect(() => {
    if (postId === null || (status !== 'publishing' && status !== 'scheduled')) return
    const timer = window.setInterval(() => {
      const current = postRef.current
      if (!current || !shouldWatch(current, new Date())) return
      void read(postId, true).then((fresh) => {
        if (fresh && postSignature(fresh) !== postSignature(current)) handlersRef.current.onChanged(fresh)
      })
    }, WHILE_PUBLISHING_MS)
    return () => window.clearInterval(timer)
  }, [status, postId, read])

  const reload = useCallback(async () => {
    const id = idRef.current
    if (id === null) return
    const fresh = await read(id, true)
    if (fresh) handlersRef.current.onChanged(fresh)
  }, [read])

  const run = useCallback<DrawerState['run']>(async (work, success, fallback) => {
    setBusy(true)
    setActionError('')
    try {
      const response = await work()
      sequence.current += 1 // an older read that is still on its way must not overwrite this answer
      if ('data' in response) {
        setPost(response.data)
        handlersRef.current.onChanged(response.data)
      } else {
        handlersRef.current.onChanged(null)
      }
      if (success) handlersRef.current.onNotify(typeof success === 'function' ? ('data' in response ? success(response.data) : '') : success)
      return true
    } catch (reason) {
      setActionError(errorSentence(reason, fallback))
      await reload()
      return false
    } finally {
      setBusy(false)
    }
  }, [reload])

  const clearActionError = useCallback(() => setActionError(''), [])
  return { post, loading, loadError, actionError, busy, clearActionError, run, reload }
}
