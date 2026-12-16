'use client'

import { useEffect, useMemo, useState } from 'react'
import { GeoPlacePicker } from '@/components/domain/geo/geo-place-picker'
import { geoCountryCode } from '@/lib/geo/geo-country'
import { placeIds, placeOf, type GeoPlace } from '@/lib/geo/geo-model'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { NativeSelect } from '@/components/shared/scaffolds'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import { ProductPicker } from '@/components/domain/portfolio/product-picker'
import { useProductChoices } from '@/lib/product-picker/use-product-choices'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { answersNotice } from '@/lib/fields/answers-notice'
import type { CustomFieldsPayload } from '@/lib/fields/types'
import type { PmOption } from '@/services/product-master/types'
import type { CrmPicklistValue, Lead, LeadPayload } from '@/types/crm'
import { useAssignableEmployees } from './lead-employees'

interface Props {
  isOpen: boolean
  onClose: () => void
  onSaved: (message: string) => void
  /** Non-null means editing this lead; null means creating a new one. */
  lead: Lead | null
  picklists: {
    leadStatus: CrmPicklistValue[]
    leadSource: CrmPicklistValue[]
    industry: CrmPicklistValue[]
    rating: CrmPicklistValue[]
  }
}

const EMPTY: LeadPayload = {
  firstName: '', lastName: '', company: '', designation: '', email: '', secondaryEmail: '',
  phone: '', mobile: '', fax: '', website: '', industry: '', leadSource: '',
  leadStatus: '', rating: '', annualRevenue: null, numberOfEmp: '', emailOptOut: false,
  street: '', city: '', state: '', country: '', postalCode: '', poBox: '',
  description: '', assignedTo: '',
}

