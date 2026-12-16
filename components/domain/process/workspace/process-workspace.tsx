'use client'

import { useEffect, useRef, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, Copy, Loader2, MoreHorizontal, Pencil, Play, Trash2 } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { IconButton } from '@/components/ui/icon-button'
import { Skeleton } from '@/components/ui/skeleton'
import { PageTabs, TabPanel, useConfirm } from '@/components/shared/scaffolds'
import { placeWords } from '@/lib/process/catalog'
import { deleteProcess, duplicateProcess, fetchProcess, publishProcess } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import type { ProcessDetail } from '@/lib/process/types'
import { Glyph } from '../glyph'
import { NoAccess } from '../no-access'
import { Notice } from '../notice'
import { ProcessStatusChip, ViewOnlyChip } from '../chips'
import { defaultDocumentsSource, defaultPeopleSource, type DocumentsSource, type PeopleSource } from '../people'
import { useLoad } from '../use-load'
import { NOTICE_MS, useNotice } from '../use-notice'
import { DetailsSheet, type ProcessMeta } from './details-sheet'
import { HistoryTab } from './history-tab'
import { MapTab } from './map-tab'
import { PROBLEMS_ID } from './problems-panel'
import { PublishDialog } from './publish-dialog'
import { RunsTab } from './runs-tab'
import { StartRunDialog } from './start-run-dialog'
import { StepsTab } from './steps-tab'
import { useProcessEditor } from './use-editor'

export const WORKSPACE_TABS = [
  { id: 'steps', label: 'Steps' },
  { id: 'map', label: 'Map' },
  { id: 'runs', label: 'Runs' },
  { id: 'history', label: 'History' },
] as const

export interface ProcessWorkspaceProps {
  processId: number
  scope?: 'all' | 'module' | 'department'
  moduleKey?: string | null
  departmentId?: number | null
  /** False hides every way to change the process. The server still decides who may. */
  canManage: boolean
  /** The open tab, when the screen keeps it in the address. Omit them and the workspace keeps its own. */
  tab?: string
  onTabChange?: (tab: string) => void
  /** Where "All processes" goes. */
  backHref?: string
  /** What the way back is called ("All processes", or "HRMS processes" on a module's tab). */
  backLabel?: string
  /** The page around it already has a way back (the Platform Services header): draw none of its own. */
  hideBack?: boolean
  /**
   * The page around it shows the process's name as its own title (the Platform Services header): pass this and the workspace reports the name, and again when it is renamed, and
   * draws no heading of its own. Without it (a department's tab, where the workspace sits inside another screen) the name is the heading.
   */
  onTitle?: (name: string) => void
  /** For a workspace that sits inside another screen (a department's own page): what to do instead of leaving it once the process is deleted... */
  onBack?: () => void
  /** ...and what opening a copy does: open it there, in the same place. Without them the page of all processes, or the copy's own page, is opened. */
  onOpenProcess?: (id: number) => void
  /** Where a process goes (after a copy is made). */
  hrefFor?: (id: number) => string
  runHref?: (runId: number) => string
  people?: PeopleSource
  documents?: DocumentsSource
  now?: Date
  /** How long a sentence about what was just done stays, in milliseconds. */
  noticeMs?: number
}

/**
 * One process: its steps, its map, its runs and its history, with the buttons that save, publish and start it.
 *
 * The steps are edited on a working copy that is saved on purpose, with a check that nobody else saved first; Publish is refused while anything is wrong with the process
 * and shows what changed when it is not. The same component is the process page, a module tab and a department tab; `canManage` and the server's own flags decide which
 * buttons it draws, and a process an administrator has archived is shown but cannot be changed.
 */
