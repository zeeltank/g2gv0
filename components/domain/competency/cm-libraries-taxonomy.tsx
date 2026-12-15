'use client'

import { useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useLibraryMeta } from '@/hooks/use-competency-libraries'
import type { LibraryTabId } from '@/services/competency'

import { LIBRARY_TABS, tabConfig } from './libraries/library-config'
import { LibraryTab } from './libraries/library-tab'

/**
 * Roles, Tasks & Skills (menu 223; it was "Capability", and before that "Libraries & Taxonomy").
 *
 * The source libraries the competency model is built from - Skill, Job Role,
 * Job Role Task, Knowledge, Ability, Attitude, Behaviour and Invisible (shown to
 * people as "Thinking tools": mental models, frameworks and matrices) - behind
 * one tab strip, each with its own category editor. Skill, Knowledge, Ability,
 * Behaviour and Attitude are the five kinds of requirement (KASBA in the code).
 *
 * The Skill tab's form is a name, a category and a description (FO5, DEC1). The
 * competency-type columns it used to offer are hidden, never deleted, and the
 * form never sends them, so a save cannot blank them - see `formFieldsOf` in
 * libraries/library-config.ts. The Competency Library borrows only this tab's
 * category editor.
 */
export function CmLibrariesTaxonomy() {
  const [activeTab, setActiveTab] = useState<LibraryTabId>('jobrole')
  const { meta, loading: metaLoading } = useLibraryMeta()

  const config = tabConfig(activeTab)

  return (
    <div className="g2g-scrollbar flex h-full flex-col gap-6 overflow-y-auto p-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-medium text-foreground">Roles, Tasks &amp; Skills</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Keep the job roles and their tasks, and the knowledge, abilities, skills, behaviours and attitudes that competencies are built from.
          </p>
        </div>
      </div>

      <>
      {/* Tab strip */}
      <div
        className="g2g-scrollbar -mx-1 flex gap-1 overflow-x-auto border-b border-border px-1"
        role="tablist"
        aria-label="Kinds of items"
      >
        {LIBRARY_TABS.map((tab) => {
          const isActive = tab.id === activeTab
          const count = meta.counts?.[tab.id]

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                '-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors',
                isActive
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              <tab.icon aria-hidden="true" className="h-4 w-4" />
              {tab.label}
              {metaLoading ? (
                <Skeleton className="h-4 w-8 rounded-full" />
              ) : count !== undefined ? (
                <span className="text-xs tabular-nums text-muted-foreground">{count.toLocaleString()}</span>
              ) : null}
            </button>
          )
        })}
      </div>

      <p className="-mt-3 text-sm text-muted-foreground">{config.description}</p>

      {/* Only the active tab is mounted, so switching tabs never leaves eight
          list requests in flight. */}
      <LibraryTab key={activeTab} config={config} meta={meta} active />
      </>
    </div>
  )
}
