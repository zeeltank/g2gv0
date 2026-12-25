'use client'

import { useQueryClient } from '@tanstack/react-query'
import { Send } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { portalRequest, PortalError } from '@/lib/portal/client'
import { clearDraft, readDraft, writeDraft } from '@/lib/portal/drafts'
import { flag } from '@/lib/portal/format'
import { productTitle } from '@/lib/portal/product'
import { useMe, useProducts } from '@/lib/portal/queries'
import type { Me, ProductSummary, TicketDetail, TicketPriority } from '@/lib/portal/types'
import { checkRequest, fieldFromMessage, SUBJECT_MAX, TEXT_MAX, type FieldErrors } from '@/lib/portal/validation'
import { cn } from '@/lib/utils'
import { PortalButton, PortalInput, PortalSelect, PortalTextarea } from '../ui/controls'
import { Field, FieldError, FormError, focusField } from '../ui/field'
import { AttachmentPicker } from '../ui/files'
import { PageHeader } from '../ui/page'
import { ErrorBlock, LoadingBlock } from '../ui/states'
import { SupportUnavailable } from './support-view'

const BACK = { href: '/portal/support', label: 'All requests' }

const PRIORITIES: { value: TicketPriority; label: string; hint: string }[] = [
  { value: 'Normal', label: 'Normal', hint: 'It can wait a few days.' },
  { value: 'High', label: 'High', hint: 'It is holding up part of our work.' },
  { value: 'Urgent', label: 'Urgent', hint: 'Our work has stopped.' },
]

/** Which field the server's sentence is about, so the message sits beside it. */
function serverProblem(error: unknown): FieldErrors {
  if (!(error instanceof PortalError)) return { form: 'Your request was not sent. Please try again.' }
  if (error.status !== 422) return { form: `Your request was not sent. ${error.message}` }
  if (Object.keys(error.fields).length) return error.fields
  // "That product is not on your account.", "The selected priority is invalid.", "Files must be ... each."
  const field = fieldFromMessage(error.detail, ['subject', 'description', 'priority', 'product', 'files', 'file'])
  if (!field) return { form: error.message }
  return { [field === 'file' ? 'files' : field === 'product' ? 'productId' : field]: error.message }
}

export function NewRequestView({ productId, subject }: { productId: string; subject: string }) {
  const me = useMe()
  const products = useProducts()
  const header = (
    <PageHeader title="New request" back={BACK}>
      <p className="text-muted-foreground">Tell us what you need. You will see our replies here.</p>
    </PageHeader>
  )

  if (!me.data) {
    return (
      <>
        {header}
        {me.isError ? <ErrorBlock error={me.error} onRetry={() => me.refetch()} /> : <LoadingBlock label="Loading the form…" />}
      </>
    )
  }
  if (!flag(me.data.permissions.tickets)) {
    return (
      <>
        {header}
        <SupportUnavailable supplier={me.data.supplier.name} />
      </>
    )
  }

  return (
    <>
      {header}
      <RequestForm me={me.data} products={products.data ?? []} productId={productId} subject={subject} />
    </>
  )
}

function RequestForm({
  me,
  products,
  productId,
  subject,
}: {
  me: Me
  products: ProductSummary[]
  productId: string
  subject: string
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  // Kept per person and per starting point, so one person's words never fill another's form.
  const draftKey = `request:${me.contact.email ?? me.contact.mobile ?? ''}:${productId}:${subject}`
  const [values, setValues] = useState(() => ({
    subject,
    description: '',
    priority: 'Normal',
    productId,
    ...readDraft(draftKey),
  }))
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<FieldErrors>({})
  const [busy, setBusy] = useState(false)

  const update = (patch: Partial<typeof values>) => {
    const next = { ...values, ...patch }
    setValues(next)
    writeDraft(draftKey, next)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const found = checkRequest(values)
    setErrors(found)
    const first = found.subject ? 'subject' : found.description ? 'description' : null
    if (first) {
      document.getElementById(first)?.focus()
      return
    }

    const form = new FormData()
    form.set('subject', values.subject.trim())
    form.set('description', values.description.trim())
    form.set('priority', values.priority)
    if (values.productId) form.set('productId', values.productId)
    for (const file of files) form.append('files[]', file, file.name)

    setBusy(true)
    try {
      const ticket = await portalRequest<TicketDetail>('tickets', { method: 'POST', body: form })
      clearDraft(draftKey)
      void queryClient.invalidateQueries({ queryKey: ['portal'] })
      router.push(ticket?.id != null ? `/portal/support/${encodeURIComponent(String(ticket.id))}?sent=1` : '/portal/support')
    } catch (error) {
      const problem = serverProblem(error)
      setErrors(problem)
      setBusy(false)
      const field = ['subject', 'description', 'productId'].find((name) => problem[name])
      if (field) focusField(field)
    }
  }

  return (
    <form method="post" noValidate onSubmit={submit} className="space-y-5">
      <Field id="subject" label="What is it about?" hint="A short title." error={errors.subject}>
        {(control) => (
          <PortalInput {...control} name="subject" autoComplete="off" maxLength={SUBJECT_MAX} value={values.subject} onChange={(event) => update({ subject: event.target.value })} />
        )}
      </Field>
      <Field id="description" label="What happened, or what do you need?" error={errors.description}>
        {(control) => (
          <PortalTextarea
            {...control}
            name="description"
            autoComplete="off"
            rows={6}
            maxLength={TEXT_MAX}
            value={values.description}
            onChange={(event) => update({ description: event.target.value })}
          />
        )}
      </Field>

      {products.length > 0 && (
        <Field id="productId" label="Which product?" optional error={errors.productId}>
          {(control) => (
            <PortalSelect {...control} name="productId" value={values.productId} onChange={(event) => update({ productId: event.target.value })}>
              <option value="">Not about one product</option>
              {products.map((product) => (
                <option key={product.id} value={String(product.id)}>
                  {productTitle(product)}
                </option>
              ))}
            </PortalSelect>
          )}
        </Field>
      )}

      <fieldset className="space-y-2">
        <legend className="text-base font-medium">How urgent is it?</legend>
        {PRIORITIES.map((priority) => (
          <label
            key={priority.value}
            className={cn(
              'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring',
              values.priority === priority.value ? 'border-primary bg-primary/5' : 'border-input hover:border-primary/60',
            )}
          >
            <input
              type="radio"
              name="priority"
              value={priority.value}
              checked={values.priority === priority.value}
              onChange={() => update({ priority: priority.value })}
              className="size-5 shrink-0 accent-primary"
            />
            <span>
              <span className="block font-semibold">{priority.label}</span>
              <span className="block text-sm text-muted-foreground">{priority.hint}</span>
            </span>
          </label>
        ))}
        {errors.priority && <FieldError>{errors.priority}</FieldError>}
      </fieldset>

      <AttachmentPicker files={files} onChange={setFiles} error={errors.files} />

      <FormError>{errors.form}</FormError>
      <PortalButton type="submit" className="w-full sm:w-auto" busy={busy}>
        {!busy && <Send aria-hidden="true" />}
        {busy ? 'Sending…' : 'Send request'}
      </PortalButton>
    </form>
  )
}
