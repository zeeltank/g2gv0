'use client'

import { useMemo } from 'react'

import { SearchableSelect } from '@/components/ui/searchable-select'
import type { WhereChoice } from '@/lib/process/catalog'
import type { Catalog, ScopeType } from '@/lib/process/types'
import { TEXT_DANGER } from '../tone'
import { ChoiceChips } from './choice-chips'

const KINDS: ReadonlyArray<{ value: ScopeType; label: string }> = [
  { value: 'organization', label: 'Whole organisation' },
  { value: 'module', label: 'One module' },
  { value: 'department', label: 'One department' },
]

/**
 * Where a new process belongs: the whole organisation, one module (and, if the module has parts, one of them) or one department.
 *
 * The choice narrows as it goes: pick "One module" and the module list appears, pick a module and its parts appear. A module the person may not add to is listed but cannot
 * be chosen, and says why, so the list is the whole truth about the product rather than whatever happens to be allowed. A screen that is itself pinned to a module or a
 * department passes `locked`, and there is nothing left to choose.
 */
export function WhereField({ catalog, choice, onChange, locked, error }: { catalog: Catalog; choice: WhereChoice; onChange: (next: WhereChoice) => void; locked: string | null; error?: string }) {
  const moduleOptions = useMemo(
    () => catalog.modules.map((module) => ({ value: module.key, label: module.can.add ? module.label : `${module.label} (you cannot add here)`, hint: module.can.add ? null : 'No right to add' })),
    [catalog.modules],
  )
  const chosen = catalog.modules.find((candidate) => candidate.key === choice.moduleKey) ?? null
  const partOptions = useMemo(
    () => [{ value: '', label: chosen ? `Any part of ${chosen.label}` : 'Any part' }, ...(chosen?.submodules ?? []).map((sub) => ({ value: sub.key, label: sub.label }))],
    [chosen],
  )
  const departmentOptions = useMemo(() => catalog.departments.map((department) => ({ value: String(department.id), label: department.name })), [catalog.departments])

  // Nothing to choose, so nothing that looks like something to choose: a boxed, tinted line is what a field looks like, and a person tries to click it. It is said as text.
  if (locked) {
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-medium text-foreground">Where it belongs</p>
        <p className="break-words text-sm text-muted-foreground">{locked}</p>
      </div>
    )
  }

  const allowed = (value: ScopeType) =>
    value === 'module' ? catalog.modules.some((candidate) => candidate.can.add) : value === 'department' ? catalog.departments.length > 0 && catalog.department_can.add : catalog.organization_can.add

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <ChoiceChips
        legend="Where it belongs"
        name="where-kind"
        options={KINDS.map((kind) => ({ ...kind, disabled: !allowed(kind.value) }))}
        value={choice.kind}
        onChange={(kind) => onChange({ ...choice, kind })}
      />

      {choice.kind === 'module' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <SearchableSelect
            aria-label="Module"
            placeholder="Choose a module"
            searchPlaceholder="Search modules"
            options={moduleOptions}
            value={choice.moduleKey}
            onChange={(key) => {
              if (catalog.modules.find((candidate) => candidate.key === key)?.can.add === false) return
              onChange({ ...choice, moduleKey: key, submoduleKey: '' })
            }}
          />
          {chosen && chosen.submodules.length > 0 ? (
            <SearchableSelect aria-label="Part of the module" placeholder="Any part" searchPlaceholder="Search parts" options={partOptions} value={choice.submoduleKey} onChange={(key) => onChange({ ...choice, submoduleKey: key })} />
          ) : null}
        </div>
      ) : null}

      {choice.kind === 'department' ? (
        <SearchableSelect
          aria-label="Department"
          placeholder="Choose a department"
          searchPlaceholder="Search departments"
          options={departmentOptions}
          value={choice.departmentId ? String(choice.departmentId) : ''}
          onChange={(id) => onChange({ ...choice, departmentId: id ? Number(id) : null })}
        />
      ) : null}

      {error ? (
        <p role="alert" className={`text-xs ${TEXT_DANGER}`}>
          {error}
        </p>
      ) : null}
    </div>
  )
}
