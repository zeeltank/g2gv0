'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { activateAutomation, createAutomation, getAutomationRegistry, type AutomationRegistry, type AutomationScopeType, type RegistryTemplate } from '@/lib/platform/automations'
import { todayIn } from '@/lib/automation/builder/labels'
import { errorInfo } from '@/lib/automation/errors'
import { readyMadeTemplates, switchOnRequest } from '@/lib/automation/ready-made'

export type ReadyMadeState =
  | { phase: 'loading' }
  | { phase: 'failed' }
  | { phase: 'ready'; registry: AutomationRegistry; templates: RegistryTemplate[] }

type Read = { phase: 'loading' } | { phase: 'failed' } | { phase: 'ready'; registry: AutomationRegistry }

/**
 * The ready-made workflows this person may switch on FROM THIS SCREEN (`host`: the module it is pinned to and the scopes it lets a person choose), read once when the empty
 * Workflows list is drawn. A failed read is not an error the person must deal with: the list is empty anyway, so the screen falls back to the plain invitation ("New workflow")
 * and the person loses nothing.
 */
export function useReadyMade(enabled: boolean, host: { module?: string | null; allowedScopes?: readonly AutomationScopeType[] } = {}): ReadyMadeState {
  const [read, setRead] = useState<Read>({ phase: 'loading' })
  const pinnedModule = host.module ?? null
  // An array written in the host's JSX is a new object every render; what it holds is what matters.
  const scopesKey = host.allowedScopes === undefined ? '*' : host.allowedScopes.join(',')

  useEffect(() => {
    if (!enabled) return
    let alive = true
    queueMicrotask(async () => {
      try {
        const registry = await getAutomationRegistry()
        if (alive) setRead({ phase: 'ready', registry })
      } catch {
        if (alive) setRead({ phase: 'failed' })
      }
    })

    return () => { alive = false }
  }, [enabled])

  return useMemo<ReadyMadeState>(() => {
    if (read.phase !== 'ready') return read
    const allowedScopes = scopesKey === '*' ? undefined : (scopesKey === '' ? [] : scopesKey.split(',') as AutomationScopeType[])

    return { phase: 'ready', registry: read.registry, templates: readyMadeTemplates(read.registry, { module: pinnedModule, allowedScopes }) }
  }, [read, pinnedModule, scopesKey])
}

export interface SwitchOnProblem {
  /** The template it is about. */
  key: string
  message: string
  /** The draft that was saved before the problem, so "Open it" can finish it. Null when nothing was saved or the outcome is not known. */
  draftId: number | null
  signedOut: boolean
  /** The server said this person may not do it: nothing to retry, so the sentence is a calm one and no card offers the button again. */
  forbidden: boolean
}

/**
 * "Switch on" for a ready-made workflow: one click makes it from the template and switches it on, the way the builder's "Save and switch on" does.
 *
 *  - ONE at a time, and a double click is one click: a guard that does not wait for React to redraw (`running`), because two quick clicks would otherwise make two workflows.
 *  - It is all or a draft, never a half: the workflow is made first; if the server says it is not complete, or switching on is refused, what was made STAYS as a draft and the
 *    sentence says so and offers to open it. Nothing is deleted behind the person's back.
 *  - When the server did not answer at all, nobody knows whether the workflow was made. `onUnknown` gets the sentence that says so and the screen shows it ABOVE the list it reads
 *    again, so it is still there when the cards have gone (a row appears), and the person can look before trying a second time.
 *  - Once a workflow IS switched on no other card can start (`locked`): the cards stay on the screen until the list has been read again, and a second press in that moment would
 *    make a second workflow. A refusal ("only an administrator may") locks every card as well: nothing here can work for this person.
 */
export function useSwitchOn({ onSwitchedOn, onUnknown }: {
  onSwitchedOn: (made: { id: number; template: RegistryTemplate }) => void
  onUnknown: (sentence: string) => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<SwitchOnProblem | null>(null)
  const [locked, setLocked] = useState(false)
  const running = useRef(false)
  const lockedRef = useRef(false)

  const lock = () => { lockedRef.current = true; setLocked(true) }

  const switchOn = useCallback(async (template: RegistryTemplate, registry: AutomationRegistry) => {
    if (running.current || lockedRef.current) return
    running.current = true
    setBusy(template.key)
    setProblem(null)
    let draftId: number | null = null
    try {
      const made = await createAutomation(switchOnRequest(template, { registry, today: todayIn(registry.timezone) }))
      draftId = made.id
      if (Object.keys(made.problems).length > 0) {
        setProblem({ key: template.key, message: 'It was saved as a draft, but it needs one more detail before it can be switched on. Open it to finish.', draftId, signedOut: false, forbidden: false })

        return
      }
      await activateAutomation(made.id)
      lock()
      onSwitchedOn({ id: made.id, template })
    } catch (cause) {
      const info = errorInfo(cause, 'It could not be switched on. Check your connection and try again.')
      if (info.noAnswer) {
        // Nobody knows whether it was made. The screen says so (above the list, which it reads again) and the card says nothing of its own.
        onUnknown('We could not tell whether it was switched on. The list was read again: look in it before you try again.')
      } else {
        // A refusal for lack of a right is not something to try again.
        if (info.forbidden && draftId === null) lock()
        setProblem({
          key: template.key,
          message: draftId !== null ? `It was saved as a draft, but it could not be switched on. ${info.message}` : info.message,
          draftId,
          signedOut: info.signedOut,
          forbidden: info.forbidden,
        })
      }
    } finally {
      running.current = false
      setBusy(null)
    }
  }, [onSwitchedOn, onUnknown])

  const dismiss = useCallback(() => setProblem(null), [])

  return { busy, problem, locked, switchOn, dismiss }
}
