'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { getLaravelContext } from '@/lib/laravel-context'
import { employeeRecordService, type ReportingOverview, type ReportingPerson } from '@/services/organization/employee-record'
import type { Lists } from './lists-model'
import { FieldGrid, Loading, PlainState, Questions, SaveRow, SectionHead } from './parts'
import { dataOf, readProblem } from './shared'
import { useLoaded, type Loaded } from './use-loaded'
import type { ProfileDraft } from './use-profile-draft'

const NO_MANAGER = ''

const personLine = (person: ReportingPerson): string => [person.name, person.employee_no, person.department].filter(Boolean).join(' · ')

/** Who the person reports to and how (what the Save button writes), and, read only below it, who is above them and who reports to them. */
export function ReportingSection({ draft, lists, employeeId }: { draft: ProfileDraft; lists: Lists; employeeId: number }) {
  const { form, errors, set } = draft
  const context = useMemo(() => getLaravelContext(), [])

  // The list of ways to report is the server's. A stored value outside it is kept and shown, never blanked.
  const options = useLoaded('record-options', async () => dataOf(await employeeRecordService.options(context)))
  const methods = options.state.status === 'ready' ? options.state.value.reporting_methods : []
  const heldMethod = form.reporting_method
  const methodListed = heldMethod === '' || methods.some((method) => method.value === heldMethod)

  // The line below describes what is SAVED, so it is read again when the saved manager or method changes (after a save), not on every keystroke.
  const overview = useLoaded<ReportingOverview>(
    `reporting-${employeeId}-${draft.baseline.reporting_manager_id}-${draft.baseline.reporting_method}`,
    async () => dataOf(await employeeRecordService.reporting(context, employeeId)),
  )

  // The manager the person has now is always among the choices, even when the list of people to choose from does not carry them (somebody who has since left): the box must
  // say who it is, not ask for a choice that was already made. Nobody can be their own manager.
  const saved = overview.state.status === 'ready' ? overview.state.value.manager : null
  const managerOptions = useMemo(() => {
    const listed = lists.managers
      .filter((person) => person.id !== String(employeeId))
      .map((person) => ({ value: person.id, label: person.name, hint: person.employee_no || null }))
    const held = saved && String(saved.id) !== String(employeeId) && !listed.some((option) => option.value === String(saved.id))
      ? [{ value: String(saved.id), label: saved.name, hint: [saved.employee_no, saved.department].filter(Boolean).join(' · ') || null }]
      : []
    return [{ value: NO_MANAGER, label: 'No manager' }, ...held, ...listed]
  }, [lists.managers, employeeId, saved])

  return (
    <div className="space-y-8">
      <FormLayout onSubmit={() => { void draft.save() }}>
        <fieldset disabled={!draft.canEdit || draft.saving} className="m-0 min-w-0 space-y-5 border-0 p-0">
          <SectionHead title="Reporting" purpose="Who they report to, and how." />

          <FieldGrid>
            <Field label="Reporting manager" error={errors.reporting_manager_id}>
              {() => (
                <SearchableSelect
                  aria-label="Reporting manager"
                  className="[&>button]:h-8"
                  options={managerOptions}
                  value={form.reporting_manager_id}
                  onChange={(value) => set('reporting_manager_id', value)}
                  placeholder="Choose a manager"
                  searchPlaceholder="Search by name or number"
                  emptyMessage="No one matches"
                  disabled={!draft.canEdit || draft.saving}
                />
              )}
            </Field>

            <Field label="Reporting method" error={errors.reporting_method}>
              {(control) => (
                <NativeSelect {...control} value={form.reporting_method} onChange={(event) => set('reporting_method', event.target.value)}>
                  <option value="">Not set</option>
                  {methods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                  {!methodListed && <option value={heldMethod}>{heldMethod} (other)</option>}
                </NativeSelect>
              )}
            </Field>
          </FieldGrid>

          <Questions draft={draft} section="reporting" />
          <SaveRow draft={draft} />
        </fieldset>
      </FormLayout>

      <ReportingLine state={overview.state} reload={overview.reload} />
    </div>
  )
}

function ReportingLine({ state, reload }: { state: Loaded<ReportingOverview>; reload: () => void }) {
  const [showNames, setShowNames] = useState(false)

  if (state.status === 'loading') return <Loading rows={1}>Loading the reporting line…</Loading>
  if (state.status === 'failed') {
    return (
      <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={reload}>Try again</Button>}>
        {readProblem(state.cause, 'The reporting line could not be loaded')}
      </PlainState>
    )
  }

  const { manager, chain, direct_reports: reports, direct_report_count: count, manager_receives: receives } = state.value

  return (
    <section aria-label="Reporting line" className="space-y-3 border-t border-border pt-5 text-sm">
      <h4 className="font-medium text-foreground">Reporting line</h4>

      <p className="text-foreground">
        <span className="text-muted-foreground">Reports to </span>
        {manager ? personLine(manager) : 'no one yet'}
      </p>

      {chain.length > 0 && (
        <p className="text-muted-foreground">
          Above them: <span className="text-foreground">{chain.map((person) => person.name).join(', ')}</span>
        </p>
      )}

      <div className="space-y-2">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground">
          <span>{count === 0 ? 'No one reports to them' : count === 1 ? '1 person reports to them' : `${count} people report to them`}</span>
          {reports.length > 0 && (
            <Button type="button" variant="link" size="xs" aria-expanded={showNames} onClick={() => setShowNames((value) => !value)}>
              {showNames ? 'Hide names' : 'Show names'}
            </Button>
          )}
        </p>
        {showNames && reports.length > 0 && (
          <ul className="space-y-1 text-muted-foreground">
            {reports.map((person) => <li key={person.id}>{personLine(person)}</li>)}
            {count > reports.length && <li>and {count - reports.length} more</li>}
          </ul>
        )}
      </div>

      {manager && receives.length > 0 && <p className="text-muted-foreground">Their manager is asked to approve: {receives.join(', ')}</p>}
    </section>
  )
}
