'use client'

import { useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Field, FormErrorSummary, RecordDrawer, splitFieldErrors } from '@/components/shared/scaffolds'
import { PlatformApiError } from '@/lib/platform/client'
import { choiceIsComplete, choiceWords, groupsFor, scopeFields, templatesFor, whereLabel, type WhereChoice } from '@/lib/process/catalog'
import { createGroup, createProcess, fetchProcesses } from '@/lib/process/client'
import { messageOf } from '@/lib/process/errors'
import { plural } from '@/lib/process/labels'
import type { Catalog, CatalogGroup, CreateProcessInput, Page, ProcessDetail, ProcessSummary } from '@/lib/process/types'
import { useSource } from '../people'
import { ChoiceChips } from './choice-chips'
import { GroupField } from './group-field'
import { ImportDialog } from './import-dialog'
import { TemplatePicker } from './template-picker'
import { WhereField } from './where-field'

type From = 'template' | 'blank' | 'import' | 'process'

export interface NewProcessDefaults {
  name?: string
  choice: WhereChoice
  groupKey?: string
  templateKey?: string
}

const FIELDS = ['name', 'scope_type', 'module_key', 'submodule_key', 'department_id', 'group_key', 'from']
const EMPTY_PAGE: Page<ProcessSummary> = { rows: [], total: 0, page: 1, per_page: 0, has_more: false }

/**
 * "New process": four things to say, then one button.
 *
 * A name, where it belongs, a group, and what to start from (a template, a blank process, a pasted list, or a copy of one that exists). The button says what happens next,
 * "Create and edit steps", because the steps are written in the editor it opens; nothing is raised for anyone until the process is published and run. A pinned screen fixes
 * "where it belongs" for the person, and a refusal from the server is placed next to the field it is about.
 */
