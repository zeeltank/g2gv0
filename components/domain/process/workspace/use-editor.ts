'use client'

import { useCallback, useMemo, useState } from 'react'

import { useUnsavedGuard } from '@/hooks/use-unsaved-guard'
import { fetchProcess, saveGraph } from '@/lib/process/client'
import { isStale, messageOf, staleMessage } from '@/lib/process/errors'
import { fromDetail, rawModel, sameModel, toPayload, type GraphModel } from '@/lib/process/steps'
import type { Problem, ProcessDetail } from '@/lib/process/types'
import { mergeProblems, validateModel } from '@/lib/process/validate'

export interface Editor {
  model: GraphModel
  setModel: (next: GraphModel | ((previous: GraphModel) => GraphModel)) => void
  /** The copy on screen differs from what the server holds. */
  dirty: boolean
  etag: string
  setEtag: (etag: string) => void
  /** What stands in the way of publishing: this screen's own check while there are unsaved edits, joined with the server's once saved. */
  problems: Problem[]
  saving: boolean
  saveError: string | null
  /** Somebody saved first: the sentence, and nothing can be saved over it until the process is read again. */
  stale: string | null
  save: () => Promise<boolean>
  /** Records that somebody else saved first, when something other than the graph (the details) found out. */
  markStale: (message: string) => void
}

/**
 * The working copy of one process: what is on screen, what the server has, and the save between them.
 *
 * A save carries the `etag` the copy was opened with. If somebody saved in between, the server says so (409) and the screen keeps what the person typed and offers to read the
 * process again, rather than writing over their colleague. After a good save the screen's copy becomes the new baseline, and edits made while the save was running stay
 * unsaved (they are compared with what was sent, not with what is on screen now).
 */
export function useProcessEditor(detail: ProcessDetail): Editor {
  const initial = useMemo(() => fromDetail(detail), [detail])
  const [model, setModel] = useState<GraphModel>(initial)
  // The baseline is what the server holds, not what the editor made of it: a process that came without a Start or an End is unsaved until it has been saved with them.
  const [baseline, setBaseline] = useState<GraphModel>(() => rawModel(detail))
  const [etag, setEtag] = useState(detail.etag)
  const [serverProblems, setServerProblems] = useState<Problem[]>(detail.validation)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [stale, setStale] = useState<string | null>(null)

  const dirty = useMemo(() => !sameModel(model, baseline), [model, baseline])
  const own = useMemo(() => validateModel(model, detail.scope_type), [model, detail.scope_type])
  const problems = useMemo(() => mergeProblems(own, serverProblems, dirty), [own, serverProblems, dirty])

  const save = useCallback(async (): Promise<boolean> => {
    if (stale) return false
    const sent = model
    setSaving(true)
    setSaveError(null)

    try {
      const result = await saveGraph(detail.id, toPayload(sent), etag)
      let next = result.etag ?? result.detail?.etag ?? null
      let found = result.validation

      // An answer without the new etag leaves the next save with no way to prove it is not stale, so the process is read again for it.
      if (!next) {
        const fresh = await fetchProcess(detail.id)
        next = fresh.etag
        found = fresh.validation
      }

      setBaseline(sent)
      setEtag(next)
      setServerProblems(found)

      return true
    } catch (cause) {
      if (isStale(cause)) setStale(staleMessage(cause))
      else setSaveError(messageOf(cause, 'Your changes could not be saved.'))

      return false
    } finally {
      setSaving(false)
    }
  }, [stale, model, detail.id, etag])

  // Closing the tab, refreshing or going to another site with unsaved steps loses them; the browser is asked to say so first, by the product's own guard (`useUnsavedGuard`). It
  // cannot see a click on a link inside the app: the screen asks first on the exits it owns (the way back, Start a run, Make a copy, Delete).
  useUnsavedGuard(dirty)

  return { model, setModel, dirty, etag, setEtag, problems, saving, saveError, stale, save, markStale: setStale }
}
