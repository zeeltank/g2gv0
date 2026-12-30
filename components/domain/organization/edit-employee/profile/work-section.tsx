'use client'

import { useMemo } from 'react'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { CenterDepartmentFields } from '@/components/domain/organization/center-department-fields'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { fromDateOnly, toDateOnly } from '@/lib/date-only'
import { EMPLOYEE_NO_HELP_EDIT, EXPERIENCE_HELP, experienceError, joinedDateHint } from '@/lib/organization/employee-record-fields'
import type { Lists } from './lists-model'
import { DATE_BUTTON, FieldGrid, PlainState, Questions, SaveRow, SectionHead } from './parts'
import type { ProfileDraft } from './use-profile-draft'

/** Where the person works and what they do there: center, department, job role, profile, number, joining date, experience and whether they are active. */
export function WorkSection({ draft, lists, gradeText = null }: { draft: ProfileDraft; lists: Lists; gradeText?: string | null }) {
  const { form, errors, set } = draft

  const listsMissing = lists.departments.length === 0 && lists.roles.length === 0 && lists.userProfiles.length === 0

  // A department's own roles when one is chosen (the server refuses a role of another department), every role until then.
  const roleOptions = useMemo(
    () => lists.roles
      .filter((role) => form.department_id === '' || role.department_id === form.department_id)
      .map((role) => ({ label: role.name, value: role.id })),
    [lists.roles, form.department_id],
  )
  const heldRole = lists.roles.find((role) => role.id === form.allocated_standards)
  const roleElsewhere = heldRole !== undefined && !roleOptions.some((option) => option.value === heldRole.id)

  const profileOptions = useMemo(() => lists.userProfiles.map((profile) => ({ label: profile.name, value: profile.id })), [lists.userProfiles])

  // The grade ladder: one step per grade, "No grade" first. A person whose record holds words that are on no step ("Senior") is shown them, and they are replaced only when a grade is chosen.
  const offGrade = draft.baseline.grade === '' && gradeText !== null && gradeText !== ''
  const gradeOptions = useMemo(
    () => [
      { label: offGrade ? `Not on your list: ${gradeText}` : 'No grade', value: '' },
      ...lists.grades.map((step) => ({ label: step.designation ? `${step.grade} · ${step.designation}` : step.grade, value: step.code })),
    ],
    [lists.grades, offGrade, gradeText],
  )

  const experienceProblem = draft.changed.includes('total_experience') ? experienceError(form.total_experience) : null

  return (
    <FormLayout onSubmit={() => { void draft.save() }}>
      <fieldset disabled={!draft.canEdit || draft.saving} className="m-0 min-w-0 space-y-5 border-0 p-0">
        <SectionHead title="Work" purpose="Center, department, job role and when they joined." />

        {listsMissing && <PlainState tone="error">The lists for this part could not be loaded. Close this and open the person again.</PlainState>}

        <FieldGrid>
          <CenterDepartmentFields
            locations={lists.locations}
            departments={lists.departments}
            center={form.location_id}
            department={form.department_id}
            onCenterChange={(value) => set('location_id', value)}
            onDepartmentChange={(value) => set('department_id', value)}
            allowNoCenter
            centerError={errors.location_id}
            departmentError={errors.department_id}
          />

          <Field
            label="Job role"
            error={errors.allocated_standards}
            hint={roleElsewhere ? `${heldRole.name} belongs to another department.` : undefined}
          >
            {(control) => (
              <Select
                id={control.id}
                aria-label="Job role"
                value={form.allocated_standards}
                onChange={(value) => set('allocated_standards', value)}
                placeholder={roleOptions.length === 0 ? 'No job roles in this department' : 'Choose a job role'}
                options={roleOptions}
              />
            )}
          </Field>

          <Field label="User profile" error={errors.user_profile_id}>
            {(control) => (
              <Select
                id={control.id}
                aria-label="User profile"
                value={form.user_profile_id}
                onChange={(value) => set('user_profile_id', value)}
                placeholder="Choose a user profile"
                options={profileOptions}
              />
            )}
          </Field>

          {lists.grades.length > 0 && (
            <Field label="Grade" error={errors.grade} hint={offGrade ? 'Choosing a grade replaces this text.' : undefined}>
              {(control) => (
                <Select
                  id={control.id}
                  aria-label="Grade"
                  value={form.grade}
                  onChange={(value) => set('grade', value)}
                  placeholder="Choose a grade"
                  options={gradeOptions}
                />
              )}
            </Field>
          )}

          <Field label="Employee number" hint={EMPLOYEE_NO_HELP_EDIT} error={errors.employee_no}>
            {(control) => <Input {...control} value={form.employee_no} maxLength={50} autoComplete="off" spellCheck={false} onChange={(event) => set('employee_no', event.target.value)} />}
          </Field>

          <Field label="Joined date" hint={joinedDateHint(form.joined_date) ?? undefined} error={errors.joined_date}>
            {(control) => (
              <DatePicker
                id={control.id}
                value={fromDateOnly(form.joined_date)}
                placeholder="Choose a date"
                className={DATE_BUTTON}
                onChange={(date) => set('joined_date', toDateOnly(date))}
              />
            )}
          </Field>

          <Field label="Experience (years)" hint={EXPERIENCE_HELP} error={errors.total_experience ?? experienceProblem ?? undefined}>
            {(control) => <Input {...control} value={form.total_experience} inputMode="decimal" maxLength={4} autoComplete="off" spellCheck={false} onChange={(event) => set('total_experience', event.target.value)} />}
          </Field>

          <Field label="Status" error={errors.status}>
            {(control) => (
              <NativeSelect {...control} value={form.status} onChange={(event) => set('status', event.target.value)}>
                <option value="1">Active</option>
                <option value="0">Inactive</option>
              </NativeSelect>
            )}
          </Field>
        </FieldGrid>

        <Questions draft={draft} section="work" />
        <SaveRow draft={draft} />
      </fieldset>
    </FormLayout>
  )
}
