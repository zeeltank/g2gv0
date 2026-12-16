'use client'

import { useMemo, useState } from 'react'
import { GeoPlacePicker } from '@/components/domain/geo/geo-place-picker'
import { geoCountryCode } from '@/lib/geo/geo-country'
import { placeIds, placeOf, type GeoPlace } from '@/lib/geo/geo-model'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { answersNotice } from '@/lib/fields/answers-notice'
import type { CustomFieldsPayload } from '@/lib/fields/types'
import type { CrmPicklistValue, Organization, OrganizationPayload } from '@/types/crm'
import { useAssignableEmployees } from './lead-employees'

interface Props {
  isOpen: boolean
  onClose: () => void
  onSaved: (message: string) => void
  organization: Organization | null
  /** Every other organization, for the parent picker - excludes `organization` itself when editing. */
  parentOptions?: Organization[]
  picklists: { accountType: CrmPicklistValue[]; industry: CrmPicklistValue[]; rating: CrmPicklistValue[] }
}

const EMPTY: OrganizationPayload = {
  name: '', accountType: '', industry: '', rating: '', ownership: '', annualRevenue: null,
  employees: null, phone: '', secondaryPhone: '', email: '', secondaryEmail: '', website: '', fax: '',
  emailOptOut: false, billingStreet: '', billingCity: '', billingState: '', billingCountry: '', billingCode: '', billingPoBox: '',
  description: '', assignedTo: '', parentId: null,
}

