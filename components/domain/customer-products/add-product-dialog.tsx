'use client'

/** Adding a product by hand: a won deal adds it by itself, so this is for what was bought before or outside a deal. */

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field, NativeSelect } from '@/components/shared/scaffolds'
import { errorMessage, localToday } from '@/lib/customer-products/format'
import { useProductChoices } from '@/lib/product-picker/use-product-choices'
import { customerProductsService } from '@/services/crm/customer-products'
import type { LaravelContext } from '@/lib/laravel-context'
import type { CustomerProductDetail } from '@/types/customer-products'

export function AddProductDialog({ open, onOpenChange, context, organizationId, organizationName, employees, onAdded }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  context: LaravelContext
  organizationId: string
  organizationName: string
  employees: { id: string; name: string }[]
  onAdded: (detail: CustomerProductDetail, message: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <AddForm context={context} organizationId={organizationId} organizationName={organizationName} employees={employees} onAdded={onAdded} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function AddForm({ context, organizationId, organizationName, employees, onAdded, onCancel }: {
  context: LaravelContext
  organizationId: string
  organizationName: string
  employees: { id: string; name: string }[]
  onAdded: (detail: CustomerProductDetail, message: string) => void
  onCancel: () => void
}) {
  const products = useProductChoices(true)
  const [productId, setProductId] = useState('')
  const [purchasedOn, setPurchasedOn] = useState(() => localToday())
  const [ownerId, setOwnerId] = useState('')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!productId) { setProblem('Choose a product.'); return }
    setProblem('')
    setSaving(true)
    try {
      const response = await customerProductsService.create(context, {
        organizationId,
        productId,
        ...(purchasedOn ? { purchasedOn } : {}),
        ...(ownerId ? { ownerId } : {}),
      })
      onAdded(response.data, response.message || 'Product added.')
    } catch (error) {
      setProblem(errorMessage(error, 'The product could not be added.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>Add product</DialogTitle>
        <DialogDescription>What {organizationName} bought. A won deal with a product adds it by itself.</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <Field label="Product" required hint={products.length === 0 ? 'No products are available to choose yet.' : undefined}>
          {(control) => (
            <NativeSelect {...control} value={productId} onChange={(event) => setProductId(event.target.value)}>
              <option value="">Choose a product</option>
              {products.map((product) => <option key={product.id} value={String(product.id)}>{product.kind === 'product' ? product.name : product.label}</option>)}
            </NativeSelect>
          )}
        </Field>
        <Field label="Bought on">{(control) => <Input {...control} type="date" value={purchasedOn} onChange={(event) => setPurchasedOn(event.target.value)} />}</Field>
        <Field label="Owner" hint="Can be chosen later.">
          {(control) => (
            <NativeSelect {...control} value={ownerId} onChange={(event) => setOwnerId(event.target.value)}>
              <option value="">Not chosen</option>
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </NativeSelect>
          )}
        </Field>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </div>
      <DialogFooter className="pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add product'}</Button>
      </DialogFooter>
    </form>
  )
}
