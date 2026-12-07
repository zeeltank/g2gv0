'use client'

/**
 * The library detail popup — what opens when a tile is clicked, on every tab.
 *
 * Shape of the previous app's popup, kept because it works: an identity header
 * (name, category, the actions that apply to this row), a grid of navigation
 * cards, and a panel showing whichever card is selected.
 *
 * Two deliberate departures:
 *
 * 1. The card set is derived from the row's own type. Skills have proficiency
 *    levels and applications; a knowledge item does not, and showing it an
 *    empty "Proficiency Level" card teaches people the screen is broken.
 *
 * 2. The Knowledge, Ability, Attitude and Behaviour cards actually load. In the old app the popup declared state for
 *    jobroleData / proficiencyLevel / abilityLevel and never fetched any of
 *    it, so those panels were permanently empty. They are answered here by the
 *    usage endpoint, which walks s_skill_knowledge_ability back to the skills
 *    that reference the item.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Workflow,
  Shield,
  FileText,
  Gauge,
  Activity,
  BookOpen,
  Briefcase,
  ChevronDown,
  Info,
  Layers,
  Pencil,
  Sparkles,
  Target,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { isLaravelContextReady } from '@/lib/laravel-context'
import { useLaravelContext } from '@/hooks/use-agentic'
import { skillDetailService } from '@/services/competency/skill-detail'
import { competencyLibrariesService } from '@/services/competency/libraries'
import type {
  ClassificationItem,
  KasaUsage,
  ProficiencyGroup,
  SkillDetailResponse,
} from '@/services/competency/skill-detail'
import type {
  JobroleDetail,
  JobroleTaskLink,
  JobroleSkillLink,
  MappedAttribute,
  KasaTabId,
} from '@/services/competency/libraries'
import type { LibraryRow } from '@/services/competency/libraries'
import type { LibraryTabConfig } from './library-config'
import { CourseBuilderPanel } from './course-builder-panel'
import { TaskExecutionPanel } from './task-execution-panel'
import { EsoPanel } from './eso-panel'

interface LibraryDetailModalProps {
  config: LibraryTabConfig
  row: LibraryRow
  /** Which card to land on — set by the tile actions. */
  initialSection?: string
  onEdit: () => void
  onDelete: () => void
  onClose: () => void
}

interface CardDef {
  id: string
  label: string
  icon: typeof Info
  /** Shown on the card so it is not just a title. */
  hint: string
}

/** The five KASBA kinds. Skill has its own richer card set (handled first, above); the other four share one shape, so they share one card set. */
const KASA_IDS = ['knowledge', 'ability', 'skill', 'attitude', 'behaviour'] as const

