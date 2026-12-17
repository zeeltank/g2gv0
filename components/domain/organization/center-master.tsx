'use client'

import * as React from 'react'
import { MapPin, Pencil, Plus, Power, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DataTable, type Column } from '@/components/ui/data-table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SearchableSelect, type SearchableOption } from '@/components/ui/searchable-select'
import { StatusBadge } from '@/components/ui/status-badge'
import { Switch } from '@/components/ui/switch'
import { CustomFieldsSection } from '@/components/domain/fields/custom-fields-section'
import { getLaravelContext } from '@/lib/laravel-context'
import { useCustomFields } from '@/lib/fields/use-custom-fields'
import { cn } from '@/lib/utils'
import { centerService, type Center, type CenterInput } from '@/services/organization/centers'
import { employeeDirectoryService } from '@/services/organization/employee-directory'

type FormState = {
  name: string
  code: string
  address: string
  city: string
  state: string
  pincode: string
  phone: string
  email: string
  /** '0' = no manager. A string because the select works in strings. */
  head: string
  active: boolean
}

const EMPTY_FORM: FormState = {
  name: '',
  code: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  email: '',
  head: '0',
  active: true,
}

const NO_MANAGER = '0'

/** Plain summary of what still points at a center, or null when nothing does. */
function linkedSummary(center: Center | null) {
  if (!center) return null
  const departments = center.departments_count ?? 0
  const employees = center.employees_count ?? 0
  if (departments === 0 && employees === 0) return null
  const part = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  return [departments ? part(departments, 'department') : '', employees ? part(employees, 'employee') : ''].filter(Boolean).join(' and ')
}

/**
 * Centers: an institute admin adds the places inside their institute (Adajan, Pal, Savarkundla...). A center is not a separate institute: it has no
 * login or rights of its own. Departments and employees are linked to a center from Department Management and Employee Directory.
 */
