'use client'

import { deleteImpactView, type DeleteImpact, type DeleteImpactState } from '@/lib/competency/library-delete-impact'

/**
 * The "what depends on it" part of the library delete dialog (QF27), as its own component so every state is tested.
 *
 * Words come from lib/competency/library-delete-impact.ts. A row a competency is built from is shown as blocked here (and the dialog switches Delete off); the server refuses
 * that delete too (409), so this is the same fact told before the click. The softer "N records depend on it" case is unchanged from the original dialog: those records keep
 * their own row and lose what they pointed at.
 */
export function LibraryDeleteNote({ state, impact }: { state: DeleteImpactState; impact: DeleteImpact | null }) {
  const view = deleteImpactView(state, impact)

  if (view.kind === 'loading') return <span className="block pt-2">Checking what depends on it…</span>

  if (view.kind === 'error') {
    return (
      <span className="block pt-2">
        What depends on it could not be checked. This is a connection problem, not a count of zero.
      </span>
    )
  }

  if (view.kind === 'blocked') {
    return (
      <span className="block pt-2" data-testid="delete-blocked">
        <span className="font-semibold text-destructive">{view.headline}.</span> {view.detail}
      </span>
    )
  }

  if (view.kind === 'free') {
    return (
      <span className="block pt-2">
        <span className="font-semibold text-foreground">Nothing depends on it.</span>
      </span>
    )
  }

  return (
    <span className="block pt-2" data-testid="delete-used">
      <span className="font-semibold text-foreground">{view.headline}</span> ({view.breakdown}). Those records keep their own row and lose what they pointed at.
      {/* Named basis, because the product still joins by name in twelve places and a bare number would hide which one this is. */}
      <span className="block pt-1 text-xs">Counted by key.</span>
      {impact?.divergence && (
        <span className="block text-xs">
          Counting by name gives {impact.divergence.by_text} — {impact.divergence.reason}
        </span>
      )}
    </span>
  )
}