export function CreateOrganizationModal({ isOpen, onClose, onSaved, organization, parentOptions = [], picklists }: Props) {
  const context = useMemo(() => getLaravelContext(), [])
  const employees = useAssignableEmployees(context, isOpen)
  // The organisation's own questions for this form (Platform Services > Field settings): loaded while the dialog is open and sent with the save, where the server checks every one.
  const custom = useCustomFields({ entity: 'crm_organizations', surface: organization ? 'edit' : 'create', recordId: organization ? Number(organization.id) : null, enabled: isOpen })

  const [seededFrom, setSeededFrom] = useState<Organization | null | 'unset'>('unset')
  const [form, setForm] = useState<OrganizationPayload>(EMPTY)
  // True once the person changed the billing State or City: only then do the ids of a place chosen from the lists go with the save (an untouched place is sent as the words it always was).
  const [placeTouched, setPlaceTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (isOpen && seededFrom !== organization) {
    setSeededFrom(organization)
    setPlaceTouched(false)
    setForm(organization
      ? {
          name: organization.name, accountType: organization.accountType ?? '', industry: organization.industry ?? '',
          rating: organization.rating ?? '', ownership: organization.ownership ?? '', annualRevenue: organization.annualRevenue,
          employees: organization.employees, phone: organization.phone ?? '', secondaryPhone: organization.secondaryPhone ?? '',
          email: organization.email ?? '', secondaryEmail: organization.secondaryEmail ?? '', website: organization.website ?? '',
          fax: organization.fax ?? '', emailOptOut: organization.emailOptOut,
          billingStreet: organization.billingStreet ?? '', billingCity: organization.billingCity ?? '',
          billingState: organization.billingState ?? '', billingCountry: organization.billingCountry ?? '',
          billingCode: organization.billingCode ?? '', billingPoBox: organization.billingPoBox ?? '',
          description: organization.description ?? '', assignedTo: organization.assignedTo ?? '', parentId: organization.parentId,
          billingStateId: organization.billingStateId ?? null, billingCityId: organization.billingCityId ?? null,
        }
      : EMPTY)
    setError('')
    custom.setValues({})
  } else if (!isOpen && seededFrom !== 'unset') {
    setSeededFrom('unset')
  }

  const set = <K extends keyof OrganizationPayload>(key: K, value: OrganizationPayload[K]) => setForm((f) => ({ ...f, [key]: value }))
  const place = placeOf({ stateId: form.billingStateId, cityId: form.billingCityId, state: form.billingState, city: form.billingCity })
  const changePlace = (next: GeoPlace) => {
    setPlaceTouched(true)
    // A state chosen from the lists with the Country still empty: the lists are India's, so say so (the person can still change it).
    setForm((f) => ({ ...f, billingState: next.state, billingCity: next.city, billingStateId: next.stateId, billingCityId: next.cityId, ...(next.stateId !== null && !(f.billingCountry ?? '').trim() ? { billingCountry: 'India' } : {}) }))
  }

  const submit = async () => {
    if (!form.name?.trim() || !form.assignedTo) {
      setError('Organization Name and Assigned To are required.')
      return
    }
    if (!isLaravelContextReady(context)) {
      setError('Your ERP session is unavailable. Please sign in again.')
      return
    }
    if (!custom.validate()) {
      setError('Some custom fields need attention.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      // The ids of the place go only for a place the person chose from the lists (contract 2.3); otherwise the words alone go, and the server reads them.
      const sendable: OrganizationPayload = { ...form }
      delete sendable.billingStateId
      delete sendable.billingCityId
      const ids = placeIds(place)
      // The answers go WITH the request: the server checks them before the organization is made (a refused answer means no organization) and stores them with it.
      const body: OrganizationPayload & { custom_fields?: CustomFieldsPayload } = { ...sendable, ...(placeTouched && ids.stateId !== undefined ? { billingStateId: ids.stateId, billingCityId: ids.cityId ?? null } : {}) }
      if (Object.keys(custom.payload).length > 0) body.custom_fields = custom.payload
      const response = organization
        ? await crmService.updateOrganization(context, organization.id, body)
        : await crmService.createOrganization(context, body)
      onSaved(response.message + answersNotice(response))
      onClose()
    } catch (reason) {
      custom.applyServerErrors(reason instanceof Error ? reason : null)
      setError(reason instanceof Error ? reason.message : 'Unable to save that organization.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{organization ? 'Edit Organization' : 'New Organization'}</DialogTitle>
          <DialogDescription>{organization ? 'Update this organization’s details.' : 'A company your leads, contacts, and campaigns belong to.'}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          <div className="space-y-1.5">
            <Label htmlFor="org-name">Organization Name *</Label>
            <Input id="org-name" value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} autoFocus />
          </div>

          {parentOptions.length > 0 && (
            <div className="space-y-1.5">
              <Label>Member Of</Label>
              <SearchableSelect
                value={form.parentId ?? ''}
                onChange={(v) => set('parentId', v || null)}
                options={parentOptions.map((o) => ({ value: o.id, label: o.name }))}
                placeholder="No parent organization"
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={form.accountType || 'none'}
                onChange={(v) => set('accountType', v === 'none' ? '' : v)}
                options={[{ label: '—', value: 'none' }, ...picklists.accountType.map((p) => ({ label: p.label, value: p.value }))]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Industry</Label>
              <Select
                value={form.industry || 'none'}
                onChange={(v) => set('industry', v === 'none' ? '' : v)}
                options={[{ label: '—', value: 'none' }, ...picklists.industry.map((p) => ({ label: p.label, value: p.value }))]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Rating</Label>
              <Select
                value={form.rating || 'none'}
                onChange={(v) => set('rating', v === 'none' ? '' : v)}
                options={[{ label: '—', value: 'none' }, ...picklists.rating.map((p) => ({ label: p.label, value: p.value }))]}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-employees">Employees</Label>
              <Input id="org-employees" type="number" value={form.employees ?? ''} onChange={(e) => set('employees', e.target.value === '' ? null : Number(e.target.value))} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="org-phone">Primary Phone</Label>
              <Input id="org-phone" value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-email">Primary Email</Label>
              <Input id="org-email" type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-website">Website</Label>
              <Input id="org-website" value={form.website ?? ''} onChange={(e) => set('website', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-revenue">Annual Revenue</Label>
              <Input id="org-revenue" type="number" value={form.annualRevenue ?? ''} onChange={(e) => set('annualRevenue', e.target.value === '' ? null : Number(e.target.value))} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Assigned To *</Label>
            <SearchableSelect
              value={form.assignedTo ?? ''}
              onChange={(v) => set('assignedTo', v)}
              options={employees.map((e) => ({ value: e.id, label: e.name }))}
              placeholder="Choose an employee…"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <GeoPlacePicker
                value={place}
                onChange={changePlace}
                country={geoCountryCode(form.billingCountry)}
                idPrefix="org-billing"
                stateLabel="Billing State"
                cityLabel="Billing City"
                maxLength={50}
                fallback={(
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="org-billing-city">Billing City</Label>
                      <Input id="org-billing-city" maxLength={50} value={form.billingCity ?? ''} onChange={(e) => changePlace({ ...place, cityId: null, city: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="org-billing-state">Billing State</Label>
                      <Input id="org-billing-state" maxLength={50} value={form.billingState ?? ''} onChange={(e) => changePlace({ ...place, stateId: null, cityId: null, state: e.target.value })} />
                    </div>
                  </div>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-billing-country">Billing Country</Label>
              <Input id="org-billing-country" value={form.billingCountry ?? ''} onChange={(e) => set('billingCountry', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-billing-code">Billing Postal Code</Label>
              <Input id="org-billing-code" value={form.billingCode ?? ''} onChange={(e) => set('billingCode', e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="org-description">Description</Label>
            <Textarea id="org-description" rows={3} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
          </div>

          <CustomFieldsSection
            entity="crm_organizations"
            surface={organization ? 'edit' : 'create'}
            recordId={organization ? Number(organization.id) : null}
            fields={custom.fields}
            values={custom.values}
            onChange={custom.setValues}
            errors={custom.errors}
          />

          {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={submitting || !form.name?.trim()}>
            {submitting ? 'Saving…' : organization ? 'Save Changes' : 'Create Organization'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
