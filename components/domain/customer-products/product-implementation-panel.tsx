'use client'

/**
 * The implementation side of a product's page: the delivery projects linked to it, the steps every new customer of it follows, and who has it. Reading needs the
 * right to view Products; changing needs the right to edit them. The customers list needs the right to view Organizations, and says so without it.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { ProgressBar } from '@/components/ui/progress-bar'
import { SearchInput } from '@/components/ui/search-input'
import { StatusBadge } from '@/components/ui/status-badge'
import { useConfirm } from '@/components/shared/scaffolds'
import { SectionCard } from '@/components/shared/business/shared'
import { projectHref, PROJECTS_ACCESS_LINK } from '@/components/domain/task/project-link'
import { projectStatusVariant } from '@/components/domain/task/workstream-health'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import { errorMessage, isForbidden, PRODUCT_STATUS, progressText, shownDay } from '@/lib/customer-products/format'
import { customerProductsService } from '@/services/crm/customer-products'
import { taskService } from '@/services/task'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerProduct, ImplementationStepTemplate, ProductProject } from '@/types/customer-products'
import type { ProjectRecord, ProjectStatus } from '@/types/task-management'
import { cleanSteps, StepsEditor, stepsProblem } from './steps-editor'
import { Chip, ListSkeleton, NoRight, Notice, type NoticeValue } from './states'
import { useOrganizationProductHref } from './use-organization-link'

type Loaded<T> =
  | { phase: 'loading' }
  | { phase: 'ready'; data: T }
  | { phase: 'forbidden' }
  | { phase: 'error'; message: string }

const failed = <T,>(error: unknown, fallback: string): Loaded<T> => (isForbidden(error) ? { phase: 'forbidden' } : { phase: 'error', message: errorMessage(error, fallback) })

export function ProductImplementationPanel({ productId, canEdit }: {
  /** The Product Master id. */
  productId: string
  canEdit: boolean
}) {
  const context = useMemo(() => getLaravelContext(), [])
  return (
    <div className="space-y-4" data-product-implementation={productId}>
      <StepsSection context={context} productId={productId} canEdit={canEdit} />
      <ProjectsSection context={context} productId={productId} canEdit={canEdit} />
      <CustomersSection context={context} productId={productId} />
    </div>
  )
}

// ── the steps every new customer follows ─────────────────────────────────────