function cardsFor(config: LibraryTabConfig): CardDef[] {
  const noun = config.singular

  if (config.id === 'skill') {
    return [
      { id: 'details', label: `${noun} Details`, icon: Info, hint: 'Every recorded field' },
      { id: 'jobroles', label: `${noun} Job Role`, icon: Briefcase, hint: 'Roles that need it' },
      { id: 'levels', label: `${noun} Proficiency Level`, icon: Layers, hint: 'Levels it is rated on' },
      { id: 'knowledge', label: `${noun} Knowledge`, icon: BookOpen, hint: 'What to know, by level' },
      { id: 'ability', label: `${noun} Ability`, icon: Wrench, hint: 'What to do, by level' },
      { id: 'application', label: `${noun} Application`, icon: Target, hint: 'Where it is applied' },
      { id: 'attitude', label: `${noun} Attitude`, icon: Sparkles, hint: 'Mindsets it calls for' },
      { id: 'behaviour', label: `${noun} Behaviour`, icon: Activity, hint: 'Observable behaviours' },
    ]
  }

  if ((KASA_IDS as readonly string[]).includes(config.id)) {
    return [
      { id: 'details', label: `${noun} Details`, icon: Info, hint: 'Every recorded field' },
      { id: 'skills', label: `${noun} Skills`, icon: Zap, hint: 'Skills that reference it' },
      { id: 'jobroles', label: `${noun} Job Role`, icon: Briefcase, hint: 'Roles that inherit it' },
      { id: 'levels', label: `${noun} Level`, icon: Layers, hint: 'Levels it appears at' },
    ]
  }

  // ESO. A job role task had exactly one card - the fields it was typed with -
  // and nothing about HOW the work is actually done. This is where that lives.
  if (config.id === 'jobrole-task') {
    // §6.3 of the ESO document: Overview · Execution · Governance · Evidence.
    // "Details" is this codebase's name for Overview.
    return [
      { id: 'details', label: `${noun} Details`, icon: Info, hint: 'Every recorded field' },
      { id: 'execution', label: 'Execution Model', icon: Gauge, hint: 'Human, hybrid or automatable' },
      { id: 'governance', label: 'Governance', icon: Shield, hint: 'Controls, and what must never happen' },
      { id: 'evidence', label: 'Evidence', icon: FileText, hint: 'What doing this proves' },
    ]
  }

  // Job Role — the three sections the old frontend showed in its popup.
  if (config.id === 'jobrole') {
    return [
      { id: 'details', label: `${noun} Details`, icon: Info, hint: 'Every recorded field' },
      { id: 'cwf', label: 'Work Functions & Tasks', icon: Gauge, hint: 'Critical work functions and key tasks' },
      { id: 'skills', label: 'Competency', icon: Zap, hint: 'Technical, functional and soft skills' },
      { id: 'competencies', label: 'KASBA Attributes', icon: Layers, hint: 'Knowledge, ability, behaviour, attitude. Skills are on the Competency card.' },
    ]
  }

  return [{ id: 'details', label: `${noun} Details`, icon: Info, hint: 'Every recorded field' }]
}

