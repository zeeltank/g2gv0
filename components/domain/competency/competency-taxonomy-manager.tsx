'use client'

import { useState } from 'react'
import { AlertCircle, Check, ChevronDown, ChevronRight, FolderPlus, Pencil, Plus, Trash2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SheetTitle } from '@/components/ui/sheet'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { cn } from '@/lib/utils'
import { cleanNodeName, nameProblem, summarySentence } from '@/lib/competency/competency-taxonomy'
import { removeTaxonomyCategoryQuestion, removeTaxonomyGroupQuestion } from '@/lib/competency/library-ask-first-copy'
import type { UseCompetencyTaxonomyState } from '@/hooks/use-competency-taxonomy'

/** What the manager needs from the taxonomy hook - and nothing more, so a test can hand it plain values. */
export type ManagerTaxonomy = Pick<
  UseCompetencyTaxonomyState,
  | 'loading' | 'available' | 'groups' | 'needsCategory' | 'competenciesTotal' | 'error' | 'saving' | 'actionMessage' | 'actionError'
  | 'retry' | 'addGroup' | 'addCategory' | 'update' | 'remove' | 'clearMessages'
>

interface CompetencyTaxonomyManagerProps {
  taxonomy: ManagerTaxonomy
  /** Close the manager and show the competencies that still have no category. */
  onShowQueue: () => void
  onClose: () => void
}

const competenciesText = (n: number) => `${n} ${n === 1 ? 'competency' : 'competencies'}`

/**
 * THE COMPETENCY TAXONOMY MANAGER (FO2, 5 Dec 2026; decisions DEC5 = A and DEC16 = A): a two-level tree - group, then category - opened from the Competency Library.
 *
 * It looks like the skill categories editor on purpose (same sheet, same rows), but it is another thing: this tree is a table of its own, a competency is FILED under a category (written
 * "Group › Category"), and the old free-text category stays on the competency until one is assigned. Only an EMPTY group or category can be removed - the buttons say why when they cannot -
 * and whatever the server refuses (a name a sibling already has, a missing right) is shown in its own words.
 *
 * Props-only on purpose: the screen hands it the hook's state, a test hands it plain values.
 */