function StepsSection({ context, productId, canEdit }: { context: LaravelContext; productId: string; canEdit: boolean }) {
  const [state, setState] = useState<Loaded<{ isDefault: boolean; saved: ImplementationStepTemplate[] }>>({ phase: 'loading' })
  const [steps, setSteps] = useState<ImplementationStepTemplate[]>([])
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [saving, setSaving] = useState(false)
  const { confirm, confirmDialog } = useConfirm()

  const show = (data: { isDefault: boolean; steps: ImplementationStepTemplate[] }) => {
    setSteps(data.steps)
    setState({ phase: 'ready', data: { isDefault: data.isDefault, saved: data.steps } })
  }

  const load = useCallback(() => customerProductsService.steps(context, productId)
    .then((response) => {
      setSteps(response.data.steps)
      setState({ phase: 'ready', data: { isDefault: response.data.isDefault, saved: response.data.steps } })
    })
    .catch((error: unknown) => setState(failed(error, 'The steps could not be loaded.'))),
  [context, productId])

  useEffect(() => { queueMicrotask(() => { void load() }) }, [load])

  const save = async (next: ImplementationStepTemplate[], done: string) => {
    setSaving(true)
    setNotice(null)
    try {
      const response = await customerProductsService.saveSteps(context, productId, next)
      show(response.data)
      setNotice({ tone: 'success', text: done })
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, 'The steps could not be saved.') })
    } finally {
      setSaving(false)
    }
  }

  const submit = () => {
    const found = steps.length === 0 ? 'Add at least one step, or use the standard ones.' : stepsProblem(steps)
    if (found) { setNotice({ tone: 'error', text: found }); return }
    void save(cleanSteps(steps), 'Steps saved.')
  }

  const reset = async () => {
    if (!(await confirm({
      title: 'Use the standard steps?',
      description: 'This product’s own steps are removed. Implementations already started keep their steps.',
      confirmLabel: 'Use standard steps',
      tone: 'default',
    }))) return
    await save([], 'This product now uses the standard steps.')
  }

  const dirty = state.phase === 'ready' && JSON.stringify(steps) !== JSON.stringify(state.data.saved)

  return (
    <SectionCard title="Implementation steps" description="A new implementation starts with these. Changing them does not change one already started.">
      {state.phase === 'loading' && <ListSkeleton label="Loading steps" />}
      {state.phase === 'forbidden' && <NoRight title="You cannot see the steps" body="Your role does not include View on Products. Ask an administrator to give it in Role & Permissions." />}
      {state.phase === 'error' && <ErrorState title="Steps not loaded" description={state.message} retry={() => { setState({ phase: 'loading' }); void load() }} />}
      {state.phase === 'ready' && (
        <div className="space-y-3">
          <Notice notice={notice} />
          {state.data.isDefault && <p className="text-sm text-muted-foreground">These are the standard steps. Save changes to give this product its own.</p>}
          <StepsEditor steps={steps} onChange={(next) => { setSteps(next); setNotice(null) }} disabled={!canEdit} />
          {canEdit && (
            <div className="flex flex-wrap justify-end gap-2">
              {!state.data.isDefault && <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => void reset()}>Use standard steps</Button>}
              {dirty && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => { setSteps(state.data.saved); setNotice(null) }}>Undo changes</Button>}
              <Button type="button" size="sm" disabled={saving || !dirty} onClick={submit}>{saving ? 'Saving…' : 'Save steps'}</Button>
            </div>
          )}
        </div>
      )}
      {confirmDialog}
    </SectionCard>
  )
}

// ── delivery projects ────────────────────────────────────────────────────────

