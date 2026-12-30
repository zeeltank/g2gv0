'use client'

import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import type { AutomationRow, AutomationScopeType, RegistryTemplate } from '@/lib/platform/automations'
import { AutomationBuilder } from '@/components/domain/automation/builder/AutomationBuilder'
import { isFilteredView, type WorkflowFilters } from '@/lib/automation/filters'
import { workflowTiles } from '@/lib/automation/tiles'
import { countOf } from '@/lib/automation/words'
import type { RowActionId } from '@/lib/automation/rows'
import type { HistoryLink } from './HistoryAnchor'
import { BUTTON_TOUCH } from './look'
import { NoAccess } from './NoAccess'
import { Notice, SignInAgain } from './Notice'
import { ReadyMadePanel } from './ReadyMadePanel'
import { SummaryTiles } from './SummaryTiles'
import { useReturnFocus } from './use-return-focus'
import type { FilterControl } from './use-filters'
import { strayText, useWorkflowActions } from './use-workflow-actions'
import { useWorkflowCounts } from './use-workflow-counts'
import { useWorkflowList } from './use-workflow-list'
import { WorkflowDrawer } from './WorkflowDrawer'
import { WorkflowRow } from './WorkflowRow'
import { WorkflowsToolbar } from './WorkflowsToolbar'

/** From this many rows on, the browser may skip drawing the rows that are off screen. */
const LONG_LIST = 50

/**
 * The Workflows list: filters, the list itself with a row for each workflow, a drawer for one workflow, and the builder.
 *
 * It is the same list wherever it is drawn. The Workflows page gives it filters kept in the address and a link to the History tab; an embedded panel gives it filters kept in
 * the component and a button that switches to its own History view. Nothing here knows which, and nothing here draws page chrome (no title bar, no shell).
 *
 * States, each one written: a skeleton while the first read is out, a sentence and "Try again" (or "Sign in again") when it fails, an invitation to start when there are
 * no workflows at all, "nothing matches" with a way back when filters hide everything, and a note above the rows when a later read failed and the rows are not up to date.
 *
 * ── WHAT AN ACTION LEAVES ALONE ─────────────────────────────────────────────
 *
 * An action reads the list again with the pages the person had loaded (use-workflow-list.ts), and what the person was looking at stays:
 *  - the open drawer keeps its workflow even when the list no longer holds it (a filter such as "On" no longer matches a workflow that was just paused). The drawer says so, in
 *    a sentence, and shows the workflow as the server now has it; it closes only when the person closes it, or when the workflow was archived;
 *  - the sentence said about an action stays: on the row while the row is there, in the drawer while that is open, and otherwise above the list with the workflow's name.
 */
