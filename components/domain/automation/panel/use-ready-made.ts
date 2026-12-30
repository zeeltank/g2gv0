'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { activateAutomation, createAutomation, getAutomationRegistry, type AutomationRegistry, type RegistryTemplate } from '@/lib/platform/automations'
import { todayIn } from '@/lib/automation/builder/labels'
import { errorInfo } from '@/lib/automation/errors'
import { readyMadeTemplates, switchOnRequest } from '@/lib/automation/ready-made'

export type ReadyMadeState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | { phase: 'ready'; registry: AutomationRegistry; templates: RegistryTemplate[] }

/**
 * The ready-made workflows this person may switch on, read once when the empty Workflows list is drawn. A failed read is not an error the person must deal with: the list is empty
 * anyway, so the screen falls back to the plain invitation ("New workflow") and the person loses nothing.
 */
export function useReadyMade(enabled: boolean): ReadyMadeState {
  const [state, setState] = useState<ReadyMadeState>({ phase: 'loading' })

  useEffect(() => {
    if (!enabled) return
    let alive = true
    queueMicrotask(async () => {
      try {
        const registry = await getAutomationRegistry()
        if (alive) setState({ phase: 'ready', registry, templates: readyMadeTemplates(registry) })
      } catch {
        if (alive) setState({ phase: 'failed' })
      }
    })

    return () => { alive = false }
  }, [enabled])

  return state
}

export interface SwitchOnProblem {
  /** The template it is about. */
  key: string
  message: string
  /** The draft that was saved before the problem, so "Open it" can finish it. Null when nothing was saved or the outcome is not known. */
  draftId: number | null
  signedOut: boolean
}

/**
 * "Switch on" for a ready-made workflow: one click makes it from the template and switches it on, the way the builder's "Save and switch on" does.
 *
 *  - ONE at a time, and a double click is one click: a guard that does not wait for React to redraw (`running`), because two quick clicks would otherwise make two workflows.
 *  - It is all or a draft, never a half: the workflow is made first; if the server says it is not complete, or switching on is refused, what was made STAYS as a draft and the
 *    sentence says so and offers to open it. Nothing is deleted behind the person's back.
 *  - When the server did not answer at all, nobody knows whether the workflow was made. The sentence says that, and `onUnknown` lets the screen read the list again, so the person
 *    can look before trying a second time.
 */
export function useSwitchOn({ onSwitchedOn, onUnknown }: {
  onSwitchedOn: (made: { id: number; template: RegistryTemplate }) => void
  onUnknown: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<SwitchOnProblem | null>(null)
  const running = useRef(false)

  const switchOn = useCallback(async (template: RegistryTemplate, registry: AutomationRegistry) => {
    if (running.current) return
    running.current = true
    setBusy(template.key)
    setProblem(null)
    let draftId: number | null = null
    try {
      const made = await createAutomation(switchOnRequest(template, { registry, today: todayIn(registry.timezone) }))
      draftId = made.id
      if (Object.keys(made.problems).length > 0) {
        setProblem({ key: template.key, message: 'It was saved as a draft, but it needs one more detail before it can be switched on. Open it to finish.', draftId, signedOut: false })

        return
      }
      await activateAutomation(made.id)
      onSwitchedOn({ id: made.id, template })
    } catch (cause) {
      const info = errorInfo(cause, 'It could not be switched on. Check your connection and try again.')
      if (info.noAnswer) {
        setProblem({ key: template.key, message: 'We could not tell whether it was switched on. Look in the list before you try again.', draftId: null, signedOut: false })
        onUnknown()
      } else {
        setProblem({
          key: template.key,
          message: draftId !== null ? `It was saved as a draft, but it could not be switched on. ${info.message}` : info.message,
          draftId,
          signedOut: info.signedOut,
        })
      }
    } finally {
      running.current = false
      setBusy(null)
    }
  }, [onSwitchedOn, onUnknown])

  const dismiss = useCallback(() => setProblem(null), [])

  return { busy, problem, switchOn, dismiss }
}