export function ProcessWorkspace(props: ProcessWorkspaceProps) {
  const detail = useLoad(() => fetchProcess(props.processId), 'The process could not be loaded.', String(props.processId))
  const { notice, say } = useNotice(props.noticeMs ?? NOTICE_MS)

  if (detail.denied) return <NoAccess>You do not have access to this process. Your role has no right to see it. Ask an administrator to give it to your role.</NoAccess>

  if (detail.error && !detail.data) return <ErrorState title="The process could not be loaded" description={detail.error} retry={detail.reload} className="py-12" />

  if (!detail.data) {
    return (
      <div role="status" aria-label="Loading the process" className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  // A department's tab shows that department's processes only: an address that names another department's process is not a process this tab has.
  if (props.scope === 'department' && props.departmentId && detail.data.department_id !== props.departmentId) {
    return <EmptyState title="This process does not belong to this department" description="Open it from the list of the department it belongs to." className="py-12" />
  }

  return (
    <div className="space-y-4">
      {/* What was said about the last thing done waits until the process has been read again, so the sentence and the status beside the name change together: never "Published as
          version 1." above a chip that still says Draft. */}
      {notice && !detail.loading ? <Notice tone="success">{notice}</Notice> : null}
      {/* Keyed by how many times the process has been read, so a fresh read (after a publish, a restore or a reload) starts the working copy again from what the server holds. */}
      <WorkspaceBody key={detail.generation} detail={detail.data} reload={detail.reload} onNotice={say} {...props} />
    </div>
  )
}

function WorkspaceBody({ detail, reload, onNotice, ...props }: ProcessWorkspaceProps & { detail: ProcessDetail; reload: () => void; onNotice: (text: string | null) => void }) {
  const router = useRouter()
  const editor = useProcessEditor(detail)
  const { confirm, confirmDialog } = useConfirm()
  const people = props.people ?? defaultPeopleSource
  const documents = props.documents ?? defaultDocumentsSource
  const [localTab, setLocalTab] = useState('steps')
  const tab = WORKSPACE_TABS.some((candidate) => candidate.id === (props.tab ?? localTab)) ? (props.tab ?? localTab) : 'steps'
  const setTab = props.onTabChange ?? setLocalTab
  const [dialog, setDialog] = useState<'details' | 'publish' | 'start' | null>(null)
  const [meta, setMeta] = useState<ProcessMeta>({ name: detail.name, description: detail.description, group_key: detail.group_key, group_label: detail.group_label, start_policy: detail.start_policy })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  // The next edit clears what was said about the last thing done. It is compared by the copy itself, not by a first-run flag, so a development build that runs an effect twice does
  // not clear the sentence the page has only just been given.
  const lastCopy = useRef(editor.model)
  useEffect(() => {
    if (lastCopy.current === editor.model) return
    lastCopy.current = editor.model
    onNotice(null)
  }, [editor.model, onNotice])

  useEffect(() => {
    props.onTitle?.(meta.name)
    // `onTitle` is the page's setter; the name is what says it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.name])

  const canEdit = props.canManage && detail.can.edit && detail.status !== 'archived'
  // An archived process says so in its own notice; a process a person may only read says it once, beside the status.
  const viewOnly = !canEdit && detail.status !== 'archived'
  const canStart = detail.status === 'active' && detail.can.start
  const showPublish = canEdit && detail.can.publish
  // There is something to publish while the process is a draft, the server says the steps differ from the published version, or a save has been made since the page was read (the
  // page's own answer cannot know about it).
  const somethingToPublish = detail.status !== 'active' || detail.unpublished_changes || editor.etag !== detail.etag
  // One filled button, the one the person most likely comes for: save what they changed; else publish what is not published; else start a run. Everything else is an outline, so
  // the page never asks "which of these four?".
  const primary: 'save' | 'publish' | 'start' | null = canEdit && editor.dirty ? 'save' : showPublish && somethingToPublish ? 'publish' : canStart ? 'start' : null
  // A module tab carries its module into every address it makes, so the way back and the way to a copy stay in the same tab.
  const pin = props.moduleKey ? `?module=${encodeURIComponent(props.moduleKey)}` : ''
  const backHref = props.backHref ?? `/platform-services/add-process${pin}`
  // Inside a department's own tab there is no page of all processes to go back to.
  const embedded = props.scope === 'department' && !props.backHref
  const hrefFor = props.hrefFor ?? ((id: number) => `/platform-services/add-process/${id}${pin}`)
  const runHref = props.runHref ?? ((runId: number) => `/platform-services/add-process/runs/${runId}`)

  // Everything the person did to the steps since the last save goes when this page is left: asked first when there is any, and only then.
  const mayLeave = (question: { title: string; description: string; confirmLabel: string }): Promise<boolean> => (editor.dirty ? confirm(question) : Promise.resolve(true))

  const leaveByBackLink = (event: MouseEvent<HTMLAnchorElement>) => {
    // Opening it in another tab or window leaves this one as it is.
    if (!editor.dirty || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void mayLeave({ title: 'Leave without saving?', description: 'You have changes to the steps that are not saved. If you leave, they are lost.', confirmLabel: 'Leave' }).then((yes) => {
      if (yes) router.push(backHref)
    })
  }

  const startRun = async () => {
    // A run uses the published steps, and the page it opens is another page: the changes on this one are in neither.
    const yes = await mayLeave({
      title: 'Start a run without your changes?',
      description: 'You have changes to the steps that are not saved. A run uses the published steps, which do not have them, and they are lost when the run opens.',
      confirmLabel: 'Start the run',
    })
    if (yes) setDialog('start')
  }

  const tryPublish = () => {
    if (editor.problems.length > 0) {
      setTab('steps')
      // The panel is drawn by the Steps tab, which may not be open yet; it is looked for after the tab has had its turn.
      setTimeout(() => {
        const panel = document.getElementById(PROBLEMS_ID)
        panel?.scrollIntoView({ block: 'center' })
        panel?.focus()
      }, 0)
      return
    }
    setDialog('publish')
  }

  const publish = async (): Promise<string | null> => {
    if (editor.dirty && !(await editor.save())) return 'Your changes could not be saved, so nothing was published. The reason is at the top of the page.'

    try {
      const result = await publishProcess(detail.id)
      setDialog(null)
      onNotice(result.current_version ? `Published as version ${result.current_version}.` : 'Published.')
      reload()

      return null
    } catch (cause) {
      return messageOf(cause, 'The process could not be published.')
    }
  }

  const copy = async () => {
    // The copy is made from the process as it is saved, and the page then opens the copy.
    const yes = await mayLeave({
      title: 'Make a copy without your changes?',
      description: 'You have changes to the steps that are not saved. The copy is made from the saved process, and the page then opens the copy, so they are lost.',
      confirmLabel: 'Make the copy',
    })
    if (!yes) return
    setBusy(true)
    setActionError(null)
    try {
      const made = await duplicateProcess(detail.id)
      if (props.onOpenProcess) props.onOpenProcess(made.id)
      else router.push(hrefFor(made.id))
    } catch (cause) {
      setActionError(messageOf(cause, 'The process could not be copied.'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    const yes = await confirm({
      title: 'Delete this process?',
      description: `${editor.dirty ? 'You have changes to the steps that are not saved, and they go with it. ' : ''}A process that has been run is archived instead of deleted, so its runs stay readable. A process that has never been run is removed.`,
      confirmLabel: 'Delete process',
    })
    if (!yes) return
    setBusy(true)
    setActionError(null)

    try {
      const result = await deleteProcess(detail.id)
      if (result.archived) {
        onNotice('It has runs, so it was archived instead of deleted.')
        reload()
      } else if (props.onBack) {
        props.onBack()
      } else {
        router.push(backHref)
      }
    } catch (cause) {
      setActionError(messageOf(cause, 'The process could not be deleted.'))
    } finally {
      setBusy(false)
    }
  }

  // What is said under the name, in the order it is said; each one after the first carries its own dot, so a line that wraps never ends on one.
  const facts = [detail.current_version > 0 ? `Version ${detail.current_version}` : null, placeWords(detail), meta.group_label ? `Group: ${meta.group_label}` : null].filter((fact): fact is string => fact !== null)

  return (
    <div className="space-y-4">
      <header className="space-y-3">
        {embedded || props.hideBack ? null : (
          <Link
            href={backHref}
            onClick={leaveByBackLink}
            className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Glyph icon={ArrowLeft} />
            {props.backLabel ?? 'All processes'}
          </Link>
        )}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {props.onTitle ? null : (
              <h2 className="line-clamp-2 break-words text-xl font-medium text-foreground" title={meta.name}>
                {meta.name}
              </h2>
            )}
            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm tabular-nums text-muted-foreground ${props.onTitle ? '' : 'mt-1.5'}`}>
              <ProcessStatusChip status={detail.status} />
              {canEdit && editor.dirty ? (
                <Badge variant="muted" aria-hidden="true" className="shrink-0 px-2 py-0.5 font-normal">
                  Unsaved changes
                </Badge>
              ) : null}
              {canEdit && editor.saving ? (
                <Badge variant="muted" aria-hidden="true" className="shrink-0 px-2 py-0.5 font-normal">
                  Saving…
                </Badge>
              ) : null}
              {viewOnly ? <ViewOnlyChip /> : null}
              {facts.map((fact, index) => (
                <span key={fact}>
                  {index > 0 ? <span aria-hidden="true">{'· '}</span> : null}
                  {fact}
                </span>
              ))}
              {/* The badge above is for the eye; this is for a screen reader, which hears it when it changes. */}
              <span role="status" aria-live="polite" className="sr-only">
                {canEdit ? (editor.saving ? 'Saving…' : editor.dirty ? 'Unsaved changes' : '') : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit ? (
              <Button type="button" variant={primary === 'save' ? 'default' : 'outline'} onClick={() => void editor.save()} disabled={!editor.dirty || editor.saving || editor.stale !== null}>
                {editor.saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.5} aria-hidden="true" /> : <Glyph icon={Check} />}
                Save
              </Button>
            ) : null}
            {showPublish ? (
              <Button
                type="button"
                variant={primary === 'publish' ? 'default' : 'outline'}
                onClick={tryPublish}
                aria-disabled={editor.problems.length > 0 || undefined}
                // Nothing to publish (published, and nothing changed since): the button stays where a person looks for it, and says so by being switched off.
                disabled={editor.stale !== null || editor.saving || (!somethingToPublish && !editor.dirty)}
                title={editor.problems.length > 0 ? 'Fix what is listed first' : undefined}
                className="aria-disabled:opacity-60"
              >
                Publish
              </Button>
            ) : null}
            {canStart ? (
              <Button type="button" variant={primary === 'start' ? 'default' : 'outline'} onClick={() => void startRun()}>
                <Glyph icon={Play} />
                Start a run
              </Button>
            ) : null}
            {canEdit ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton type="button" variant="outline" aria-label="More actions" disabled={busy}>
                    <Glyph icon={MoreHorizontal} />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onSelect={() => setDialog('details')}>
                    <Glyph icon={Pencil} />
                    Edit the details
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void copy()}>
                    <Glyph icon={Copy} />
                    Make a copy
                  </DropdownMenuItem>
                  {detail.can.delete ? (
                    <DropdownMenuItem onSelect={() => void remove()}>
                      <Glyph icon={Trash2} />
                      Delete the process
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
      </header>

      {editor.stale ? (
        <Notice
          tone="warning"
          action={
            <Button type="button" size="sm" variant="outline" onClick={reload}>
              Reload this process
            </Button>
          }
        >
          {editor.stale} Your changes here have not been saved.
        </Notice>
      ) : null}
      {editor.saveError ? <Notice tone="error">{editor.saveError}</Notice> : null}
      {actionError ? <Notice tone="error">{actionError}</Notice> : null}
      {detail.status === 'archived' ? <Notice tone="info">This process is archived. It can be read, but not changed or started.</Notice> : null}

      <PageTabs tabs={WORKSPACE_TABS} active={tab} onChange={setTab} label="Process sections" idPrefix="process" />

      <TabPanel id="steps" active={tab} idPrefix="process">
        <StepsTab editor={editor} scope={detail.scope_type} departmentId={detail.department_id} canEdit={canEdit} roles={null} people={people} documents={documents} />
      </TabPanel>
      <TabPanel id="map" active={tab} idPrefix="process">
        <MapTab processId={detail.id} model={editor.model} />
      </TabPanel>
      <TabPanel id="runs" active={tab} idPrefix="process">
        <RunsTab processId={detail.id} canStart={canStart} runHref={runHref} now={props.now} />
      </TabPanel>
      <TabPanel id="history" active={tab} idPrefix="process">
        <HistoryTab
          processId={detail.id}
          canRestore={canEdit}
          onRestored={() => {
            onNotice('Version restored as the working copy. Publish it when you are ready.')
            reload()
          }}
        />
      </TabPanel>

      {dialog === 'details' ? (
        <DetailsSheet
          onClose={() => setDialog(null)}
          processId={detail.id}
          moduleKey={detail.module_key ?? ''}
          meta={meta}
          etag={editor.etag}
          onSaved={(next, etag) => {
            setMeta(next)
            editor.setEtag(etag)
            onNotice('Details saved.')
          }}
          onStale={editor.markStale}
        />
      ) : null}
      {dialog === 'publish' ? <PublishDialog open onClose={() => setDialog(null)} processId={detail.id} name={meta.name} model={editor.model} onConfirm={publish} /> : null}
      {dialog === 'start' ? <StartRunDialog processId={detail.id} processName={meta.name} onClose={() => setDialog(null)} onStarted={(runId) => router.push(runHref(runId))} /> : null}
      {confirmDialog}
    </div>
  )
}