export function CreateLeadModal({ isOpen, onClose, onSaved, lead, picklists }: Props) {
  const context = useMemo(() => getLaravelContext(), [])
  const employees = useAssignableEmployees(context, isOpen)
  // The organisation's own questions for this form (Platform Services > Field settings): loaded while the dialog is open and sent with the save, where the server checks every one.
  const custom = useCustomFields({ entity: 'crm_leads', surface: lead ? 'edit' : 'create', recordId: lead ? Number(lead.id) : null, enabled: isOpen })

  const [seededFrom, setSeededFrom] = useState<Lead | null | 'unset'>('unset')
  const [form, setForm] = useState<LeadPayload>(EMPTY)
  const [productMasterId, setProductMasterId] = useState<string>('')
  // True once the person changed State or City: only then do the ids of a place chosen from the lists go with the save (an untouched place is sent as the words it always was).
  const [placeTouched, setPlaceTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  // The Products (level 1) of the shared Product list; empty when they cannot be read, and the box then offers "No product" and the lead's own.
  const productOptions = useProductChoices(isOpen && isLaravelContextReady(context))

  // Seed the form the moment this opens for a new lead/edit target, mirroring
  // create-task-modal.tsx's seed/seededFrom pattern (set-during-render, not
  // inside an effect, to dodge the cascading-render lint rule).
  if (isOpen && seededFrom !== lead) {
    setSeededFrom(lead)
    setPlaceTouched(false)
    setProductMasterId(lead?.product ? String(lead.product.id) : '')
    setForm(lead
      ? {
          firstName: lead.firstName ?? '', lastName: lead.lastName, company: lead.company ?? '',
          designation: lead.designation ?? '',
          email: lead.email ?? '', secondaryEmail: lead.secondaryEmail ?? '', phone: lead.phone ?? '',
          mobile: lead.mobile ?? '', fax: lead.fax ?? '', website: lead.website ?? '',
          industry: lead.industry ?? '', leadSource: lead.leadSource ?? '', leadStatus: lead.leadStatus ?? '',
          rating: lead.rating ?? '', annualRevenue: lead.annualRevenue, numberOfEmp: lead.numberOfEmp ?? '',
          emailOptOut: lead.emailOptOut, street: lead.street ?? '', city: lead.city ?? '',
          state: lead.state ?? '', country: lead.country ?? '', postalCode: lead.postalCode ?? '',
          poBox: lead.poBox ?? '', description: lead.description ?? '', assignedTo: lead.assignedTo ?? '',
          stateId: lead.stateId ?? null, cityId: lead.cityId ?? null,
        }
      // A new lead starts assigned to the person adding it: the server has no rotation to fall back on unless the tenant turned one on, and answers 422 without an owner.
      : { ...EMPTY, assignedTo: context.userId })
    setError('')
    custom.setValues({})
  } else if (!isOpen && seededFrom !== 'unset') {
    setSeededFrom('unset')
    setProductMasterId('')
  }

  const set = <K extends keyof LeadPayload>(key: K, value: LeadPayload[K]) => setForm((f) => ({ ...f, [key]: value }))
  const place = placeOf({ stateId: form.stateId, cityId: form.cityId, state: form.state, city: form.city })
  const changePlace = (next: GeoPlace) => {
    setPlaceTouched(true)
    // A state chosen from the lists with the Country still empty: the lists are India's, so say so (the person can still change it).
    setForm((f) => ({ ...f, state: next.state, city: next.city, stateId: next.stateId, cityId: next.cityId, ...(next.stateId !== null && !(f.country ?? '').trim() ? { country: 'India' } : {}) }))
  }

  const submit = async () => {
    if (!form.lastName?.trim()) {
      setError('Last Name is required.')
      return
    }
    // Editing an existing lead still needs an explicit owner - only a brand-new lead can be
    // left blank, falling back to the round-robin rotation if a tenant has turned one on
    // (Sales & Marketing gap-closure, Wave 2); the backend returns a clear message if no
    // rotation is configured.
    if (lead && !form.assignedTo) {
      setError('Assigned To is required.')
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
      const chosenProductId = productMasterId ? Number(productMasterId) : null
      const existingProductId = lead?.product?.id ?? null
      // The ids of the place go only for a place the person chose from the lists (contract 2.3); otherwise the words alone go, and the server reads them.
      const sendable: LeadPayload = { ...form }
      delete sendable.stateId
      delete sendable.cityId
      const payload: LeadPayload = {
        ...sendable,
        ...(placeTouched ? placeIds(place) : {}),
        ...(lead
          ? (existingProductId !== chosenProductId ? { productMasterId: chosenProductId } : {})
          : (chosenProductId !== null ? { productMasterId: chosenProductId } : {})),
      }
      // The answers go WITH the request: the server checks them before the lead is made (a refused answer means no lead) and stores them with it.
      const body: LeadPayload & { custom_fields?: CustomFieldsPayload } = { ...payload }
      if (Object.keys(custom.payload).length > 0) body.custom_fields = custom.payload
      const response = lead
        ? await crmService.updateLead(context, lead.id, body)
        : await crmService.createLead(context, body)
      onSaved(response.message + answersNotice(response))
      onClose()
    } catch (reason) {
      custom.applyServerErrors(reason instanceof Error ? reason : null)
      setError(reason instanceof Error ? reason.message : 'Unable to save that lead.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{lead ? 'Edit Lead' : 'New Lead'}</DialogTitle>
          <DialogDescription>
            {lead ? 'Update this lead’s details.' : 'A person or company showing early interest, not yet a customer.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lead-first-name">First Name</Label>
              <Input id="lead-first-name" value={form.firstName ?? ''} onChange={(e) => set('firstName', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-last-name">Last Name *</Label>
              <Input id="lead-last-name" value={form.lastName ?? ''} onChange={(e) => set('lastName', e.target.value)} autoFocus />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lead-company">Company</Label>
              <Input id="lead-company" value={form.company ?? ''} onChange={(e) => set('company', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-designation">Designation</Label>
              <Input id="lead-designation" value={form.designation ?? ''} onChange={(e) => set('designation', e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lead-email">Primary Email</Label>
              <Input id="lead-email" type="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-secondary-email">Secondary Email</Label>
              <Input id="lead-secondary-email" type="email" value={form.secondaryEmail ?? ''} onChange={(e) => set('secondaryEmail', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-phone">Phone</Label>
              <Input id="lead-phone" value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-mobile">Mobile</Label>
              <Input id="lead-mobile" value={form.mobile ?? ''} onChange={(e) => set('mobile', e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Industry</Label>
              <Select
                value={form.industry || 'none'}
                onChange={(v) => set('industry', v === 'none' ? '' : v)}
                options={[{ label: '—', value: 'none' }, ...picklists.industry.map((p) => ({ label: p.label, value: p.value }))]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Lead Source</Label>
              <Select
                value={form.leadSource || 'none'}
                onChange={(v) => set('leadSource', v === 'none' ? '' : v)}
                options={[{ label: '—', value: 'none' }, ...picklists.leadSource.map((p) => ({ label: p.label, value: p.value }))]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Lead Status</Label>
              <Select
                value={form.leadStatus || 'none'}
                onChange={(v) => set('leadStatus', v === 'none' ? '' : v)}
                options={[{ label: '—', value: 'none' }, ...picklists.leadStatus.map((p) => ({ label: p.label, value: p.value }))]}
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
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="lead-website">Website</Label>
              <Input id="lead-website" value={form.website ?? ''} onChange={(e) => set('website', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-annual-revenue">Annual Revenue</Label>
              <Input
                id="lead-annual-revenue" type="number" value={form.annualRevenue ?? ''}
                onChange={(e) => set('annualRevenue', e.target.value === '' ? null : Number(e.target.value))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ProductPicker
              id="lead-product-line"
              options={productOptions}
              current={lead?.product ? { id: lead.product.id, name: lead.product.name } : null}
              value={productMasterId}
              onChange={setProductMasterId}
              alwaysShow
              fieldAttribute="data-lead-product-field"
            />
            <div className="space-y-1.5">
              <Label>Assigned To{lead ? ' *' : ''}</Label>
              <SearchableSelect
                value={form.assignedTo ?? ''}
                onChange={(v) => set('assignedTo', v)}
                options={employees.map((e) => ({ value: e.id, label: e.name }))}
                placeholder="Choose an employee…"
              />
            </div>
          </div>
          {!lead && (
            <p className="text-xs text-muted-foreground" data-assign-hint>
              Starts as you. Choose someone else to hand it over; clear it only if your organisation has automatic assignment turned on, otherwise saving is refused.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <GeoPlacePicker
                value={place}
                onChange={changePlace}
                country={geoCountryCode(form.country)}
                idPrefix="lead"
                maxLength={191}
                fallback={(
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="lead-city">City</Label>
                      <Input id="lead-city" value={form.city ?? ''} onChange={(e) => changePlace({ ...place, cityId: null, city: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="lead-state">State</Label>
                      <Input id="lead-state" value={form.state ?? ''} onChange={(e) => changePlace({ ...place, stateId: null, cityId: null, state: e.target.value })} />
                    </div>
                  </div>
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-country">Country</Label>
              <Input id="lead-country" value={form.country ?? ''} onChange={(e) => set('country', e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lead-postal">Postal Code</Label>
              <Input id="lead-postal" value={form.postalCode ?? ''} onChange={(e) => set('postalCode', e.target.value)} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lead-description">Description</Label>
            <Textarea id="lead-description" rows={3} value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label htmlFor="lead-email-opt-out" className="cursor-pointer">Email Opt Out</Label>
            <Switch id="lead-email-opt-out" checked={!!form.emailOptOut} onChange={(e) => set('emailOptOut', e.target.checked)} />
          </div>

          <CustomFieldsSection
            entity="crm_leads"
            surface={lead ? 'edit' : 'create'}
            recordId={lead ? Number(lead.id) : null}
            fields={custom.fields}
            values={custom.values}
            onChange={custom.setValues}
            errors={custom.errors}
          />

          {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={submitting || !form.lastName?.trim()}>
            {submitting ? 'Saving…' : lead ? 'Save Changes' : 'Create Lead'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
