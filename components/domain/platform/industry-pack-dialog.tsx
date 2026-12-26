'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import type { LaravelContext } from '@/lib/laravel-context'
import {
  defaultTicks,
  failureMessage,
  heldComponents,
  isTickable,
  matchIndustry,
  packIndustryOptions,
  previewComponents,
  previewText,
  requestList,
} from '@/lib/platform/industry-pack'
import {
  platformOrganizationsService,
  type IndustryPackSummary,
  type PackApplyResult,
  type PackComponentKey,
  type PlatformOrganization,
} from '@/services/platform/organizations'
import { IndustryPackChecklist, IndustryPackProgress, PackCollisionNote, useIndustryPackRun } from './industry-pack-progress'

/**
 * THE ROSTER'S "INDUSTRY PACK" DIALOG: add (or finish adding) an industry's starter content to an organisation that already exists (26 Dec 2026).
 *
 * It is how a closed tab, a failed component or an organisation made before packs existed gets its content. Choosing an industry runs a dry run for every
 * component the pack offers, so the person sees what would be added before anything is written; the ticked components are then applied one request at a
 * time with the same progress list the Done screen of the create form uses. A component that would add nothing (it is already there) is shown as such and
 * cannot be ticked. Names the organisation already holds are never overwritten; the server reports them and the list says how many.
 */

export function IndustryPackDialog({
  organization,
  context,
  onClose,
  onChanged,
  onCloseAutoFocus,
}: {
  organization: PlatformOrganization
  context: LaravelContext
  onClose: () => void
  /** Called as the dialog closes when something was added, so the roster can refresh its status chip. */
  onChanged: () => void
  onCloseAutoFocus?: (event: Event) => void
}) {
  const run = useIndustryPackRun()

  const [packs, setPacks] = useState<IndustryPackSummary[] | null>(null)
  const [packsError, setPacksError] = useState('')
  const [industry, setIndustry] = useState('')
  const [preview, setPreview] = useState<PackApplyResult[] | null>(null)
  const [previewState, setPreviewState] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle')
  const [previewError, setPreviewError] = useState('')
  const [ticked, setTicked] = useState<PackComponentKey[]>([])

  const alive = useRef(true)
  // An answer for an industry the person has since left is ignored.
  const previewSeq = useRef(0)

  const loadPreview = useCallback(
    async (name: string) => {
      previewSeq.current += 1
      const mine = previewSeq.current

      setPreview(null)
      setTicked([])
      setPreviewError('')

      if (!name) {
        setPreviewState('idle')
        return
      }

      setPreviewState('loading')

      try {
        const response = await platformOrganizationsService.applyIndustryPack(context, organization.id, {
          components: 'all',
          dry_run: true,
          industry: name,
        })
        if (!alive.current || mine !== previewSeq.current) return

        const results = response.data?.results ?? []
        setPreview(results)
        setTicked(defaultTicks(results))
        setPreviewState('ready')
      } catch (reason) {
        if (!alive.current || mine !== previewSeq.current) return
        setPreviewError(failureMessage(reason))
        setPreviewState('failed')
      }
    },
    [context, organization.id],
  )

  // The list of industries is read when the dialog opens; the organisation's own industry is preselected when it is one of them.
  useEffect(() => {
    alive.current = true

    queueMicrotask(async () => {
      try {
        const response = await platformOrganizationsService.listIndustryPacks(context)
        if (!alive.current) return

        const list = response.data?.industries ?? []
        setPacks(list)

        const match = matchIndustry(organization.industry, packIndustryOptions(list).map((option) => option.value))
        if (match) {
          setIndustry(match)
          void loadPreview(match)
        }
      } catch (reason) {
        if (alive.current) setPacksError(failureMessage(reason))
      }
    })

    return () => {
      alive.current = false
    }
  }, [context, organization.industry, loadPreview])

  const chooseIndustry = (value: string) => {
    setIndustry(value)
    void loadPreview(value)
  }

  const results = preview ?? []
  const offered = previewComponents(results)
  const held = heldComponents(results)
  const chosen = requestList(ticked, offered, held)
  const started = run.steps.length > 0

  const close = () => {
    if (run.running) return
    if (run.steps.some((step) => step.status === 'done')) onChanged()
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-xl"
        onCloseAutoFocus={onCloseAutoFocus}
        // The product Select is not a Radix layer: Escape on its open list would close this whole dialog, so the dialog stands aside while a list is open.
        onEscapeKeyDown={(event) => {
          if (run.running || document.querySelector('[role="combobox"][aria-expanded="true"]')) event.preventDefault()
        }}
        onInteractOutside={(event) => {
          if (run.running) event.preventDefault()
        }}
      >
        <DialogHeader className="mb-0">
          <DialogTitle>Industry pack for {organization.name}</DialogTitle>
          <DialogDescription>
            Ready-made content for an industry. {organization.name} gets its own copy to edit freely, and anything it already has is left as it is.
          </DialogDescription>
        </DialogHeader>

        {packsError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertDescription>The industries could not be loaded: {packsError}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">Industry</span>
          <Select
            aria-label="Industry"
            value={industry}
            onChange={chooseIndustry}
            options={packs ? packIndustryOptions(packs) : []}
            placeholder={packs || packsError ? 'Choose an industry' : 'Loading industries…'}
            disabled={started || !packs}
          />
        </div>

        {!started && previewState === 'loading' && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Checking what would be added…
          </p>
        )}

        {!started && previewState === 'failed' && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertDescription>
              <p>The preview could not be made: {previewError}</p>
              <Button type="button" size="xs" variant="outline" className="mt-2" onClick={() => void loadPreview(industry)}>
                Try again
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {!started && previewState === 'ready' && offered.length > 0 && (
          <div className="flex flex-col gap-2">
            <IndustryPackChecklist
              label="Starter content to add"
              rows={offered.map((key) => {
                const result = results.find((candidate) => candidate.component === key) as PackApplyResult
                const notes = Array.isArray(result.notes) ? result.notes : []
                return {
                  key,
                  detail: previewText(result),
                  fixed: !isTickable(result),
                  extra: (
                    <div className="pl-7">
                      {result.status === 'failed' && result.error && <p className="mt-1 text-xs text-destructive">{result.error}</p>}
                      {notes.map((note, index) => (
                        <p key={index} className="mt-1 text-xs text-muted-foreground">
                          {note}
                        </p>
                      ))}
                      <PackCollisionNote total={result.collisions_total ?? 0} collisions={result.collisions ?? []} />
                    </div>
                  ),
                }
              })}
              ticked={chosen}
              held={held}
              onChange={setTicked}
            />
            <p className="text-xs text-muted-foreground">Ticked parts are added one at a time, so a part that fails can be tried again on its own.</p>
          </div>
        )}

        {started && <IndustryPackProgress steps={run.steps} running={run.running} onRetry={run.retry} />}

        <DialogFooter className="mt-0">
          {started ? (
            <Button type="button" onClick={close} disabled={run.running}>
              Close
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={previewState !== 'ready' || chosen.length === 0}
                onClick={() => run.start({ context, tenantId: organization.id, industry, components: chosen })}
              >
                Add starter content
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