export function CenterMaster() {
  const context = React.useMemo(() => getLaravelContext(), [])

  const [centers, setCenters] = React.useState<Center[]>([])
  const [managers, setManagers] = React.useState<SearchableOption[]>([])
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState('')
  const [notice, setNotice] = React.useState('')

  const [editing, setEditing] = React.useState<Center | null>(null)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [form, setForm] = React.useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = React.useState(false)
  const [formError, setFormError] = React.useState('')

  const [deleting, setDeleting] = React.useState<Center | null>(null)
  const [deleteBusy, setDeleteBusy] = React.useState(false)
  const custom = useCustomFields({
    entity: 'org_locations',
    surface: editing ? 'edit' : 'create',
    recordId: editing?.id ?? null,
    enabled: dialogOpen,
  })

  // The fetch lives inside the effect (no setState in its synchronous part); a bump of `reloadKey` runs it again.
  const [reloadKey, setReloadKey] = React.useState(0)
  const load = React.useCallback(() => {
    setLoading(true)
    setError('')
    setReloadKey((key) => key + 1)
  }, [])

  React.useEffect(() => {
    let cancelled = false
    centerService
      .list(context)
      .then((response) => {
        if (!cancelled) setCenters(response?.data ?? [])
      })
      .catch((cause) => {
        if (cancelled) return
        setError(cause instanceof Error ? cause.message : 'Failed to load centers.')
        setCenters([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [context, reloadKey])

  // The manager picker uses the employees of this institute. A failure here only costs the picker, never the screen.
  React.useEffect(() => {
    let cancelled = false
    employeeDirectoryService
      .referenceData(context)
      .then((response) => {
        if (cancelled) return
        const list = response?.data?.managers ?? []
        setManagers([
          { value: NO_MANAGER, label: 'No manager' },
          ...list.map((m) => ({
            value: String(m.id),
            label: [m.first_name, m.last_name].filter(Boolean).join(' ') || `Employee ${m.id}`,
            hint: m.employee_no,
          })),
        ])
      })
      .catch(() => {
        if (!cancelled) setManagers([{ value: NO_MANAGER, label: 'No manager' }])
      })
    return () => {
      cancelled = true
    }
  }, [context])

  function openCreate() {
    setEditing(null)
    setForm(EMPTY_FORM)
    setFormError('')
    setDialogOpen(true)
  }

  function openEdit(center: Center) {
    setEditing(center)
    setForm({
      name: center.name,
      code: center.code ?? '',
      address: center.address ?? '',
      city: center.city ?? '',
      state: center.state ?? '',
      pincode: center.pincode ?? '',
      phone: center.phone ?? '',
      email: center.email ?? '',
      head: center.head_user_id ? String(center.head_user_id) : NO_MANAGER,
      active: Number(center.status) === 1,
    })
    setFormError('')
    setDialogOpen(true)
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')

    if (!form.name.trim()) return setFormError('Give the center a name.')
    if (custom.loading) return setFormError('Loading additional details. Please wait a moment.')
    if (!custom.validate()) return setFormError('Some additional details need attention.')

    const payload: CenterInput = {
      name: form.name.trim(),
      code: form.code.trim() || null,
      address: form.address.trim() || null,
      city: form.city.trim() || null,
      state: form.state.trim() || null,
      pincode: form.pincode.trim() || null,
      phone: form.phone.trim() || null,
      email: form.email.trim() || null,
      head_user_id: form.head !== NO_MANAGER ? Number(form.head) : null,
      status: form.active ? 1 : 0,
      ...(Object.keys(custom.payload).length > 0 ? { custom_fields: custom.payload } : {}),
    }

    setSaving(true)
    try {
      const response = editing
        ? await centerService.update(context, editing.id, payload)
        : await centerService.create(context, payload)
      setDialogOpen(false)
      load()
      setNotice(response?.message || 'Saved.')
    } catch (cause) {
      // E.g. "A center named Adajan already exists." - kept inside the dialog, next to the field.
      custom.applyServerErrors(cause instanceof Error ? cause : null)
      setFormError(cause instanceof Error ? cause.message : 'Could not save the center.')
    } finally {
      setSaving(false)
    }
  }

  /** One click to hide a center from the pickers (or bring it back). Links stay; nothing is deleted. */
  async function toggleActive(center: Center) {
    const makeActive = Number(center.status) !== 1
    try {
      await centerService.update(context, center.id, {
        name: center.name,
        code: center.code,
        address: center.address,
        city: center.city,
        state: center.state,
        pincode: center.pincode,
        phone: center.phone,
        email: center.email,
        head_user_id: center.head_user_id,
        status: makeActive ? 1 : 0,
      })
      load()
      setNotice(makeActive ? `${center.name} is active again.` : `${center.name} is inactive: it no longer appears in pickers.`)
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Could not change the center.')
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      const response = await centerService.remove(context, deleting.id)
      setDeleting(null)
      load()
      setNotice(response?.message || 'Center deleted.')
    } catch (cause) {
      // The server refuses while departments or employees point at the center and says how many; shown on the page, and the dialog closes so the
      // message is not hidden behind it.
      setDeleting(null)
      setNotice(cause instanceof Error ? cause.message : 'Could not delete the center.')
    } finally {
      setDeleteBusy(false)
    }
  }

  const columns: Column<Center>[] = [
    {
      id: 'name',
      header: 'Center',
      render: (_, row) => (
        <div className="flex flex-col">
          <span className="font-semibold text-foreground">{row.name}</span>
          {row.code && <span className="text-xs text-muted-foreground">{row.code}</span>}
        </div>
      ),
    },
    {
      id: 'city',
      header: 'Place',
      render: (_, row) => {
        const place = [row.city, row.state].filter(Boolean).join(', ')
        return <span className="text-sm text-muted-foreground">{place || '—'}</span>
      },
    },
    {
      id: 'head_name',
      header: 'Manager',
      render: (_, row) => <span className="text-sm">{row.head_name || '—'}</span>,
    },
    {
      id: 'departments_count',
      header: 'Departments',
      render: (_, row) => <span className="text-sm font-medium">{row.departments_count ?? 0}</span>,
    },
    {
      id: 'employees_count',
      header: 'People',
      render: (_, row) => <span className="text-sm font-medium">{row.employees_count ?? 0}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      render: (_, row) => {
        const active = Number(row.status) === 1
        return <StatusBadge status={active ? 'Active' : 'Inactive'} variant={active ? 'active' : 'inactive'} />
      },
    },
    {
      id: 'id',
      header: 'Action',
      render: (_, row) => {
        const active = Number(row.status) === 1
        return (
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => openEdit(row)} aria-label={`Edit ${row.name}`} className="cursor-pointer">
              <Pencil className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void toggleActive(row)}
              aria-label={active ? `Deactivate ${row.name}` : `Activate ${row.name}`}
              title={active ? 'Deactivate' : 'Activate'}
              className="cursor-pointer"
            >
              <Power className={cn('size-4', !active && 'text-muted-foreground')} />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setDeleting(row)}
              aria-label={`Delete ${row.name}`}
              className="cursor-pointer text-destructive hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        )
      },
    },
  ]

  const linked = linkedSummary(deleting)

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 space-y-6 duration-500 ease-out">
      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border/50 bg-card/50 p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <MapPin className="size-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-foreground">Centers</h2>
            <p className="text-xs text-muted-foreground">
              {loading ? 'Loading...' : `${centers.length} center${centers.length === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={load} disabled={loading} className="cursor-pointer">
            <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} /> Refresh
          </Button>
          <Button size="sm" onClick={openCreate} className="cursor-pointer rounded-md px-5 shadow-sm">
            <Plus className="mr-2 h-4 w-4" /> Add Center
          </Button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{notice}</div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3">
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={load}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
          </Button>
        </div>
      )}

      <Card className="rounded-2xl border-border/50 bg-card/50 shadow-xs">
        <CardContent className="p-0">
          <DataTable
            columns={columns}
            data={centers}
            isLoading={loading}
            getRowId={(row) => String(row.id)}
            emptyState={
              error ? null : (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  <p>No centers yet. Add the places inside this institute, e.g. Adajan and Pal. People and departments are linked to them afterwards.</p>
                  <Button size="sm" className="mt-3" onClick={openCreate}>
                    <Plus className="mr-2 h-4 w-4" /> Add the first center
                  </Button>
                </div>
              )
            }
            className="overflow-visible rounded-none border-0 [&_th]:bg-transparent [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wider [&_td]:py-4"
          />
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={(open) => !saving && setDialogOpen(open)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Center' : 'Add Center'}</DialogTitle>
            <DialogDescription>
              A center is a place inside this institute. Departments are linked to a center in Department Management, and employees when they are added.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={save} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2 sm:col-span-2">
                <Label>Center Name</Label>
                <Input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Adajan" maxLength={191} required />
              </div>
              <div className="space-y-2">
                <Label>Code</Label>
                <Input value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="e.g. SRT-ADJ" maxLength={50} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Address</Label>
              <Input value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Optional" maxLength={500} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label>City</Label>
                <Input value={form.city} onChange={(e) => set('city', e.target.value)} maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label>State</Label>
                <Input value={form.state} onChange={(e) => set('state', e.target.value)} maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label>Pincode</Label>
                <Input value={form.pincode} onChange={(e) => set('pincode', e.target.value)} maxLength={20} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Phone</Label>
                <Input value={form.phone} onChange={(e) => set('phone', e.target.value)} maxLength={30} />
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} maxLength={191} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Center Manager</Label>
              <SearchableSelect
                options={managers.length ? managers : [{ value: NO_MANAGER, label: 'No manager' }]}
                value={form.head}
                onChange={(value) => set('head', value)}
                placeholder="No manager"
                searchPlaceholder="Search employees…"
                aria-label="Center manager"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <Switch checked={form.active} onChange={(e) => set('active', e.target.checked)} />
              <span>
                Active
                <span className="block text-xs text-muted-foreground">
                  Inactive centers cannot be chosen for anyone new; departments and people already linked keep it.
                </span>
              </span>
            </label>

            <CustomFieldsSection
              entity="org_locations"
              surface={editing ? 'edit' : 'create'}
              recordId={editing?.id ?? null}
              fields={custom.fields}
              values={custom.values}
              onChange={custom.setValues}
              errors={custom.errors}
            />

            {formError && <p className="text-sm text-destructive">{formError}</p>}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || custom.loading}>
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Add Center'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && !deleteBusy && setDeleting(null)}
        title={`Delete "${deleting?.name ?? ''}"?`}
        description={
          linked
            ? `This center still has ${linked}, so it cannot be deleted. Move them first, or set the center to Inactive instead.`
            : 'This removes the center from the list. It cannot be undone.'
        }
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}