function ProjectsSection({ context, productId, canEdit }: { context: LaravelContext; productId: string; canEdit: boolean }) {
  const [state, setState] = useState<Loaded<ProductProject[]>>({ phase: 'loading' })
  const [notice, setNotice] = useState<NoticeValue | null>(null)
  const [linking, setLinking] = useState(false)
  const { confirm, confirmDialog } = useConfirm()
  const { resolveAccessLink } = useSidebarNavigation()
  const projectsScreen = resolveAccessLink(PROJECTS_ACCESS_LINK)

  const load = useCallback(() => customerProductsService.productProjects(context, productId)
    .then((response) => setState({ phase: 'ready', data: response.data }))
    .catch((error: unknown) => setState(failed(error, 'The linked projects could not be loaded.'))),
  [context, productId])

  useEffect(() => { queueMicrotask(() => { void load() }) }, [load])

  const unlink = async (project: ProductProject) => {
    if (!(await confirm({ title: `Unlink ${project.projectName}?`, description: 'The project stays; it is only no longer listed for this product.', confirmLabel: 'Unlink' }))) return
    try {
      const response = await customerProductsService.unlinkProject(context, project.id)
      setNotice({ tone: 'success', text: response.message || 'Project unlinked.' })
      await load()
    } catch (error) {
      setNotice({ tone: 'error', text: errorMessage(error, 'The project could not be unlinked.') })
    }
  }

  return (
    <SectionCard
      title="Projects for this product"
      description="Delivery work on the product itself, such as a release. A customer’s own implementation is listed under Customers."
      actions={canEdit && state.phase === 'ready' ? <Button size="sm" variant="outline" onClick={() => setLinking(true)}><Link2 className="mr-1 size-4" aria-hidden="true" />Link project</Button> : undefined}
    >
      {state.phase === 'loading' && <ListSkeleton label="Loading projects" rows={2} />}
      {state.phase === 'forbidden' && <NoRight title="You cannot see the projects" body="Your role does not include View on Products." />}
      {state.phase === 'error' && <ErrorState title="Projects not loaded" description={state.message} retry={() => { setState({ phase: 'loading' }); void load() }} />}
      {state.phase === 'ready' && (
        <div className="space-y-3">
          <Notice notice={notice} />
          {state.data.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No project is linked to this product.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {state.data.map((project) => (
                <li key={project.id} data-product-project={project.projectId} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p className="break-words text-sm font-medium text-foreground">{project.projectName}</p>
                    <p className="text-xs text-muted-foreground">
                      {[project.projectCode, project.startDate ? `Starts ${shownDay(project.startDate)}` : null, project.dueDate ? `Due ${shownDay(project.dueDate)}` : null].filter(Boolean).join(' · ')}
                    </p>
                    <div className="flex max-w-xs items-center gap-2">
                      <ProgressBar aria-hidden="true" className="flex-1" value={project.progress} size="sm" />
                      <span className="text-xs tabular-nums text-muted-foreground">{project.progress}%</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {project.status && <StatusBadge size="sm" variant={projectStatusVariant(project.status as ProjectStatus)}>{project.status}</StatusBadge>}
                    {projectsScreen !== '/dashboard' && (
                      <>
                        <Link className="text-sm text-primary underline-offset-4 hover:underline" href={projectHref(project.projectId, projectsScreen)}>Open</Link>
                        <Link className="text-sm text-primary underline-offset-4 hover:underline" href={projectHref(project.projectId, projectsScreen, 'timeline')}>Gantt</Link>
                      </>
                    )}
                    {canEdit && <Button size="sm" variant="ghost" aria-label={`Unlink ${project.projectName}`} onClick={() => void unlink(project)}>Unlink</Button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <LinkProjectDialog
        open={linking}
        onOpenChange={setLinking}
        context={context}
        productId={productId}
        linked={state.phase === 'ready' ? state.data.map((project) => project.projectId) : []}
        onLinked={(message) => { setLinking(false); setNotice({ tone: 'success', text: message }); void load() }}
      />
      {confirmDialog}
    </SectionCard>
  )
}

function LinkProjectDialog({ open, onOpenChange, context, productId, linked, onLinked }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: LaravelContext
  productId: string
  linked: string[]
  onLinked: (message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>Link a project</DialogTitle>
          <DialogDescription>Choose a delivery project of this product.</DialogDescription>
        </DialogHeader>
        {open && <ProjectChooser context={context} productId={productId} linked={linked} onLinked={onLinked} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ProjectChooser({ context, productId, linked, onLinked, onCancel }: {
  context: LaravelContext
  productId: string
  linked: string[]
  onLinked: (message: string) => void
  onCancel: () => void
}) {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<Loaded<ProjectRecord[]>>({ phase: 'loading' })
  const [chosen, setChosen] = useState('')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 250)
    return () => clearTimeout(timer)
  }, [typed])

  useEffect(() => {
    let current = true
    taskService.getProjectRecords(context, { search: search || undefined, perPage: 50 })
      .then((response) => { if (current) setFound({ phase: 'ready', data: response.data.projects }) })
      .catch((error: unknown) => { if (current) setFound(failed(error, 'The projects could not be loaded.')) })
    return () => { current = false }
  }, [context, search])

  // A customer's implementation belongs to that customer; the server refuses it here.
  const choices = found.phase === 'ready' ? found.data.filter((project) => !linked.includes(String(project.id)) && project.category !== 'implementation') : []

  const link = async () => {
    if (!chosen) { setProblem('Choose a project.'); return }
    setSaving(true)
    setProblem('')
    try {
      const response = await customerProductsService.linkProject(context, productId, chosen)
      onLinked(response.message || 'Project linked.')
    } catch (error) {
      setProblem(errorMessage(error, 'The project could not be linked.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1">
        <SearchInput aria-label="Search projects" placeholder="Search projects…" value={typed} onChange={(event) => setTyped(event.target.value)} />
        {found.phase === 'loading' && <ListSkeleton label="Loading projects" />}
        {found.phase === 'forbidden' && <p className="text-sm text-muted-foreground">Your role does not include Projects, so there is nothing to choose.</p>}
        {found.phase === 'error' && <p role="alert" className="text-sm text-destructive">{found.message}</p>}
        {found.phase === 'ready' && choices.length === 0 && <p className="text-sm text-muted-foreground">No project to link.</p>}
        {choices.length > 0 && (
          <fieldset className="space-y-1">
            <legend className="sr-only">Project</legend>
            {choices.map((project) => (
              <label key={project.id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-border px-3 py-2 has-checked:border-primary has-checked:bg-primary/5">
                <input type="radio" name="product-project" className="mt-1 accent-primary" checked={chosen === String(project.id)} onChange={() => setChosen(String(project.id))} />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-foreground">{project.name}</span>
                  <span className="block text-xs text-muted-foreground">{project.code} · {project.status}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </div>
      {/* Outside the scrolling list, so it is always seen. */}
      {problem && <p role="alert" className="mt-3 shrink-0 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{problem}</p>}
      <DialogFooter className="shrink-0 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="button" disabled={saving || !chosen} onClick={() => void link()}>{saving ? 'Linking…' : 'Link project'}</Button>
      </DialogFooter>
    </>
  )
}

// ── who has it ───────────────────────────────────────────────────────────────

function CustomersSection({ context, productId }: { context: LaravelContext; productId: string }) {
  const [state, setState] = useState<Loaded<{ items: CustomerProduct[]; total: number }>>({ phase: 'loading' })
  const hrefFor = useOrganizationProductHref()

  const load = useCallback(() => customerProductsService.list(context, { productId, perPage: 100 })
    .then((response) => setState({ phase: 'ready', data: { items: response.data.items, total: response.data.pagination.total } }))
    .catch((error: unknown) => setState(failed(error, 'The customers could not be loaded.'))),
  [context, productId])

  useEffect(() => { queueMicrotask(() => { void load() }) }, [load])

  return (
    <SectionCard title="Customers" description="Organisations that bought this product.">
      {state.phase === 'loading' && <ListSkeleton label="Loading customers" rows={2} />}
      {state.phase === 'forbidden' && <NoRight title="You cannot see the customers" body="Your role does not include View on Organizations, so the customers of this product are not listed." />}
      {state.phase === 'error' && <ErrorState title="Customers not loaded" description={state.message} retry={() => { setState({ phase: 'loading' }); void load() }} />}
      {state.phase === 'ready' && (state.data.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No customer has this product yet.</p>
      ) : (
        <div className="space-y-2">
          <ul className="divide-y divide-border rounded-lg border border-border">
            {state.data.items.map((row) => {
              const href = hrefFor(row.organizationId, row.id)
              const name = row.organizationName ?? 'Organisation'
              return (
                <li key={row.id} data-product-customer={row.id} className="flex flex-col gap-1.5 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    {href ? <Link href={href} className="break-words text-sm font-medium text-primary underline-offset-4 hover:underline">{name}</Link> : <p className="break-words text-sm font-medium text-foreground">{name}</p>}
                    <p className="text-xs text-muted-foreground">
                      {[progressText(row.progress), row.targetDate && !row.wentLiveOn ? `Expected ${shownDay(row.targetDate)}` : null, row.ownerName].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {row.overdue && <Chip tone="caution">Overdue</Chip>}
                    {row.waitingOnCustomer > 0 && <Chip tone="info">Waiting on customer: {row.waitingOnCustomer}</Chip>}
                    <StatusBadge size="sm" variant={PRODUCT_STATUS[row.status]?.variant ?? 'inactive'}>{row.statusLabel}</StatusBadge>
                  </div>
                </li>
              )
            })}
          </ul>
          {state.data.total > state.data.items.length && <p className="text-xs text-muted-foreground">Showing {state.data.items.length} of {state.data.total} customers.</p>}
        </div>
      ))}
    </SectionCard>
  )
}