export function NewProcessSheet({
  open,
  onClose,
  catalog,
  defaults,
  lockedWhere,
  onGroupCreated,
  onCreated,
  importDelayMs,
}: {
  open: boolean
  onClose: () => void
  catalog: Catalog
  defaults: NewProcessDefaults
  /** The place, in words, when this screen is pinned to one (a module tab, a department) and there is nothing to choose. */
  lockedWhere: string | null
  onGroupCreated: (group: CatalogGroup) => void
  onCreated: (created: ProcessDetail) => void
  importDelayMs?: number
}) {
  const [name, setName] = useState(defaults.name ?? '')
  const [choice, setChoice] = useState<WhereChoice>(defaults.choice)
  const [groupKey, setGroupKey] = useState(defaults.groupKey ?? '')
  const [from, setFrom] = useState<From>(defaults.templateKey ? 'template' : 'blank')
  const [templateKey, setTemplateKey] = useState(defaults.templateKey ?? '')
  const [copyId, setCopyId] = useState('')
  const [importText, setImportText] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [serverErrors, setServerErrors] = useState<{ byField: Record<string, string[]>; unplaced: string[] }>({ byField: {}, unplaced: [] })

  const templates = useMemo(() => templatesFor(catalog, choice.kind === 'module' ? choice.moduleKey : '', groupKey), [catalog, choice.kind, choice.moduleKey, groupKey])
  const existing = useSource(from === 'process' ? () => fetchProcesses({ limit: 50 }) : null, EMPTY_PAGE, 'The processes could not be loaded.', 'copy')
  const copyOptions = useMemo(() => existing.value.rows.map((row) => ({ value: String(row.id), label: row.name, hint: whereLabel(row) })), [existing.value.rows])

  const whereOk = choiceIsComplete(choice)
  const nameOk = name.trim() !== ''
  const fromOk = from === 'blank' || (from === 'template' && templateKey !== '') || (from === 'process' && copyId !== '') || (from === 'import' && importText.trim() !== '')
  const problem = {
    name: !nameOk ? 'Give the process a name.' : undefined,
    where: !whereOk ? (choice.kind === 'department' ? 'Choose a department.' : 'Choose a module.') : undefined,
    from: !fromOk ? (from === 'template' ? 'Choose a template.' : from === 'process' ? 'Choose the process to copy.' : 'Paste a list first.') : undefined,
  }

  const submit = async () => {
    setTried(true)
    if (problem.name || problem.where || problem.from) return
    setBusy(true)
    setServerErrors({ byField: {}, unplaced: [] })

    const source: CreateProcessInput['from'] =
      from === 'template' ? { kind: 'template', key: templateKey } : from === 'process' ? { kind: 'process', id: Number(copyId) } : from === 'import' ? { kind: 'import', spec: importText } : { kind: 'blank' }

    try {
      const created = await createProcess({ name: name.trim(), ...scopeFields(choice), ...(groupKey ? { group_key: groupKey } : {}), from: source })
      onCreated(created)
    } catch (cause) {
      const split = cause instanceof PlatformApiError ? splitFieldErrors(cause.fieldErrors, FIELDS) : { byField: {}, unplaced: [] as string[] }
      setServerErrors({ byField: split.byField, unplaced: split.unplaced.length > 0 || Object.keys(split.byField).length > 0 ? split.unplaced : [messageOf(cause, 'The process could not be created.')] })
      setImportOpen(false)
    } finally {
      setBusy(false)
    }
  }

  const pickTemplate = (key: string) => {
    setTemplateKey(key)
    const picked = catalog.templates.find((template) => template.key === key)
    // A template names a group of its own; offer it unless the person has already chosen one.
    if (picked?.group_key && groupKey === '' && catalog.groups.some((group) => group.key === picked.group_key)) setGroupKey(picked.group_key)
    if (picked && name.trim() === '') setName(picked.name)
  }

  const importScope = useMemo(
    () => ({ scope_type: choice.kind, ...(choice.kind === 'department' && choice.departmentId ? { department_id: choice.departmentId } : {}) }),
    [choice.kind, choice.departmentId],
  )

  return (
    <>
      <RecordDrawer
        open={open}
        onClose={onClose}
        title="New process"
        description="Name it, say where it belongs, then write its steps."
        dirty={name.trim() !== '' || importText.trim() !== ''}
        busy={busy}
        width="lg"
        footer={(requestClose) => (
          <>
            <Button type="button" variant="outline" onClick={requestClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submit()} disabled={busy}>
              {busy ? 'Creating…' : 'Create and edit steps'}
            </Button>
          </>
        )}
      >
        <div className="space-y-5">
          <FormErrorSummary messages={serverErrors.unplaced} title="The process could not be created" />

          <Field label="Name" required error={(tried ? problem.name : undefined) ?? serverErrors.byField.name}>
            {(control) => <Input {...control} autoComplete="off" value={name} maxLength={191} placeholder="For example, Onboard a new joiner" onChange={(event) => setName(event.target.value)} />}
          </Field>

          <WhereField catalog={catalog} choice={choice} onChange={setChoice} locked={lockedWhere} error={tried ? problem.where : serverErrors.byField.module_key?.join(' ') ?? serverErrors.byField.department_id?.join(' ')} />

          <GroupField
            groups={groupsFor(catalog, choice.kind === 'module' ? choice.moduleKey : '')}
            value={groupKey}
            onChange={setGroupKey}
            onCreate={async (label) => {
              const group = await createGroup({ label })
              onGroupCreated(group)

              return group
            }}
          />

          <div className="flex min-w-0 flex-col gap-3">
            <ChoiceChips
              legend="Start from"
              name="start-from"
              value={from}
              // "Paste a list" is not a setting to be filled in afterwards: choosing it opens the place to paste, so there is one click between a person and the list.
              onChange={(next) => {
                setFrom(next)
                if (next === 'import') setImportOpen(true)
              }}
              options={[
                { value: 'blank', label: 'A blank process' },
                { value: 'template', label: 'A template' },
                { value: 'import', label: 'Paste a list' },
                { value: 'process', label: 'A copy of another process' },
              ]}
            />

            {from === 'template' ? <TemplatePicker templates={templates} value={templateKey} onChange={pickTemplate} /> : null}

            {from === 'import' ? (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <p className="min-w-0 flex-1 text-sm text-foreground">{importText.trim() ? 'A list is ready to be read into steps.' : 'Paste a list of steps and see how each line is read.'}</p>
                <Button type="button" size="sm" variant="outline" onClick={() => setImportOpen(true)}>
                  {importText.trim() ? 'Change the list' : 'Paste a list'}
                </Button>
              </div>
            ) : null}

            {from === 'process' ? (
              <div className="flex flex-col gap-1.5">
                <SearchableSelect aria-label="Process to copy" placeholder={existing.loading ? 'Loading processes…' : 'Choose a process'} searchPlaceholder="Search processes" emptyMessage="No process has that name" options={copyOptions} value={copyId} onChange={setCopyId} disabled={existing.loading} />
                {existing.error ? <p role="alert" className="text-xs text-foreground">{existing.error}</p> : null}
                {existing.value.total > existing.value.rows.length ? <p className="text-xs text-muted-foreground">Showing the first {existing.value.rows.length} of {plural(existing.value.total, 'process', 'processes')}.</p> : null}
              </div>
            ) : null}

            {tried && problem.from ? (
              <p role="alert" className="text-xs text-foreground">
                {problem.from}
              </p>
            ) : null}
          </div>
        </div>
      </RecordDrawer>

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        source={importText}
        onSourceChange={setImportText}
        name={name}
        onNameChange={setName}
        where={lockedWhere ?? choiceWords(choice, catalog)}
        scope={importScope}
        blocked={whereOk ? null : choice.kind === 'department' ? 'Choose a department first' : 'Choose a module first'}
        busy={busy}
        error={serverErrors.unplaced[0] ?? null}
        onOpenEditor={() => void submit()}
        delayMs={importDelayMs}
      />
    </>
  )
}