export function CompetencyTaxonomyManager({ taxonomy, onShowQueue, onClose }: CompetencyTaxonomyManagerProps) {
  const { loading, available, groups, needsCategory, competenciesTotal, error, saving, actionMessage, actionError } = taxonomy
  // UI-2 (owner decision 6): removing a group or a category asks first - the project's one ConfirmDialog, Cancel focused - instead of acting on the click.
  const { confirm, confirmDialog } = useConfirm()

  const [expanded, setExpanded] = useState<Record<number, boolean>>({})
  const [addingGroup, setAddingGroup] = useState(false)
  const [newGroup, setNewGroup] = useState('')
  const [addingCategoryFor, setAddingCategoryFor] = useState<number | null>(null)
  const [newCategory, setNewCategory] = useState('')
  const [editing, setEditing] = useState<{ id: number; kind: 'group' | 'category'; groupId: number } | null>(null)
  const [draft, setDraft] = useState('')
  const [moveTo, setMoveTo] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  const toggle = (id: number) => setExpanded((current) => ({ ...current, [id]: !current[id] }))

  const submitGroup = async () => {
    const issue = nameProblem(newGroup)
    if (issue) return setProblem(issue)
    setProblem(null)
    const result = await taxonomy.addGroup(cleanNodeName(newGroup))
    if (result.ok) {
      setNewGroup('')
      setAddingGroup(false)
    }
  }

  const submitCategory = async (groupId: number) => {
    const issue = nameProblem(newCategory)
    if (issue) return setProblem(issue)
    setProblem(null)
    const result = await taxonomy.addCategory(groupId, cleanNodeName(newCategory))
    if (result.ok) {
      setNewCategory('')
      setAddingCategoryFor(null)
      setExpanded((current) => ({ ...current, [groupId]: true }))
    }
  }

  const startEdit = (target: { id: number; kind: 'group' | 'category'; groupId: number }, name: string) => {
    taxonomy.clearMessages()
    setProblem(null)
    setDraft(name)
    setMoveTo(String(target.groupId))
    setEditing(target)
  }

  const submitEdit = async (original: string) => {
    if (!editing) return
    const issue = nameProblem(draft)
    if (issue) return setProblem(issue)
    setProblem(null)

    const patch: { name?: string; parent_id?: number } = {}
    if (cleanNodeName(draft) !== original) patch.name = cleanNodeName(draft)
    if (editing.kind === 'category' && Number(moveTo) !== editing.groupId && Number(moveTo) > 0) patch.parent_id = Number(moveTo)
    if (Object.keys(patch).length === 0) {
      setEditing(null)
      return
    }
    const result = await taxonomy.update(editing.id, patch)
    if (result.ok) setEditing(null)
  }

  const canManage = available === true

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-border p-6 pr-14">
        <div className="min-w-0 space-y-1">
          <SheetTitle className="text-xl font-medium text-foreground">Competency categories</SheetTitle>
          <p className="text-sm text-muted-foreground">
            Organise competencies into groups and categories. A competency is filed under a category and written Group › Category.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              taxonomy.clearMessages()
              setProblem(null)
              setAddingGroup(true)
            }}
            className="h-9 shrink-0 gap-2"
          >
            <FolderPlus className="h-4 w-4" /> Add group
          </Button>
        )}
      </div>

      {(actionMessage || actionError) && (
        <div
          role={actionError ? 'alert' : 'status'}
          className={cn(
            'mx-6 mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium text-foreground',
            actionError ? 'border-destructive/30 bg-destructive/10' : 'border-success/30 bg-success/10',
          )}
        >
          <span className="flex items-center gap-2">
            {actionError ? <AlertCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" /> : <Check className="size-4 shrink-0 text-success" aria-hidden="true" />}
            {actionError || actionMessage}
          </span>
          <button type="button" onClick={taxonomy.clearMessages} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="g2g-scrollbar flex-1 space-y-3 overflow-y-auto p-6">
        {canManage && typeof needsCategory === 'number' && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3">
            <p className="text-sm text-foreground">{summarySentence(needsCategory, competenciesTotal)}</p>
            {needsCategory > 0 && (
              <Button variant="outline" onClick={onShowQueue} className="h-8 px-3 text-xs">
                {`Show the ${needsCategory} that need a category`}
              </Button>
            )}
          </div>
        )}

        {addingGroup && canManage && (
          <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-3">
            <div className="flex items-center gap-2">
              <Input
                autoFocus
                value={newGroup}
                onChange={(event) => setNewGroup(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitGroup()
                  if (event.key === 'Escape') setAddingGroup(false)
                }}
                placeholder="New group name"
                aria-label="New group name"
                className="h-9 bg-background"
              />
              <Button onClick={submitGroup} disabled={saving} className="h-9 px-4">
                Add
              </Button>
              <Button variant="outline" onClick={() => setAddingGroup(false)} className="h-9 px-3" aria-label="Cancel adding a group">
                <X className="h-4 w-4" />
              </Button>
            </div>
            {problem && <p className="text-xs text-destructive">{problem}</p>}
          </div>
        )}

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} data-testid="taxonomy-loading" className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : error ? (
          <ErrorState title="Couldn’t load the competency categories" description={error} retry={taxonomy.retry} />
        ) : !canManage ? (
          <EmptyState title="Not set up yet" description="Competency categories are not set up on this server yet." />
        ) : groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            description="Add a group such as Core, Functional, Technical, Leadership or Behavioural, then add the categories inside it."
          />
        ) : (
          groups.map((group) => {
            const isOpen = expanded[group.id] ?? false
            const isEditing = editing?.kind === 'group' && editing.id === group.id
            const removable = group.categories.length === 0

            return (
              <div key={group.id} data-testid="taxonomy-group" className="rounded-xl border border-border bg-card">
                <div className="flex items-center gap-2 p-3">
                  <button
                    type="button"
                    onClick={() => toggle(group.id)}
                    className="shrink-0 text-muted-foreground hover:text-foreground"
                    aria-label={isOpen ? `Collapse ${group.name}` : `Expand ${group.name}`}
                    aria-expanded={isOpen}
                  >
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>

                  {isEditing ? (
                    <>
                      <Input
                        autoFocus
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') submitEdit(group.name)
                          if (event.key === 'Escape') setEditing(null)
                        }}
                        aria-label="Name"
                        className="h-9 bg-background"
                      />
                      <Button onClick={() => submitEdit(group.name)} disabled={saving} className="h-9 gap-1 px-3">
                        <Check className="h-4 w-4" /> Save
                      </Button>
                      <Button variant="outline" onClick={() => setEditing(null)} className="h-9 px-3" aria-label="Cancel the change">
                        <X className="h-4 w-4" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{group.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {competenciesText(group.competencies)} · {group.categories.length} {group.categories.length === 1 ? 'category' : 'categories'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          taxonomy.clearMessages()
                          setProblem(null)
                          setNewCategory('')
                          setAddingCategoryFor(group.id)
                          setExpanded((current) => ({ ...current, [group.id]: true }))
                        }}
                        className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                        title="Add a category"
                        aria-label={`Add a category to ${group.name}`}
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit({ id: group.id, kind: 'group', groupId: 0 }, group.name)}
                        className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                        title="Rename"
                        aria-label={`Rename group ${group.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          taxonomy.clearMessages()
                          if (await confirm(removeTaxonomyGroupQuestion(group.name))) taxonomy.remove(group.id)
                        }}
                        disabled={saving || !removable}
                        className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                        title={removable ? 'Remove this empty group' : 'Only a group with no categories can be removed'}
                        aria-label={`Remove group ${group.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
                {isEditing && problem && <p className="px-3 pb-2 pl-9 text-xs text-destructive">{problem}</p>}

                {isOpen && (
                  <div className="space-y-1.5 border-t border-border px-3 py-3 pl-9">
                    {addingCategoryFor === group.id && (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <Input
                            autoFocus
                            value={newCategory}
                            onChange={(event) => setNewCategory(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') submitCategory(group.id)
                              if (event.key === 'Escape') setAddingCategoryFor(null)
                            }}
                            placeholder="New category name"
                            aria-label={`New category name in ${group.name}`}
                            className="h-8 bg-background text-sm"
                          />
                          <Button onClick={() => submitCategory(group.id)} disabled={saving} className="h-8 px-3 text-xs">
                            Add
                          </Button>
                          <Button variant="outline" onClick={() => setAddingCategoryFor(null)} className="h-8 px-2" aria-label="Cancel adding a category">
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        {problem && <p className="text-xs text-destructive">{problem}</p>}
                      </div>
                    )}

                    {group.categories.length === 0 && addingCategoryFor !== group.id ? (
                      <p className="text-xs text-muted-foreground">No categories yet. Add one so competencies can be filed here.</p>
                    ) : (
                      group.categories.map((category) => {
                        const editingThis = editing?.kind === 'category' && editing.id === category.id
                        const removableCategory = category.competencies === 0

                        return editingThis ? (
                          <div key={category.id} data-testid="taxonomy-category" className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <Input
                                autoFocus
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') submitEdit(category.name)
                                  if (event.key === 'Escape') setEditing(null)
                                }}
                                aria-label="Name"
                                className="h-8 min-w-[10rem] flex-1 bg-background text-sm"
                              />
                              {groups.length > 1 && (
                                <div className="w-44">
                                  <Select
                                    value={moveTo}
                                    onChange={setMoveTo}
                                    options={groups.map((g) => ({ label: g.name, value: String(g.id) }))}
                                    aria-label="Group"
                                    className="h-8 bg-background"
                                  />
                                </div>
                              )}
                              <Button onClick={() => submitEdit(category.name)} disabled={saving} className="h-8 gap-1 px-3 text-xs">
                                <Check className="h-3.5 w-3.5" /> Save
                              </Button>
                              <Button variant="outline" onClick={() => setEditing(null)} className="h-8 px-2" aria-label="Cancel the change">
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            {problem && <p className="text-xs text-destructive">{problem}</p>}
                          </div>
                        ) : (
                          <div key={category.id} data-testid="taxonomy-category" className="group flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2">
                            <span className="min-w-0 flex-1 truncate text-sm text-foreground">{category.name}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">{competenciesText(category.competencies)}</span>
                            <button
                              type="button"
                              onClick={() => startEdit({ id: category.id, kind: 'category', groupId: group.id }, category.name)}
                              className="shrink-0 rounded p-1.5 text-muted-foreground hover:text-foreground"
                              title="Rename or move"
                              aria-label={`Rename ${category.name}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                taxonomy.clearMessages()
                                if (await confirm(removeTaxonomyCategoryQuestion(category.name))) taxonomy.remove(category.id)
                              }}
                              disabled={saving || !removableCategory}
                              className="shrink-0 rounded p-1.5 text-muted-foreground hover:text-destructive disabled:opacity-40"
                              title={removableCategory ? 'Remove this empty category' : 'Only an empty category can be removed'}
                              aria-label={`Remove ${category.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      <div className="border-t border-border p-4">
        <Button variant="outline" onClick={onClose} className="h-9 w-full">
          Done
        </Button>
      </div>
      {confirmDialog}
    </div>
  )
}
