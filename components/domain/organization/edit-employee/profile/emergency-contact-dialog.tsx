'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Field, NativeSelect } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { getLaravelContext } from '@/lib/laravel-context'
import { employeeRecordService, type EmergencyContact, type EmployeeRecordOptions } from '@/services/organization/employee-record'
import { contactOf, contactPayload, contactProblems, emptyContact, type ContactErrors, type ContactForm, type ContactKey } from './emergency-model'
import { fieldMessagesOf, sentenceOf } from './shared'

/** The server's names for the boxes, as this form names them. */
const FORM_KEY: Record<string, ContactKey> = {
  full_name: 'full_name',
  relationship: 'relationship',
  relationship_other: 'relationship_other',
  phone_country_code: 'phone_region',
  phone_number: 'phone_number',
  alt_phone_country_code: 'alt_phone_region',
  alt_phone_number: 'alt_phone_number',
  email: 'email',
}

/** Adds an emergency contact or changes one. It saves itself: the list behind it is read again when it says it saved. */
export function EmergencyContactDialog({ contact, options, employeeId, isFirst, onClose, onSaved, onCloseAutoFocus }: {
  /** The contact being changed, or null when one is being added. */
  contact: EmergencyContact | null
  options: EmployeeRecordOptions
  employeeId: number
  /** There are no contacts yet: this one becomes the main contact on its own. */
  isFirst: boolean
  onClose: () => void
  onSaved: (message: string) => Promise<void> | void
  /** Puts focus back on the button that opened the dialog (`useReturnFocus`). */
  onCloseAutoFocus?: (event: Event) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const [form, setForm] = useState<ContactForm>(() => (contact ? contactOf(contact, options.dial_codes) : emptyContact()))
  const [errors, setErrors] = useState<ContactErrors>({})
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof ContactForm>(key: K, value: ContactForm[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }))
    if (key !== 'is_primary') setErrors((previous) => (previous[key as ContactKey] === undefined ? previous : { ...previous, [key]: undefined }))
    setProblem('')
  }

  const countries = useMemo(
    () => options.dial_codes.map((entry) => ({ value: entry.country_code, label: `${entry.name} (${entry.dial_code})` })),
    [options.dial_codes],
  )

  const submit = async () => {
    if (saving) return
    const found = contactProblems(form, { relationships: options.relationships, dialCodes: options.dial_codes })
    if (Object.keys(found).length > 0) {
      setErrors(found)
      return
    }

    setSaving(true)
    setProblem('')
    setErrors({})
    try {
      const body = contactPayload(form, options.dial_codes)
      if (contact) await employeeRecordService.emergencyContacts.update(context, employeeId, contact.id, body)
      else await employeeRecordService.emergencyContacts.add(context, employeeId, body)
      await onSaved(contact ? 'Contact saved' : 'Contact added')
    } catch (cause) {
      const server = fieldMessagesOf(cause)
      const mine: ContactErrors = {}
      for (const [key, sentence] of Object.entries(server)) {
        const formKey = FORM_KEY[key]
        if (formKey) mine[formKey] = sentence
      }
      setErrors(mine)
      setProblem(Object.keys(mine).length > 0 ? '' : sentenceOf(cause, 'Could not save this contact'))
    } finally {
      setSaving(false)
    }
  }

  const isMain = Boolean(contact?.is_primary)

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose() }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto" onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{contact ? 'Edit emergency contact' : 'Add emergency contact'}</DialogTitle>
          <DialogDescription>Someone to call in an emergency.</DialogDescription>
        </DialogHeader>

        <FormLayout onSubmit={() => { void submit() }}>
          <fieldset disabled={saving} className="m-0 grid min-w-0 gap-4 border-0 p-0">
            <Field label="Full name" required error={errors.full_name}>
              {(control) => <Input {...control} value={form.full_name} maxLength={150} autoComplete="off" onChange={(event) => set('full_name', event.target.value)} />}
            </Field>

            <Field label="Relationship" required error={errors.relationship}>
              {(control) => (
                <NativeSelect {...control} value={form.relationship} onChange={(event) => set('relationship', event.target.value)}>
                  <option value="">Choose one</option>
                  {options.relationships.map((entry) => <option key={entry.code} value={entry.code}>{entry.label}</option>)}
                </NativeSelect>
              )}
            </Field>

            {form.relationship === 'other' && (
              <Field label="How are they related?" required error={errors.relationship_other}>
                {(control) => <Input {...control} value={form.relationship_other} maxLength={60} autoComplete="off" onChange={(event) => set('relationship_other', event.target.value)} />}
              </Field>
            )}

            <Field label="Phone number" required error={errors.phone_number ?? errors.phone_region}>
              {(control) => (
                <div className="flex gap-2">
                  <div className="w-44 shrink-0">
                    <Select aria-label="Country code for the phone number" value={form.phone_region} onChange={(value) => set('phone_region', value)} options={countries} placeholder="Code" />
                  </div>
                  <Input {...control} type="tel" inputMode="tel" value={form.phone_number} maxLength={24} autoComplete="off" spellCheck={false} onChange={(event) => set('phone_number', event.target.value)} />
                </div>
              )}
            </Field>

            <Field label="Second phone number" error={errors.alt_phone_number ?? errors.alt_phone_region}>
              {(control) => (
                <div className="flex gap-2">
                  <div className="w-44 shrink-0">
                    <Select aria-label="Country code for the second phone number" value={form.alt_phone_region} onChange={(value) => set('alt_phone_region', value)} options={countries} placeholder="Code" />
                  </div>
                  <Input {...control} type="tel" inputMode="tel" value={form.alt_phone_number} maxLength={24} autoComplete="off" spellCheck={false} onChange={(event) => set('alt_phone_number', event.target.value)} />
                </div>
              )}
            </Field>

            <Field label="Email" error={errors.email}>
              {(control) => <Input {...control} type="email" value={form.email} maxLength={191} autoComplete="off" spellCheck={false} onChange={(event) => set('email', event.target.value)} />}
            </Field>

            {!isFirst && (
              <label className="flex items-center gap-2 text-sm text-foreground">
                <Checkbox
                  checked={form.is_primary}
                  disabled={isMain}
                  className="transition-colors hover:scale-100 active:scale-100"
                  onCheckedChange={(checked) => set('is_primary', checked)}
                />
                {isMain ? 'This is the main contact. Make another one main to change it' : 'Make this the main contact'}
              </label>
            )}
          </fieldset>

          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
          </DialogFooter>
        </FormLayout>
      </DialogContent>
    </Dialog>
  )
}
