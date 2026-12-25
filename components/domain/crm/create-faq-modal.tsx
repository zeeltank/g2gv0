'use client'

import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { Switch } from '@/components/ui/switch'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { ProductPicker, SubProductPicker } from '@/components/domain/portfolio/product-picker'
import type { CustomFieldsPayload } from '@/lib/fields/types'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { answersNotice } from '@/lib/fields/answers-notice'
import { PICKER_RULES } from '@/lib/product-picker/consumer-rules'
import { useProductChoices } from '@/lib/product-picker/use-product-choices'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { crmService } from '@/services/crm'
import type { CrmFaq, CrmFaqPayload, CrmPicklistValue } from '@/types/crm'
import { useAssignableEmployees } from './lead-employees'

interface Props {
  isOpen: boolean
  onClose: () => void
  onSaved: (message: string) => void
  faq: CrmFaq | null
  categories: CrmPicklistValue[]
  statuses: CrmPicklistValue[]
}

const EMPTY: CrmFaqPayload = {
  question: '', answer: '', category: '', status: 'Draft', productId: '', assignedTo: '', portalVisible: false, productMasterId: '',
}

export function CreateFaqModal({ isOpen, onClose, onSaved, faq, categories, statuses }: Props) {
  const context = useMemo(() => getLaravelContext(), [])
  const employees = useAssignableEmployees(context, isOpen)
  const portalProducts = useProductChoices(isOpen)
  // The organisation's own questions for this form (Platform Services > Field settings): loaded when the modal opens, sent with the save, where the server checks every one.
  const custom = useCustomFields({ entity: 'crm_faqs', surface: faq ? 'edit' : 'create', recordId: faq ? Number(faq.id) : null, enabled: isOpen })

  const [seededFrom, setSeededFrom] = useState<CrmFaq | null | 'unset'>('unset')
  const [form, setForm] = useState<CrmFaqPayload>(EMPTY)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  if (isOpen && seededFrom !== faq) {
    setSeededFrom(faq)
    setForm(faq
      ? {
          question: faq.question, answer: faq.answer ?? '', category: faq.category ?? '',
          status: faq.status ?? 'Draft', productId: faq.productId ?? '', assignedTo: faq.assignedTo ?? '',
          portalVisible: faq.portalVisible ?? false, productMasterId: faq.productMasterId ?? '',
        }
      : EMPTY)
    custom.setValues({})
    setError('')
  } else if (!isOpen && seededFrom !== 'unset') {
    setSeededFrom('unset')
  }

  const set = <K extends keyof CrmFaqPayload>(key: K, value: CrmFaqPayload[K]) => setForm((f) => ({ ...f, [key]: value }))

  const submit = async () => {
    if (!form.question?.trim() || !form.answer?.trim()) {
      setError('Question and Answer are required.')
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
      // The answers go WITH the request, so the server checks them before the FAQ is saved and stores them with it.
      const { portalVisible = false, productMasterId, ...rest } = form
      const body: CrmFaqPayload & { custom_fields?: CustomFieldsPayload } = { ...rest }
      // The portal's two fields travel only when they change, so a server without the Customer Portal gets exactly what it always did.
      if (portalVisible !== (faq?.portalVisible ?? false)) body.portalVisible = portalVisible
      if ((productMasterId ?? '') !== (faq?.productMasterId ?? '')) body.productMasterId = productMasterId ?? ''
      if (Object.keys(custom.payload).length > 0) body.custom_fields = custom.payload
      const response = faq
        ? await crmService.updateFaq(context, faq.id, body)
        : await crmService.createFaq(context, body)
      onSaved(response.message + answersNotice(response))
      onClose()
    } catch (reason) {
      custom.applyServerErrors(reason instanceof Error ? reason : null)
      setError(reason instanceof Error ? reason.message : 'Unable to save that FAQ.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>{faq ? 'Edit FAQ' : 'New FAQ'}</DialogTitle>
          <DialogDescription>
            {faq ? 'Update this question and answer.' : 'Add a question and its answer - optionally scoped to one Sub-product.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          <div className="space-y-1.5">
            <Label htmlFor="faq-question">Question *</Label>
            <Textarea id="faq-question" rows={2} value={form.question ?? ''} onChange={(e) => set('question', e.target.value)} autoFocus />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="faq-answer">Answer *</Label>
            <Textarea id="faq-answer" rows={5} value={form.answer ?? ''} onChange={(e) => set('answer', e.target.value)} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <SearchableSelect
                value={form.category ?? ''}
                onChange={(v) => set('category', v)}
                options={categories.map((c) => ({ value: c.value, label: c.label }))}
                placeholder="Choose a category…"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Status</Label>
              <SearchableSelect
                value={form.status ?? 'Draft'}
                onChange={(v) => set('status', v)}
                options={statuses.map((s) => ({ value: s.value, label: s.label }))}
                placeholder="Choose a status…"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="faq-product">Sub-product</Label>
            <SubProductPicker
              id="faq-product"
              value={form.productId}
              onChange={(picked) => set('productId', picked ? picked.productId : '')}
              scope={PICKER_RULES.faq.scope}
              notSoldSelectable={PICKER_RULES.faq.notSoldSelectable}
              placeholder="Optional - leave blank for a general question"
              clearable
            />
          </div>

          <div className="space-y-1.5">
            <Label>Assigned To</Label>
            <SearchableSelect
              value={form.assignedTo ?? ''}
              onChange={(v) => set('assignedTo', v)}
              options={employees.map((e) => ({ value: e.id, label: e.name }))}
              placeholder="Optional…"
            />
          </div>

          <fieldset className="space-y-3 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium text-foreground">Customer portal</legend>
            <div className="flex items-start gap-3">
              <Switch
                id="faq-portal-visible"
                checked={form.portalVisible === true}
                aria-describedby="faq-portal-visible-help"
                onChange={(e) => set('portalVisible', e.target.checked)}
              />
              <div>
                <Label htmlFor="faq-portal-visible">Show in the customer portal</Label>
                <p id="faq-portal-visible-help" className="mt-0.5 text-xs text-muted-foreground">
                  {form.portalVisible && form.status !== 'Published' ? 'Customers will see it once the status is Published.' : 'Customers see it only while the status is Published.'}
                </p>
              </div>
            </div>
            <ProductPicker
              id="faq-portal-product"
              label="Product it is for"
              options={portalProducts}
              current={faq?.productMasterId ? { id: Number(faq.productMasterId), name: faq.productMasterName ?? `Product ${faq.productMasterId}` } : null}
              value={form.productMasterId ?? ''}
              onChange={(v) => set('productMasterId', v)}
            />
            <p className="text-xs text-muted-foreground">With no product, every customer sees it. With one, only customers who have that product.</p>
          </fieldset>

          <CustomFieldsSection
            entity="crm_faqs"
            surface={faq ? 'edit' : 'create'}
            recordId={faq ? Number(faq.id) : null}
            fields={custom.fields}
            values={custom.values}
            onChange={custom.setValues}
            errors={custom.errors}
          />

          {error && <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={submitting || !form.question?.trim() || !form.answer?.trim()}>
            {submitting ? 'Saving…' : faq ? 'Save Changes' : 'Create FAQ'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
