'use client'

import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { AutomationScopeType, RegistryTemplate } from '@/lib/platform/automations'
import { reachSentence } from '@/lib/automation/ready-made'
import { BUTTON_TOUCH } from './look'
import { Notice, SignInAgain } from './Notice'
import { useReadyMade, useSwitchOn } from './use-ready-made'

/**
 * "Start from a ready-made workflow": what an empty Workflows list shows instead of a blank invitation. An administrator reads, on each card, what it does and who it reaches
 * (the sentence is read from the workflow's own steps, never written beside it), and switches it on for the whole organisation with ONE button. "Change it first" opens the
 * builder with the same workflow filled in, for the person who wants to adjust it before it starts.
 *
 * It draws nothing of its own when there is nothing to offer: while the choices are being read it is a quiet block, and when they could not be read, or this person may not make
 * company-wide workflows, the `fallback` (the plain invitation) is drawn, so the screen is never blank and never says something it cannot do.
 *
 * What a click did is said on the card it was about, on the page, until the person does something else: "Switched on" is said by the screen that owns the list (the workflow is
 * a row there now); a problem is said here, with a way to open the draft that was saved.
 */
export function ReadyMadePanel({ module, allowedScopes, onSwitchedOn, onUnknown, onCustomise, onOpenDraft, fallback }: {
  /** The module the screen is pinned to, and the scopes it lets a person choose: only the ready-made workflows that fit THIS screen are offered (see readyMadeTemplates). */
  module?: string | null
  allowedScopes?: readonly AutomationScopeType[]
  onSwitchedOn: (made: { id: number; template: RegistryTemplate }) => void
  /** The server did not answer: the screen shows this sentence above the list and reads the list again, so the person can look before trying twice. */
  onUnknown: (sentence: string) => void
  /** "Change it first": open the builder with this template filled in. */
  onCustomise: (template: RegistryTemplate) => void
  /** "Open it": a draft that was saved but could not be switched on. */
  onOpenDraft: (id: number) => void
  fallback: ReactNode
}) {
  const ready = useReadyMade(true, { module, allowedScopes })
  const { busy, problem, locked, switchOn } = useSwitchOn({ onSwitchedOn, onUnknown })

  if (ready.phase === 'loading') {
    return <div role="status" aria-label="Loading ready-made workflows" className="space-y-3"><Skeleton className="h-40 rounded-xl motion-reduce:animate-none" /></div>
  }
  if (ready.phase === 'failed' || ready.templates.length === 0) return <>{fallback}</>

  return (
    <section aria-labelledby="ready-made-heading" className="rounded-xl border border-border bg-card p-4 sm:p-6">
      <h2 id="ready-made-heading" className="text-base font-medium text-foreground">Start from a ready-made workflow</h2>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">Each one switches on for your whole organisation, and you can pause it at any time.</p>

      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {ready.templates.map((template) => {
          const reach = reachSentence(template)
          const mine = problem !== null && problem.key === template.key ? problem : null
          const pressed = busy === template.key
          // A draft that was made but could not be switched on is finished with "Open it": pressing Switch on again would only make a second draft.
          const keptDraft = mine !== null && mine.draftId !== null

          return (
            <li key={template.key} data-template={template.key} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-background p-4">
              <h3 className="break-words text-sm font-medium text-foreground">{template.title}</h3>
              <p className="break-words text-sm text-muted-foreground">{template.about}</p>
              {reach !== '' && <p className="break-words text-sm text-foreground">{reach}</p>}
              <p className="break-words text-xs text-muted-foreground">For {template.for}</p>

              {mine && (
                <Notice tone={mine.forbidden ? 'caution' : 'error'}>
                  <span className="min-w-0 break-words">{mine.message}</span>
                  {mine.signedOut && <SignInAgain />}
                  {mine.draftId !== null && (
                    <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} onClick={() => onOpenDraft(mine.draftId as number)}>Open it</Button>
                  )}
                </Notice>
              )}

              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  className={BUTTON_TOUCH}
                  // The button that was pressed stays focusable while it works (a button that is disabled at that moment drops the keyboard focus; the hook ignores a second press).
                  // The others wait, and every card waits for good once a workflow is switched on or the server refused.
                  disabled={(busy !== null && !pressed) || locked || keptDraft}
                  aria-disabled={pressed || undefined}
                  aria-busy={pressed || undefined}
                  // The name starts with the words the button shows and says which workflow, so a person using voice control and a screen reader both hit the right one.
                  aria-label={`${pressed ? 'Switching on…' : 'Switch on'}: ${template.title}`}
                  onClick={() => void switchOn(template, ready.registry)}
                >
                  {pressed ? 'Switching on…' : 'Switch on'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={BUTTON_TOUCH}
                  disabled={busy !== null || locked}
                  aria-label={`Change it first: ${template.title}`}
                  onClick={() => onCustomise(template)}
                >
                  Change it first
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
