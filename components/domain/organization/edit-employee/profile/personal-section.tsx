'use client'

import { useId } from 'react'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Radio, RadioGroup } from '@/components/ui/radio-group'
import { Field } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { fromDateOnly, toDateOnly } from '@/lib/date-only'
import { DATE_BUTTON, FieldGrid, Questions, SaveRow, SectionHead } from './parts'
import type { ProfileDraft } from './use-profile-draft'

/** Name, contact details, date of birth and gender: what the person would say about themselves. */
export function PersonalSection({ draft }: { draft: ProfileDraft }) {
  const { form, errors, set } = draft
  const genderId = useId()

  return (
    <FormLayout onSubmit={() => { void draft.save() }}>
      <fieldset disabled={!draft.canEdit || draft.saving} className="m-0 min-w-0 space-y-5 border-0 p-0">
        <SectionHead title="Personal" purpose="Name, contact details and date of birth." />

        <FieldGrid>
          <Field label="Suffix" error={errors.name_suffix}>
            {(control) => <Input {...control} value={form.name_suffix} maxLength={20} autoComplete="off" placeholder="For example Jr" onChange={(event) => set('name_suffix', event.target.value)} />}
          </Field>
          <Field label="First name" required error={errors.first_name}>
            {(control) => <Input {...control} value={form.first_name} maxLength={100} autoComplete="off" onChange={(event) => set('first_name', event.target.value)} />}
          </Field>
          <Field label="Middle name" error={errors.middle_name}>
            {(control) => <Input {...control} value={form.middle_name} maxLength={100} autoComplete="off" onChange={(event) => set('middle_name', event.target.value)} />}
          </Field>
          <Field label="Last name" required error={errors.last_name}>
            {(control) => <Input {...control} value={form.last_name} maxLength={100} autoComplete="off" onChange={(event) => set('last_name', event.target.value)} />}
          </Field>
          <Field label="Email" required error={errors.email}>
            {(control) => <Input {...control} type="email" value={form.email} maxLength={191} autoComplete="off" spellCheck={false} onChange={(event) => set('email', event.target.value)} />}
          </Field>
          <Field label="Mobile number" error={errors.mobile}>
            {(control) => <Input {...control} type="tel" inputMode="tel" value={form.mobile} maxLength={20} autoComplete="off" spellCheck={false} onChange={(event) => set('mobile', event.target.value)} />}
          </Field>
          <Field label="Date of birth" error={errors.birthdate}>
            {(control) => (
              <DatePicker
                id={control.id}
                value={fromDateOnly(form.birthdate)}
                toYear={new Date().getFullYear()}
                placeholder="Choose a date"
                className={DATE_BUTTON}
                onChange={(date) => set('birthdate', toDateOnly(date))}
              />
            )}
          </Field>

          {/* No choice is made for somebody: a gender that is not recorded stays empty until it is chosen. */}
          <div role="group" aria-labelledby={`${genderId}-label`} className="flex min-w-0 flex-col gap-1.5">
            <p id={`${genderId}-label`} className="text-sm font-medium text-foreground">Gender</p>
            <RadioGroup
              aria-labelledby={`${genderId}-label`}
              className="flex h-8 flex-row items-center gap-5"
              value={form.gender}
              onValueChange={(value) => set('gender', value)}
            >
              <Radio name={`${genderId}-gender`} value="M" label="Male" />
              <Radio name={`${genderId}-gender`} value="F" label="Female" />
              <Radio name={`${genderId}-gender`} value="O" label="Other" />
            </RadioGroup>
            {errors.gender && <p className="text-xs text-destructive">{errors.gender}</p>}
          </div>
        </FieldGrid>

        <Questions draft={draft} section="personal" />
        <SaveRow draft={draft} />
      </fieldset>
    </FormLayout>
  )
}
