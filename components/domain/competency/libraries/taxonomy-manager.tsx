'use client'

import { useState } from 'react'
import { AlertCircle, Check, ChevronDown, ChevronRight, FolderPlus, Pencil, Plus, Trash2, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { SheetTitle } from '@/components/ui/sheet'
import { useConfirm } from '@/components/shared/scaffolds/use-confirm'
import { removeSkillCategoryQuestion } from '@/lib/competency/library-ask-first-copy'
import { cn } from '@/lib/utils'

import type { LibraryTabConfig } from './library-config'
import type { UseTaxonomyState } from '@/hooks/use-competency-libraries'
import { LevelsOfResponsibility } from './levels-of-responsibility'

/** The arrow at the start of a level 1 or level 2 row: a 24px target (not the 16px icon alone) with a visible keyboard focus ring. */
const CHEVRON_BUTTON =
  'flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

interface TaxonomyManagerProps {
  config: LibraryTabConfig
  taxonomy: UseTaxonomyState
  onClose: () => void
}

/**
 * Category / sub-category editor for one library tab.
 *
 * Renaming a node rewrites every row underneath it, so the count is shown next
 * to each node and the confirm text says how many records the rename will
 * touch. Deleting is only offered for an empty branch - the API refuses the
 * rest rather than orphaning entries.
 */
export function TaxonomyManager({ config, taxonomy, onClose }: TaxonomyManagerProps) {
  const { tree, loading, error, saving, actionMessage, actionError, retry, addNode, renameNode, deleteNode, clearMessages } =
    taxonomy
  // UI-2 (owner decision 6): removing an EMPTY category or sub-category asks first (the project's ConfirmDialog, Cancel focused). One that still holds entries is not asked about: the click is only a
  // request the server refuses in its own words ("still holds N entries"), exactly as before, and a question that says "it is empty" would not be true.
  const { confirm, confirmDialog } = useConfirm()

  const hasSubLevel = tree?.has_sub_level ?? Boolean(config.subCategoryKey)
  // QF5: the skill library stores a third level; show it (read-only) when the server sends it. An older backend omits the flag and the drawer stays two-level.
  const hasMicroLevel = tree?.has_micro_level === true
  // The server hides a third level that only repeats its parent (TaxonomyTree.php), so a skill library can send has_micro_level true and still have nothing at level 3 (tenant 7 copied the
  // sub-category into the third column for every skill). "Is there a third level to see" therefore asks the rows, not the flag.
  const hasThirdLevelItems =
    hasMicroLevel && (tree?.categories ?? []).some((node) => node.sub_categories.some((sub) => (sub.micro_categories?.length ?? 0) > 0))

  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  // Level 2 rows that have their third level open. Keyed by category AND sub-category, because two categories can each hold a sub-category with the same name.
  const [expandedSubs, setExpandedSubs] = useState<Record<string, boolean>>({})
  const [addingCategory, setAddingCategory] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [addingSubFor, setAddingSubFor] = useState<string | null>(null)
  const [newSub, setNewSub] = useState('')
  const [editingCategory, setEditingCategory] = useState<string | null>(null)
  const [categoryDraft, setCategoryDraft] = useState('')
  const [editingSub, setEditingSub] = useState<{ category: string; name: string } | null>(null)
  const [subDraft, setSubDraft] = useState('')

  const toggle = (category: string) =>
    setExpanded((current) => ({ ...current, [category]: !current[category] }))

  // JSON, not a joined string: a name may contain any character, so no separator is safe.
  const subKey = (category: string, sub: string) => JSON.stringify([category, sub])
  const toggleSub = (category: string, sub: string) =>
    setExpandedSubs((current) => {
      const key = subKey(category, sub)
      return { ...current, [key]: !current[key] }
    })

  const submitCategory = async () => {
    const name = newCategory.trim()
    if (!name) return
    const result = await addNode({ category: name })
    if (result.ok) {
      setNewCategory('')
      setAddingCategory(false)
    }
  }

  const submitSub = async (category: string) => {
    const name = newSub.trim()
    if (!name) return
    const result = await addNode({ category, sub_category: name })
    if (result.ok) {
      setNewSub('')
      setAddingSubFor(null)
      setExpanded((current) => ({ ...current, [category]: true }))
    }
  }

  const submitRenameCategory = async (oldName: string) => {
    const name = categoryDraft.trim()
    if (!name || name === oldName) {
      setEditingCategory(null)
      return
    }
    const result = await renameNode({ category: name, old_category: oldName })
    if (result.ok) setEditingCategory(null)
  }

  const submitRenameSub = async (category: string, oldName: string) => {
    const name = subDraft.trim()
    if (!name || name === oldName) {
      setEditingSub(null)
      return
    }
    const result = await renameNode({
      category,
      old_category: category,
      sub_category: name,
      old_sub_category: oldName,
    })
    if (result.ok) setEditingSub(null)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-border p-6 pr-14">
        <div className="space-y-1">
          {/* Every tab's drawer is opened by its "Categories" button. The skill drawer is named "Skill categories" (QF1); the others say whose categories they are. */}
          <SheetTitle className="text-xl font-medium text-foreground">
            {config.id === 'skill' ? 'Skill categories' : `Categories for ${config.plural.toLowerCase()}`}
          </SheetTitle>
          <p className="text-sm text-muted-foreground">
            {hasThirdLevelItems
              ? `Organise ${config.plural.toLowerCase()} into categories and sub-categories. Open the arrow beside a sub-category to see the third level under it.`
              : hasSubLevel
                ? `Organise ${config.plural.toLowerCase()} into categories and sub-categories.`
                : `Organise ${config.plural.toLowerCase()} into ${config.categoryLabel.toLowerCase()} groups.`}
          </p>
        </div>
        <Button
          onClick={() => {
            clearMessages()
            setAddingCategory(true)
          }}
          className="h-9 shrink-0 gap-2"
        >
          <FolderPlus className="w-4 h-4" /> Add category
        </Button>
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
          <button type="button" onClick={clearMessages} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto g2g-scrollbar p-6 space-y-3">
        {addingCategory && (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/30 p-3">
            <Input
              autoFocus
              value={newCategory}
              onChange={(event) => setNewCategory(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitCategory()
                if (event.key === 'Escape') setAddingCategory(false)
              }}
              placeholder={`New ${config.categoryLabel.toLowerCase()} name`}
              className="h-9 bg-background"
            />
            <Button onClick={submitCategory} disabled={saving || !newCategory.trim()} className="h-9 px-4">
              Add
            </Button>
            <Button variant="outline" onClick={() => setAddingCategory(false)} className="h-9 px-3" aria-label="Cancel adding a category">
              <X className="w-4 h-4" />
            </Button>
          </div>
        )}

        {/* A skill library whose rows carry no third level of their own: say so once, so an empty level 3 is not mistaken for a missing feature. */}
        {!loading && !error && config.id === 'skill' && hasSubLevel && (tree?.categories.length ?? 0) > 0 && !hasThirdLevelItems && (
          <p className="text-xs text-muted-foreground">
            These {config.plural.toLowerCase()} have two levels. A third level shows here when {config.plural.toLowerCase()} carry their own third category.
          </p>
        )}

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((index) => (
              <Skeleton key={index} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : error ? (
          <ErrorState title="Couldn’t load the categories" description={error} retry={retry} />
        ) : (tree?.categories.length ?? 0) === 0 ? (
          <EmptyState
            title="No categories yet"
            description={`Add a ${config.categoryLabel.toLowerCase()} to start organising this library.`}
          />
        ) : (
          tree!.categories.map((node) => {
            const isOpen = expanded[node.category] ?? false
            const isEditing = editingCategory === node.category

            return (
              <div key={node.category} className="rounded-xl border border-border bg-card">
                <div className="flex items-center gap-2 p-3">
                  {hasSubLevel ? (
                    <button
                      type="button"
                      onClick={() => toggle(node.category)}
                      className={CHEVRON_BUTTON}
                      aria-label={isOpen ? `Collapse ${node.category}` : `Expand ${node.category}`}
                      aria-expanded={isOpen}
                    >
                      {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  ) : (
                    <span className="size-6 shrink-0" />
                  )}

                  {isEditing ? (
                    <>
                      <Input
                        autoFocus
                        value={categoryDraft}
                        onChange={(event) => setCategoryDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') submitRenameCategory(node.category)
                          if (event.key === 'Escape') setEditingCategory(null)
                        }}
                        className="h-9 bg-background"
                      />
                      <Button
                        onClick={() => submitRenameCategory(node.category)}
                        disabled={saving}
                        className="h-9 px-3"
                        aria-label="Save"
                      >
                        <Check className="w-4 h-4" />
                      </Button>
                      <Button variant="outline" onClick={() => setEditingCategory(null)} className="h-9 px-3" aria-label="Cancel">
                        <X className="w-4 h-4" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{node.category}</p>
                        <p className="text-xs text-muted-foreground">
                          {node.total} {node.total === 1 ? config.singular.toLowerCase() : config.plural.toLowerCase()}
                          {hasSubLevel && node.sub_categories.length > 0
                            ? ` · ${node.sub_categories.length} sub-categories`
                            : ''}
                        </p>
                      </div>

                      {hasSubLevel && (
                        <button
                          type="button"
                          onClick={() => {
                            clearMessages()
                            setNewSub('')
                            setAddingSubFor(node.category)
                            setExpanded((current) => ({ ...current, [node.category]: true }))
                          }}
                          className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                          title="Add sub-category"
                          aria-label={`Add a sub-category to ${node.category}`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          clearMessages()
                          setCategoryDraft(node.category)
                          setEditingCategory(node.category)
                        }}
                        className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                        title="Rename"
                        aria-label={`Rename ${node.category}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          clearMessages()
                          if (node.total > 0 || (await confirm(removeSkillCategoryQuestion(node.category)))) deleteNode(node.category)
                        }}
                        disabled={saving}
                        aria-label={`Remove ${node.category}`}
                        className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                        title={
                          node.total > 0
                            ? 'Only an empty category can be removed'
                            : 'Remove this empty category'
                        }
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>

                {hasSubLevel && isOpen && (
                  <div className="space-y-1.5 border-t border-border px-3 py-3 pl-9">
                    {addingSubFor === node.category && (
                      <div className="flex items-center gap-2">
                        <Input
                          autoFocus
                          value={newSub}
                          onChange={(event) => setNewSub(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') submitSub(node.category)
                            if (event.key === 'Escape') setAddingSubFor(null)
                          }}
                          placeholder="New sub-category name"
                          className="h-8 bg-background text-sm"
                        />
                        <Button onClick={() => submitSub(node.category)} disabled={saving || !newSub.trim()} className="h-8 px-3 text-xs">
                          Add
                        </Button>
                        <Button variant="outline" onClick={() => setAddingSubFor(null)} className="h-8 px-2" aria-label="Cancel adding a sub-category">
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}

                    {hasMicroLevel && node.sub_categories.some((sub) => (sub.micro_categories?.length ?? 0) > 0) && (
                      <p className="text-xs text-muted-foreground">
                        The third level is set on each skill, so it is shown here but changed by editing the skill.
                      </p>
                    )}
                    {node.sub_categories.length === 0 && addingSubFor !== node.category ? (
                      <p className="text-xs text-muted-foreground">No sub-categories yet.</p>
                    ) : (
                      node.sub_categories.map((sub) => {
                        const editing = editingSub?.category === node.category && editingSub.name === sub.name
                        // Only a library that sends a third level has anything at level 3; an older backend omits the flag and the field.
                        const thirdLevel = hasMicroLevel ? (sub.micro_categories ?? []) : []
                        const subOpen = expandedSubs[subKey(node.category, sub.name)] ?? false

                        return editing ? (
                          <div key={sub.name} className="flex items-center gap-2">
                            <Input
                              autoFocus
                              value={subDraft}
                              onChange={(event) => setSubDraft(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') submitRenameSub(node.category, sub.name)
                                if (event.key === 'Escape') setEditingSub(null)
                              }}
                              className="h-8 bg-background text-sm"
                            />
                            <Button
                              onClick={() => submitRenameSub(node.category, sub.name)}
                              disabled={saving}
                              className="h-8 px-2"
                              aria-label="Save"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="outline" onClick={() => setEditingSub(null)} className="h-8 px-2" aria-label="Cancel">
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <div key={sub.name} className="space-y-1">
                            <div className="group flex items-center gap-2 rounded-lg bg-muted/40 px-3 py-2">
                              {thirdLevel.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => toggleSub(node.category, sub.name)}
                                  className={CHEVRON_BUTTON}
                                  aria-label={`${subOpen ? 'Hide' : 'Show'} ${thirdLevel.length} ${thirdLevel.length === 1 ? 'micro category' : 'micro categories'} under ${sub.name}`}
                                  aria-expanded={subOpen}
                                >
                                  {subOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                                </button>
                              ) : (
                                // No third level here: keep the arrow's width so every sub-category name lines up.
                                <span className="size-6 shrink-0" aria-hidden="true" />
                              )}
                              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{sub.name}</span>
                              <span className="shrink-0 text-xs text-muted-foreground">{sub.total}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  clearMessages()
                                  setSubDraft(sub.name)
                                  setEditingSub({ category: node.category, name: sub.name })
                                }}
                                className="shrink-0 rounded p-1.5 text-muted-foreground transition-opacity hover:text-foreground"
                                title="Rename"
                                aria-label={`Rename ${sub.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  clearMessages()
                                  if (sub.total > 0 || (await confirm(removeSkillCategoryQuestion(sub.name, node.category)))) deleteNode(node.category, sub.name)
                                }}
                                disabled={saving}
                                aria-label={`Remove ${sub.name}`}
                                className="shrink-0 rounded p-1.5 text-muted-foreground transition-opacity hover:text-destructive disabled:opacity-40"
                                title={sub.total > 0 ? 'Only an empty sub-category can be removed' : 'Remove'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {/* QF5: the third level, read-only, closed until its arrow is used. A level that only repeats its parent is already left out by the server. */}
                            {subOpen && thirdLevel.length > 0 && (
                              <ul className="ml-6 space-y-0.5 border-l border-border pl-3" aria-label={`Third level under ${sub.name}`}>
                                {thirdLevel.map((micro) => (
                                  <li key={micro.name} className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground">
                                    <span className="min-w-0 flex-1 truncate">{micro.name}</span>
                                    <span className="shrink-0">{micro.total}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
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

        {/* The job role taxonomy is read alongside the responsibility ladder -
            a role's category says what it does, its level says how much it owns. */}
        {config.id === 'jobrole' && (
          <section className="space-y-3 border-t border-border pt-5">
            <div>
              <h4 className="text-sm font-medium text-foreground">Level of responsibility</h4>
              <p className="text-xs text-muted-foreground">
                The responsibility ladder job levels are graded against. Maintained centrally.
              </p>
            </div>
            <LevelsOfResponsibility />
          </section>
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