export function WorkflowsView({ module, control, allowedScopes, history, onRefused }: {
  /** The module this screen is for, or null for the central view. A module's screen never shows another module's workflows and cannot be told to. */
  module: string | null
  control: FilterControl<WorkflowFilters>
  allowedScopes?: AutomationScopeType[]
  history: HistoryLink
  /** Called when the server refuses the list (403): the person may not see workflows here. A host that draws this view inside another screen uses it to draw nothing. */
  onRefused?: () => void
}) {
  const { filters, clear } = control
  const list = useWorkflowList(module, filters)
  const refused = list.phase === 'error' && list.error?.forbidden === true
  // A 403 that came from a proxy's error page (the server's own code never answered) is a failure to read, not a refusal: it is retried, and it does not say "ask an administrator".
  const refusedForReal = refused && list.error?.noAnswer !== true
  useEffect(() => {
    if (refused) onRefused?.()
  }, [refused, onRefused])
  const { confirm, confirmDialog } = useConfirm()
  const actions = useWorkflowActions({ confirm, reload: list.reload })
  /** The workflow in the drawer, as the list last held it. It is kept when the list stops holding it, so the drawer does not close under the person. */
  const [drawer, setDrawer] = useState<AutomationRow | null>(null)
  const [builder, setBuilder] = useState<{ id: number | null; key: number; template: RegistryTemplate | null } | null>(null)
  /** What the person did last that ended in a sentence. `focus`: the sentence stands where a button was (the ready-made card that was pressed), so it takes the focus. */
  const [saved, setSaved] = useState<{ text: string; focus: boolean; tone?: 'success' | 'caution' } | null>(null)
  const returnFocus = useReturnFocus()
  // The summary row: what is on, paused and a draft, read again whenever the list is. Shown once there is a workflow to count, so an empty list is not four zeros.
  const counts = useWorkflowCounts(module, list.phase === 'ready' ? list.reloads + 1 : 0)
  const countsAreZero = counts.counts.on === 0 && counts.counts.paused === 0 && counts.counts.draft === 0
  // A list that holds a workflow cannot have three zeros behind it: that is the figures from before the workflow existed, still being read again (the first one was just switched
  // on, say). The room for the row is kept, and the figures are drawn when they have caught up, so the page does not jump.
  const figuresAreReady = counts.ready && !(countsAreZero && list.rows.length > 0)

  const filtered = isFilteredView(filters, { moduleFixed: module !== null })
  /** No workflow at all and no filter on: the list is empty because nothing was ever made (the ready-made workflows are offered instead), so there is nothing to search or filter. */
  const nothingYet = list.phase === 'ready' && list.rows.length === 0 && !list.hasMore && !filtered
  const inList = drawer === null ? null : list.rows.find((row) => row.id === drawer.id) ?? null
  const drawerRow = inList ?? drawer
  /** The drawer's workflow is not among the rows now, and the list is not in the middle of being read: say why instead of leaving the person to wonder. */
  const leftTheList = drawer !== null && inList === null && list.phase === 'ready' && !list.refreshing && !list.loadingMore
  /** The one narrowed view that is good news when it is empty: nothing is paused and nothing failed. */
  const onlyAttention = filters.status === 'attention' && filters.q === '' && filters.scope === 'all' && filters.trigger === 'all' && !filters.mine && filters.area === 'all'

  // What was said about an action belongs to the list the person did it in: a different list (another filter) starts without it.
  const viewKey = JSON.stringify([module, filters])
  const { clearNotices } = actions
  useEffect(() => {
    queueMicrotask(clearNotices)
  }, [viewKey, clearNotices])

  /** Sentences about a workflow that is neither a row of the list nor in the drawer: the row that would have carried them is gone. */
  const rowIds = new Set(list.rows.map((row) => row.id))
  const strays = Object.entries(actions.notices).filter(([id]) => !rowIds.has(Number(id)) && Number(id) !== drawer?.id)

  const openBuilder = (id: number | null, template: RegistryTemplate | null = null) => {
    returnFocus.remember(drawer !== null)
    setSaved(null)
    setDrawer(null)
    setBuilder({ id, key: Date.now(), template })
  }

  /**
   * Every button of a row and of the drawer ends here. "Edit" opens the builder; the rest are the actions of use-workflow-actions. True means what the server holds changed
   * (the change was accepted, or the workflow turned out to be different), so the drawer reads the workflow again.
   */
  const onAction = (action: RowActionId, row: AutomationRow): Promise<boolean> => {
    setSaved(null)
    switch (action) {
      case 'edit': openBuilder(row.id); return Promise.resolve(true)
      case 'run': return actions.runNow(row)
      case 'pause': return actions.pause(row)
      case 'resume': return actions.resume(row)
      case 'archive': return actions.archive(row).then((changed) => { if (changed) setDrawer(null); return changed })
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="sr-only">Workflows</h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        A workflow does a set of steps for you on its own: when you press Run, when something happens, or on a schedule.
      </p>

      {list.phase === 'ready' && figuresAreReady && !countsAreZero && <SummaryTiles label="Workflow figures" tiles={workflowTiles(counts.counts)} />}
      {list.phase === 'ready' && list.rows.length > 0 && !figuresAreReady && <Skeleton role="status" aria-label="Loading the figures" className="h-[88px] rounded-xl motion-reduce:animate-none" />}

      <WorkflowsToolbar control={control} moduleFixed={module !== null} filtered={filtered} bare={nothingYet} refreshing={list.refreshing} onNew={() => openBuilder(null)} onRefresh={list.reload} />

      {saved && <Notice tone={saved.tone ?? 'success'} focusOnShow={saved.focus}>{saved.text}</Notice>}
      {actions.pageNotice && (
        <Notice tone={actions.pageNotice.tone}>
          <span className="min-w-0 break-words">{actions.pageNotice.text}</span>
          {actions.pageNotice.signedOut && <SignInAgain />}
        </Notice>
      )}
      {strays.map(([id, notice]) => (
        <Notice key={id} tone={notice.tone}>
          <span className="min-w-0 break-words">{strayText(notice)}</span>
          {notice.signedOut && <SignInAgain />}
        </Notice>
      ))}

      {list.phase === 'loading' && (
        <div role="status" aria-label="Loading workflows" className="space-y-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-24 rounded-lg motion-reduce:animate-none" />)}
        </div>
      )}

      {list.phase === 'error' && refusedForReal && <NoAccess title="You cannot see these workflows" reason={list.error!.message} />}

      {list.phase === 'error' && list.error && !refusedForReal && (
        <ErrorState
          className="py-10"
          title="The workflows could not be loaded"
          description={list.error.message}
          action={list.error.signedOut ? <SignInAgain /> : <Button type="button" className={BUTTON_TOUCH} onClick={list.reload}>Try again</Button>}
        />
      )}

      {list.phase === 'ready' && list.moreError && (
        <Notice tone="caution">
          <span className="min-w-0 break-words">{list.moreError} What is shown may be out of date.</span>
          <Button type="button" variant="outline" size="sm" className={BUTTON_TOUCH} onClick={list.reload}>Try again</Button>
        </Notice>
      )}

      {nothingYet && (
        <ReadyMadePanel
          module={module}
          allowedScopes={allowedScopes}
          onSwitchedOn={({ template }) => {
            setSaved({ text: `Switched on: ${template.title}. It is in your list now, and you can pause it at any time.`, focus: true })
            list.reload()
          }}
          onUnknown={(sentence) => {
            // Said above the list, not in a card: when the list is read again and shows a row, the cards are gone and a card's sentence with them.
            setSaved({ text: sentence, focus: false, tone: 'caution' })
            list.reload()
          }}
          onCustomise={(template) => openBuilder(null, template)}
          onOpenDraft={(id) => openBuilder(id)}
          fallback={(
            <EmptyState
              className="py-10"
              title="No workflows yet"
              description="Nothing here yet. Start from a ready-made workflow."
              action={<Button type="button" className={BUTTON_TOUCH} onClick={() => openBuilder(null)}><Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />New workflow</Button>}
            />
          )}
        />
      )}

      {list.phase === 'ready' && list.rows.length === 0 && !list.hasMore && filtered && (
        <EmptyState
          className="py-10"
          title={onlyAttention ? 'Nothing needs attention' : 'No workflow matches'}
          description={onlyAttention ? 'No workflow is paused, and none has a last run that failed.' : 'Try fewer words, or take a filter off.'}
          action={<Button type="button" variant="outline" className={BUTTON_TOUCH} onClick={clear}>Clear filters</Button>}
        />
      )}

      {list.phase === 'ready' && list.rows.length === 0 && list.hasMore && (
        <div className="space-y-3 text-center">
          <p className="text-sm text-muted-foreground">None of the workflows read so far match. Show more to keep looking.</p>
          <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={list.loadingMore} onClick={() => void list.loadMore()}>
            {list.loadingMore ? 'Loading…' : 'Show more'}
          </Button>
        </div>
      )}

      {list.phase === 'ready' && list.rows.length > 0 && (
        <section aria-label="Workflows" aria-busy={list.refreshing || undefined} className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {list.total === null
              ? `${countOf(list.rows.length, 'workflow')} ${list.rows.length === 1 ? 'needs' : 'need'} attention`
              : list.hasMore ? `Showing ${list.rows.length} of ${list.total}` : countOf(list.total, 'workflow')}
          </p>
          <ul className={`divide-y divide-border overflow-hidden rounded-lg border border-border bg-card${list.refreshing ? ' opacity-70' : ''}`}>
            {list.rows.map((row) => (
              <WorkflowRow
                key={row.id}
                row={row}
                now={list.readAt}
                busy={actions.busy.has(row.id)}
                notice={actions.notices[row.id]}
                showArea={module === null}
                defer={list.rows.length > LONG_LIST}
                history={history}
                onOpen={(clicked) => { returnFocus.remember(); setDrawer(clicked) }}
                onAction={(action, clicked) => void onAction(action, clicked)}
              />
            ))}
          </ul>

          {list.hasMore && (
            <div className="flex justify-center pt-2">
              <Button type="button" variant="outline" className={BUTTON_TOUCH} disabled={list.loadingMore} onClick={() => void list.loadMore()}>
                {list.loadingMore ? 'Loading…' : 'Show more'}
              </Button>
            </div>
          )}
        </section>
      )}

      {drawerRow && (
        <WorkflowDrawer
          key={drawerRow.id}
          row={drawerRow}
          notice={actions.notices[drawerRow.id]}
          busy={actions.busy.has(drawerRow.id)}
          history={history}
          leftTheList={leftTheList ? (list.hasMore ? 'It is not among the workflows shown now. It may no longer match the filters you chose.' : 'It is not in the list now because it no longer matches the filters you chose.') : null}
          onAction={(action, clicked) => onAction(action, clicked)}
          onEdit={(clicked) => openBuilder(clicked.id)}
          onClose={() => { setDrawer(null); returnFocus.restore() }}
        />
      )}

      {builder && (
        <AutomationBuilder
          key={builder.key}
          open
          onClose={() => { setBuilder(null); returnFocus.restore() }}
          automationId={builder.id}
          template={builder.template ?? undefined}
          defaults={module ? { module } : undefined}
          allowedScopes={allowedScopes}
          onSaved={({ activated }) => {
            setBuilder(null)
            returnFocus.restore()
            // A workflow made from a ready-made card ("Change it first"): the card that was pressed goes with the empty list, so the sentence takes the focus.
            setSaved({ text: activated ? 'Saved, and switched on.' : 'Saved.', focus: builder.template !== null })
            list.reload()
          }}
        />
      )}

      {confirmDialog}
    </div>
  )
}