export function LibraryDetailModal({
  config,
  row,
  initialSection,
  onEdit,
  onDelete,
  onClose,
}: LibraryDetailModalProps) {
  const resolveContext = useLaravelContext()

  const cards = useMemo(() => cardsFor(config), [config])
  const isSkill = config.id === 'skill'
  const isKasa = (KASA_IDS as readonly string[]).includes(config.id)
  const isJobrole = config.id === 'jobrole'

  const [active, setActive] = useState(
    initialSection && cards.some((card) => card.id === initialSection) ? initialSection : 'details',
  )
  const [skill, setSkill] = useState<SkillDetailResponse | null>(null)
  const [usage, setUsage] = useState<KasaUsage | null>(null)
  const [jobroleDetail, setJobroleDetail] = useState<JobroleDetail | null>(null)
  const [loading, setLoading] = useState(isSkill || isKasa || isJobrole)
  const [error, setError] = useState<string | null>(null)

  const rowId = Number(row.id)
  const title = String(row[config.titleKey] ?? '').trim() || config.singular

  const load = useCallback(async () => {
    const context = resolveContext()
    if (!isLaravelContextReady(context)) return
    if (!isSkill && !isKasa && !isJobrole) return

    setLoading(true)
    setError(null)

    try {
      if (isSkill) {
        setSkill(await skillDetailService.get(context, rowId))
      } else if (isJobrole) {
        const response = await competencyLibrariesService.get<JobroleDetail>(context, 'jobrole', rowId)
        setJobroleDetail(response.data)
      } else {
        const response = await skillDetailService.kasaUsage(context, config.id, rowId)
        setUsage(response.data)
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load the details.')
    } finally {
      setLoading(false)
    }
  }, [resolveContext, rowId, config.id, isSkill, isKasa, isJobrole])

  useEffect(() => {
    queueMicrotask(() => {
      load()
    })
  }, [load])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return

      /*
       * ESCAPE BELONGS TO THE INNERMOST THING THAT IS OPEN.
       *
       * The house Select portals its listbox to document.body and preventDefaults
       * Escape without stopping propagation, so this window listener also fired —
       * dismissing the dropdown AND closing the whole modal, discarding whatever
       * the user had typed. `components/ui/*` is not ours to edit, so the check
       * lives here: if any listbox is open, Escape is meant for it.
       */
      if (document.querySelector('[role="listbox"]')) return

      onClose()
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // The row from the list already carries the columns; the detail fetch only
  // adds relations. So Details renders immediately, without waiting.
  const record = (skill?.editData ?? usage?.item ?? row) as LibraryRow

  const category = String(record[config.categoryKey ?? 'category'] ?? '').trim()
  const subCategory = String(record[config.subCategoryKey ?? 'sub_category'] ?? '').trim()

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/50 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        {/* Identity header */}
        <div className="relative shrink-0 overflow-hidden border-b border-border bg-gradient-to-r from-primary/12 via-primary/5 to-transparent p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary ring-1 ring-inset ring-primary/20">
                <config.icon className="h-6 w-6" />
              </span>

              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                  {config.singular} Name
                </p>
                <h2 className="mt-0.5 break-words text-xl font-bold leading-tight text-foreground">{title}</h2>

                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                  {category && (
                    <span className="text-muted-foreground">
                      <span className="font-semibold text-foreground">Category:</span> {category}
                    </span>
                  )}
                  {subCategory && (
                    <span className="text-muted-foreground">
                      <span className="font-semibold text-foreground">Sub Category:</span> {subCategory}
                    </span>
                  )}
                  {typeof record.department === 'string' && record.department && (
                    <span className="text-muted-foreground">
                      <span className="font-semibold text-foreground">Department:</span> {record.department}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="h-9 gap-2 rounded-lg font-semibold">
                    Actions <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onSelect={onEdit}>
                    <Pencil className="mr-2 h-4 w-4" />
                    Edit {config.singular}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Delete {config.singular}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* §6.3: "Generate ESO with AI action next to Build Course".
                  It opens Governance rather than firing straight away — that
                  panel owns the generate action and, more importantly, shows
                  whether this task already has an execution model. A button
                  that spends money on the first click, with no view of what is
                  already there, is how duplicates and surprise bills happen. */}
              {config.id === 'jobrole-task' && (
                <Button
                  variant="outline"
                  onClick={() => setActive('governance')}
                  className={cn(
                    'h-9 gap-2 rounded-lg font-bold',
                    active === 'governance' && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                  )}
                >
                  <Workflow className="h-4 w-4" /> Generate ESO
                </Button>
              )}

              <Button
                onClick={() => setActive('course')}
                className={cn(
                  'h-9 gap-2 rounded-lg font-bold',
                  active === 'course' && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                )}
              >
                <Sparkles className="h-4 w-4" /> Build Course
              </Button>

              <Button variant="outline" onClick={onClose} aria-label="Close" className="h-9 w-9 rounded-lg p-0">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Navigation cards */}
        <div className="g2g-scrollbar flex-1 overflow-y-auto">
          <div className="grid grid-cols-2 gap-3 border-b border-border p-5 sm:grid-cols-3 lg:grid-cols-4">
            {cards.map((card) => {
              const selected = active === card.id

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setActive(card.id)}
                  aria-pressed={selected}
                  className={cn(
                    'group relative overflow-hidden rounded-2xl border p-3.5 text-left transition-all duration-200',
                    selected
                      ? 'border-primary bg-primary/10 shadow-[0_8px_24px_-12px_hsl(var(--primary)/0.6)]'
                      : 'border-border bg-card/60 hover:-translate-y-0.5 hover:border-primary/40 hover:bg-accent/40',
                  )}
                >
                  <span className="flex flex-col gap-1.5">
                    <card.icon className={cn('h-5 w-5', selected ? 'text-primary' : 'text-muted-foreground')} />
                    <span className={cn('text-sm font-bold leading-tight', selected ? 'text-primary' : 'text-foreground')}>
                      {card.label}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{card.hint}</span>
                  </span>
                </button>
              )
            })}
          </div>

          {/* Selected panel */}
          <div className="p-5">
            {error && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-sm font-semibold text-destructive">{error}</p>
                <Button variant="outline" onClick={load} className="h-8 rounded-lg text-xs font-semibold">
                  Retry
                </Button>
              </div>
            )}

            {active === 'course' ? (
              <CourseBuilderPanel data={skill} title={title} record={record} />
            ) : active === 'details' ? (
              <DetailsPanel config={config} record={record} />
            ) : active === 'governance' || active === 'evidence' ? (
              <EsoPanel taskId={rowId} section={active as 'governance' | 'evidence'} />
            ) : active === 'execution' ? (
              /* Above the loading branch on purpose: this panel loads its own
                 data, and the modal's `loading` flag only tracks the skill and
                 KASBA fetches, which never run for a job role task. */
              <TaskExecutionPanel
                taskId={rowId}
                jobrole={String(record.jobrole ?? '').trim() || null}
              />
            ) : loading ? (
              <div className="space-y-3">
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-40 w-full rounded-xl" />
              </div>
            ) : isJobrole ? (
              <JobrolePanels active={active} detail={jobroleDetail} />
            ) : isSkill ? (
              <SkillPanels active={active} data={skill} />
            ) : (
              <KasaPanels active={active} usage={usage} noun={config.singular} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Details — every recorded field
 * ------------------------------------------------------------------ */

/** Columns that carry no meaning for a reader. */
const HIDDEN_KEYS = new Set([
  'id',
  'sub_institute_id',
  'created_by',
  'updated_by',
  'deleted_by',
  'deleted_at',
  'syear',
  'department_id',
])

function DetailsPanel({ config, record }: { config: LibraryTabConfig; record: LibraryRow }) {
  // Configured fields first and in order, then anything else the row carries,
  // so a column added server-side still shows up instead of vanishing.
  const configured = config.fields
    .map((field) => ({ key: field.key, label: field.label }))
    .filter(({ key }) => hasValue(record[key]))

  const seen = new Set(configured.map((field) => field.key))

  const extra = Object.keys(record)
    .filter((key) => !seen.has(key) && !HIDDEN_KEYS.has(key) && hasValue(record[key]))
    .map((key) => ({ key, label: humanise(key) }))

  const all = [...configured, ...extra]

  if (all.length === 0) {
    return <Empty message="Nothing has been recorded for this entry yet." />
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {all.map(({ key, label }) => (
        <div key={key} className="rounded-xl border border-border bg-card/40 p-3.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
          <div className="mt-1.5 text-sm leading-relaxed text-foreground">
            <FieldValue value={record[key]} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** JSON-encoded list columns are common here, so they render as lists. */
function FieldValue({ value }: { value: unknown }) {
  const list = asList(value)

  if (list) {
    return (
      <ul className="space-y-0.5">
        {list.map((entry, index) => (
          <li key={index} className="flex gap-2">
            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" />
            <span>{entry}</span>
          </li>
        ))}
      </ul>
    )
  }

  const text = String(value)

  if (/^https?:\/\//i.test(text)) {
    return (
      <a
        href={text}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all text-primary underline-offset-2 hover:underline"
      >
        {text}
      </a>
    )
  }

  return <span className="whitespace-pre-wrap">{text}</span>
}

/* ------------------------------------------------------------------ *
 * Job role panels — CWF/Tasks, Skills, Competencies (KASBA)
 * Mirrors the three sections the old frontend showed in JobDescriptionModal.
 * ------------------------------------------------------------------ */

function JobrolePanels({ active, detail }: { active: string; detail: JobroleDetail | null }) {
  if (active === 'cwf') {
    const tasks = detail?.tasks ?? []
    if (tasks.length === 0) return <Empty message="No critical work functions or tasks have been mapped to this role yet." />

    // Group by critical_work_function
    const grouped = tasks.reduce<Record<string, JobroleTaskLink[]>>((acc, t) => {
      const fn = t.critical_work_function?.trim() || 'General Tasks'
      if (!acc[fn]) acc[fn] = []
      acc[fn].push(t)
      return acc
    }, {})

    return (
      <div className="space-y-5">
        {Object.entries(grouped).map(([fn, fnTasks]) => (
          <div key={fn} className="overflow-hidden rounded-xl border border-border">
            <div className="border-b border-border bg-primary/[0.08] px-4 py-3">
              <h3 className="text-sm font-bold text-foreground">{fn}</h3>
            </div>
            <ul className="divide-y divide-border">
              {fnTasks.map((t) => (
                <li key={t.id} className="flex items-start gap-3 px-4 py-3">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                  <div className="min-w-0">
                    <p className="text-sm text-foreground">{t.task}</p>
                    {(t.task_type || t.task_category) && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {[t.task_type, t.task_category].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    )
  }

  if (active === 'skills') {
    const skills = detail?.skills ?? []
    if (skills.length === 0) return <Empty message="No competencies (skills) have been mapped to this role yet." />

    // Group by type (Technical Skills / Functional Skills / Generic / etc.)
    const grouped = skills.reduce<Record<string, JobroleSkillLink[]>>((acc, s) => {
      const cat = s.type?.trim() || 'Other Skills'
      if (!acc[cat]) acc[cat] = []
      acc[cat].push(s)
      return acc
    }, {})

    return (
      <div className="space-y-6">
        {Object.entries(grouped).map(([cat, catSkills]) => (
          <div key={cat}>
            <h3 className="mb-3 text-base font-bold text-primary">{cat}</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {catSkills.map((s) => (
                <div key={s.id} className="rounded-xl border border-border bg-card/40 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-foreground">{s.skill}</p>
                    {s.proficiency_level && (
                      <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                        Level {s.proficiency_level}
                      </span>
                    )}
                  </div>
                  {s.proficiency_description && (
                    <p className="mt-1.5 text-xs text-muted-foreground">{s.proficiency_description}</p>
                  )}
                  {s.kasa && (
                    <div className="mt-4 space-y-3 border-t border-border/50 pt-3">
                      {(['knowledge', 'ability', 'skill', 'attitude', 'behaviour'] as const).map((k) => {
                        const items = s.kasa?.[k] as unknown as MappedAttribute[]
                        if (!items || items.length === 0) return null
                        return (
                          <div key={k} className="mt-3">
                            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                              {k}
                            </p>
                            <ul className="flex flex-col gap-2">
                              {items.map((item) => (
                                <li key={item.id} className="flex items-start gap-3 rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5">
                                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                                    {k === 'knowledge' ? (
                                      <BookOpen className="size-4" />
                                    ) : k === 'ability' ? (
                                      <Wrench className="size-4" />
                                    ) : k === 'attitude' ? (
                                      <Sparkles className="size-4" />
                                    ) : (
                                      <Target className="size-4" />
                                    )}
                                  </span>
                                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="text-sm font-medium text-foreground">{item.title}</span>
                                    {(item.category || item.sub_category) && (
                                      <span className="text-xs text-muted-foreground">
                                        {[item.category, item.sub_category].filter(Boolean).join(' · ')}
                                      </span>
                                    )}
                                    {item.description && (
                                      <span className="mt-1 text-xs text-muted-foreground">{item.description}</span>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    )
  }

  if (active === 'competencies') {
    const kasa = detail?.kasa as Record<KasaTabId, MappedAttribute[]> | null | undefined
    const sections: { key: KasaTabId; label: string }[] = [
      { key: 'knowledge', label: 'Knowledge' },
      { key: 'ability', label: 'Ability' },
      { key: 'attitude', label: 'Attitude' },
      { key: 'behaviour', label: 'Behaviour' },
    ]

    const hasAny = kasa && sections.some(({ key }) => (kasa[key]?.length ?? 0) > 0)
    if (!hasAny) return <Empty message="No KASBA items (knowledge, ability, behaviour, attitude) have been mapped to this role yet." />

    return (
      <div className="space-y-6">
        {sections.map(({ key, label }) => {
          const items: MappedAttribute[] = kasa?.[key] ?? []
          return (
            <div key={key}>
              <h3 className="mb-3 text-base font-bold text-foreground">{label}</h3>
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No {label.toLowerCase()} items.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {items.map((item) => (
                    <li key={item.id} className="flex items-start gap-3 rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5">
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        {key === 'knowledge' ? (
                          <BookOpen className="size-4" />
                        ) : key === 'ability' ? (
                          <Wrench className="size-4" />
                        ) : key === 'attitude' ? (
                          <Sparkles className="size-4" />
                        ) : (
                          <Target className="size-4" />
                        )}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm font-medium text-foreground">{item.title}</span>
                        {(item.category || item.sub_category) && (
                          <span className="text-xs text-muted-foreground">
                            {[item.category, item.sub_category].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {item.description && (
                          <span className="mt-1 text-xs text-muted-foreground">{item.description}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  return null
}

/* ------------------------------------------------------------------ *
 * Skill panels
 * ------------------------------------------------------------------ */

function SkillPanels({ active, data }: { active: string; data: SkillDetailResponse | null }) {
  if (active === 'jobroles') {
    return <JobRoleList roles={data?.userJobroleData ?? []} />
  }

  if (active === 'levels') {
    const levels = data?.userproficiency_levelData ?? []

    if (levels.length === 0) return <Empty message="No proficiency levels have been defined." />

    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {levels.map((level) => (
          <div key={level.id} className="rounded-xl border border-border p-4">
            <p className="text-sm font-bold text-foreground">
              {level.proficiency_level ? `Level ${level.proficiency_level}` : 'Unlevelled'}
            </p>
            <dl className="mt-2 space-y-1.5 text-xs">
              <Row label="Description" value={level.description ?? level.proficiency_description} />
              <Row label="Type" value={level.proficiency_type} />
              <Row label="Type description" value={level.type_description} />
              <Row label="Item" value={level.classification_item} />
            </dl>
          </div>
        ))}
      </div>
    )
  }

  if (active === 'attitude' || active === 'behaviour') {
    const items = active === 'attitude' ? data?.userAttitudeData : data?.userBehaviourData
    return <ItemList items={items ?? []} />
  }

  const groups =
    active === 'knowledge'
      ? data?.userViewKnowledge
      : active === 'ability'
        ? data?.userViewAbility
        : data?.userViewApplication

  return <LevelledItems groups={groups ?? []} label={active} />
}

/** Items tabbed by proficiency level — a competency only means something at a level. */
function LevelledItems({ groups, label }: { groups: ProficiencyGroup[]; label: string }) {
  const levels = groups.map((group) => String(group.proficiency_level)).filter(Boolean)
  const [picked, setPicked] = useState<string | null>(null)
  const current = picked && levels.includes(picked) ? picked : (levels[0] ?? null)

  if (levels.length === 0) return <Empty message={`No ${label} items recorded.`} />

  const items = groups.find((group) => String(group.proficiency_level) === current)?.items ?? []
  const descriptor = items.find((item) => item.proficiency_description)?.proficiency_description

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {levels.map((level) => (
          <button
            key={level}
            type="button"
            onClick={() => setPicked(level)}
            aria-pressed={current === level}
            className={cn(
              'rounded-lg border px-4 py-2 text-sm font-bold transition-colors',
              current === level
                ? 'border-primary bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:bg-accent',
            )}
          >
            Level {level}
          </button>
        ))}
      </div>

      {descriptor && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-primary">What this level means</p>
          <p className="mt-1 text-sm font-medium text-foreground">{descriptor}</p>
        </div>
      )}

      <ItemList items={items} />
    </div>
  )
}

function ItemList({ items }: { items: ClassificationItem[] }) {
  if (items.length === 0) return <Empty message="Nothing recorded here." />

  return (
    <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <div key={item.id} className="rounded-xl border border-border bg-card/40 p-3.5">
          <p className="text-sm font-semibold text-foreground">{item.classification_item || 'Untitled'}</p>
          {(item.classification_category || item.classification_sub_category) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {[item.classification_category, item.classification_sub_category].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * KASBA panels — the ones the old popup left empty
 * ------------------------------------------------------------------ */

function KasaPanels({ active, usage, noun }: { active: string; usage: KasaUsage | null; noun: string }) {
  if (active === 'skills') {
    const skills = usage?.skills ?? []

    if (skills.length === 0) {
      return <Empty message={`No skill references this ${noun.toLowerCase()} yet.`} />
    }

    return (
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        {skills.map((entry) => (
          <div key={entry.id} className="rounded-xl border border-border bg-card/40 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-bold text-foreground">{entry.skill_title}</p>
              {entry.proficiency_level && (
                <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                  L{entry.proficiency_level}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {[entry.skill_category, entry.skill_sub_category, entry.skill_department]
                .filter(Boolean)
                .join(' · ') || 'No category recorded'}
            </p>
          </div>
        ))}
      </div>
    )
  }

  if (active === 'jobroles') {
    return <JobRoleList roles={usage?.jobroles ?? []} />
  }

  const levels = usage?.levels ?? []

  if (levels.length === 0) return <Empty message="This entry is not tied to a proficiency level yet." />

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Appears at {levels.length === 1 ? 'one level' : `${levels.length} levels`} across{' '}
        {usage?.skill_count ?? 0} skill{(usage?.skill_count ?? 0) === 1 ? '' : 's'}.
      </p>
      <div className="flex flex-wrap gap-2">
        {levels.map((level) => (
          <span
            key={level}
            className="rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-bold text-primary"
          >
            Level {level}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * Shared
 * ------------------------------------------------------------------ */

function JobRoleList({ roles }: { roles: { id: number; jobrole: string; sector?: string | null; track?: string | null; description?: string | null; jobrole_category?: string | null; proficiency_level: string | null; proficiency_description: string | null }[] }) {
  if (roles.length === 0) return <Empty message="Not mapped to any job role yet." />

  // The same role can appear once per skill, which reads as duplication.
  const unique = Array.from(new Map(roles.map((role) => [`${role.jobrole}|${role.proficiency_level}`, role])).values())

  return (
    <div className="space-y-2">
      {unique.map((role) => (
        <div key={role.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground">{role.jobrole}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {[role.jobrole_category, role.sector, role.track].filter(Boolean).join(' · ') || 'No sector recorded'}
            </p>
            {(role.proficiency_description || role.description) && (
              <p className="mt-1.5 text-sm text-muted-foreground">
                {role.proficiency_description || role.description}
              </p>
            )}
          </div>

          {role.proficiency_level && (
            <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
              Level {role.proficiency_level}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

function Row({ label, value }: { label: string; value: unknown }) {
  if (!hasValue(value)) return null

  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-semibold text-muted-foreground">{label}:</dt>
      <dd className="text-foreground">{String(value)}</dd>
    </div>
  )
}

function Empty({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border p-10 text-center">
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim() !== '' && value.trim() !== 'null'
  if (Array.isArray(value)) return value.length > 0
  return true
}

/** `sop_practice_link` reads better as "Sop practice link" than as a raw key. */
function humanise(key: string): string {
  const spaced = key.replace(/_/g, ' ').trim()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * Several columns hold a JSON array as text. Rendering that raw shows the user
 * `["a","b"]`, so it is unpacked when it parses to a list of scalars.
 */
function asList(value: unknown): string[] | null {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry)).filter((entry) => entry.trim() !== '')
  }

  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed.startsWith('[')) return null

  try {
    const parsed = JSON.parse(trimmed)
    if (!Array.isArray(parsed)) return null

    const entries = parsed
      .map((entry) => (typeof entry === 'object' && entry !== null ? JSON.stringify(entry) : String(entry)))
      .filter((entry) => entry.trim() !== '')

    return entries.length > 0 ? entries : null
  } catch {
    return null
  }
}



