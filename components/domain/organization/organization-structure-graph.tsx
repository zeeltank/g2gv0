'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Building2,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  FolderTree,
  MapPin,
  Network,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import {
  orgStructureService,
  type OrgStructureCenter,
  type OrgStructureData,
  type OrgStructureDepartment,
  type OrgStructureEmployee,
  type OrgStructureInstitute,
} from '@/services/organization/structure'

type TreeProps = { expanded: Set<string>; toggle: (key: string) => void; search: string; onSelect: (item: SelectedItem) => void }
type SelectedItem = { kind: 'institute' | 'center' | 'department' | 'employee'; label: string; subtitle?: string; people?: number }

function initials(value: string) {
  return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

function Toggle({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`} aria-expanded={open} className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button>
}

function NodeCard({ kind, icon: Icon, title, subtitle, people, badge, selected, onClick, children }: { kind: string; icon: typeof Network; title: string; subtitle?: string; people?: number; badge?: ReactNode; selected?: boolean; onClick?: () => void; children?: ReactNode }) {
  return <div className={cn('relative flex min-h-14 items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm transition-colors', selected && 'border-primary bg-primary/[0.03] shadow-[0_0_0_3px_rgba(37,99,235,0.12)]')}><span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', kind === 'group' ? 'bg-primary text-primary-foreground' : kind === 'institute' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : kind === 'center' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : kind === 'department' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'bg-violet-500/10 text-violet-600 dark:text-violet-400')}><Icon className="size-4" aria-hidden="true" /></span><button type="button" onClick={onClick} className="min-w-0 flex-1 text-left focus-visible:outline-none"><span className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-semibold text-foreground">{title}</span>{badge}</span>{subtitle && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle}</span>}</button>{people !== undefined && <span className="hidden shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-1 text-[11px] font-medium text-muted-foreground sm:inline-flex"><Users className="size-3" />{people}</span>}{children}</div>
}

function departmentTree(items: OrgStructureDepartment[]) {
  const byId = new Map(items.map((item) => [item.id, item]))
  const children = new Map<number, OrgStructureDepartment[]>()
  const roots: OrgStructureDepartment[] = []
  for (const item of items) {
    const parent = item.parent_id > 0 ? byId.get(item.parent_id) : undefined
    if (!parent || parent.id === item.id) roots.push(item)
    else children.set(parent.id, [...(children.get(parent.id) ?? []), item])
  }
  return { roots, children }
}

function EmployeeRows({ departmentId, context, onSelect }: { departmentId: number; context: ReturnType<typeof getLaravelContext>; onSelect: (item: SelectedItem) => void }) {
  const query = useQuery({ queryKey: ['organization-structure-employees', context.token, context.subInstituteId, departmentId], queryFn: () => orgStructureService.employees(context, departmentId), staleTime: 60_000 })
  if (query.isPending) return <div className="ml-10 border-l border-violet-500/20 py-2 pl-4 text-xs text-muted-foreground">Loading employees...</div>
  if (query.isError) return <div className="ml-10 border-l border-violet-500/20 py-2 pl-4 text-xs text-destructive">Could not load employees.</div>
  if (!query.data?.data.length) return <div className="ml-10 border-l border-violet-500/20 py-2 pl-4 text-xs text-muted-foreground">No active employees assigned.</div>
  return <div className="ml-10 space-y-1 border-l border-violet-500/20 py-2 pl-4">{query.data.data.map((employee) => <EmployeeRow key={employee.id} employee={employee} onSelect={onSelect} />)}</div>
}

function EmployeeRow({ employee, onSelect }: { employee: OrgStructureEmployee; onSelect: (item: SelectedItem) => void }) {
  return <button type="button" onClick={() => onSelect({ kind: 'employee', label: employee.full_name, subtitle: employee.jobrole || employee.employee_no || undefined, people: 1 })} className="flex w-full max-w-[420px] items-center gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-2 text-left hover:border-violet-300 hover:bg-violet-500/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-violet-500/10 text-[10px] font-semibold text-violet-600 dark:text-violet-400">{initials(employee.full_name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium text-foreground">{employee.full_name}</span><span className="block truncate text-[11px] text-muted-foreground">{employee.jobrole || employee.employee_no || 'Employee'}</span></span><span className="text-[10px] text-muted-foreground">{employee.employee_no || ''}</span></button>
}

function DepartmentBranch({ department, childrenMap, scope, context, expanded, toggle, search, onSelect }: { department: OrgStructureDepartment; childrenMap: Map<number, OrgStructureDepartment[]>; scope: string; context: ReturnType<typeof getLaravelContext>; expanded: Set<string>; toggle: (key: string) => void; search: string; onSelect: (item: SelectedItem) => void }) {
  const key = `department:${department.id}`
  const children = childrenMap.get(department.id) ?? []
  const open = expanded.has(key)
  const matches = !search || department.name.toLowerCase().includes(search) || scope.toLowerCase().includes(search)
  if (!matches && !children.some((child) => child.name.toLowerCase().includes(search))) return null
  return <div className="tree-branch tree-department"><div className="flex items-center gap-1"><Toggle open={open} label={department.name} onClick={() => toggle(key)} /><NodeCard kind="department" icon={FolderTree} title={department.name} subtitle={scope} people={department.employees_count} onClick={() => onSelect({ kind: 'department', label: department.name, subtitle: scope, people: department.employees_count })} /></div>{open && <><EmployeeRows departmentId={department.id} context={context} onSelect={onSelect} />{children.length > 0 && <div className="ml-10 border-l border-amber-500/20 pl-4">{children.map((child) => <DepartmentBranch key={child.id} department={child} childrenMap={childrenMap} scope={scope} context={context} expanded={expanded} toggle={toggle} search={search} onSelect={onSelect} />)}</div>}</>}</div>
}

function CenterBranch({ center, instituteId, context, expanded, toggle, search, onSelect }: { center: OrgStructureCenter; instituteId: number; context: ReturnType<typeof getLaravelContext>; expanded: Set<string>; toggle: (key: string) => void; search: string; onSelect: (item: SelectedItem) => void }) {
  const key = `center:${instituteId}:${center.id}`
  const open = expanded.has(key)
  const tree = departmentTree(center.departments)
  if (search && !center.name.toLowerCase().includes(search) && !center.departments.some((department) => department.name.toLowerCase().includes(search))) return null
  return <div className="tree-branch tree-center"><div className="flex items-center gap-1"><Toggle open={open} label={center.name} onClick={() => toggle(key)} /><NodeCard kind="center" icon={MapPin} title={center.name} subtitle={center.code || 'Operating center'} people={center.employees_count} badge={center.status === 0 ? <Badge variant="muted" className="h-5 text-[10px]">Inactive</Badge> : undefined} onClick={() => onSelect({ kind: 'center', label: center.name, subtitle: center.code || 'Operating center', people: center.employees_count })} /></div>{open && <div className="ml-10 border-l border-emerald-500/20 pl-4">{tree.roots.map((department) => <DepartmentBranch key={department.id} department={department} childrenMap={tree.children} scope={center.name} context={context} expanded={expanded} toggle={toggle} search={search} onSelect={onSelect} />)}</div>}</div>
}

function InstituteBranch({ institute, root, context, expanded, toggle, search, onSelect }: { institute: OrgStructureInstitute; root?: boolean; context: ReturnType<typeof getLaravelContext>; expanded: Set<string>; toggle: (key: string) => void; search: string; onSelect: (item: SelectedItem) => void }) {
  const key = `institute:${institute.id}`
  const open = expanded.has(key)
  const wideTree = departmentTree(institute.institute_wide.departments)
  return <div className={cn('tree-branch', root ? 'tree-root' : 'tree-institute')}><div className="flex items-center gap-1"><Toggle open={open} label={institute.name} onClick={() => toggle(key)} /><NodeCard kind={root ? 'group' : 'institute'} icon={root ? Network : Building2} title={institute.name} subtitle={root ? 'Group institute' : institute.short_code || 'Branch institute'} people={institute.employees_count} badge={institute.is_parent ? <Badge variant="secondary" className="h-5 text-[10px]">Group admin</Badge> : institute.is_current ? <Badge variant="success" className="h-5 text-[10px]">Current</Badge> : undefined} selected={institute.is_current} onClick={() => onSelect({ kind: 'institute', label: institute.name, subtitle: root ? 'Group institute' : institute.short_code || 'Branch institute', people: institute.employees_count })} /></div>{open && <div className="ml-10 border-l-2 border-blue-500/20 pl-4">{institute.centers.map((center) => <CenterBranch key={center.id} center={center} instituteId={institute.id} context={context} expanded={expanded} toggle={toggle} search={search} onSelect={onSelect} />)}{wideTree.roots.length > 0 && <div className="tree-branch tree-center"><div className="flex items-center gap-1"><Toggle open={expanded.has(`wide:${institute.id}`)} label="Institute-wide" onClick={() => toggle(`wide:${institute.id}`)} /><NodeCard kind="center" icon={MapPin} title="Institute-wide" subtitle="No center assigned" people={institute.institute_wide.employees_count} onClick={() => onSelect({ kind: 'center', label: 'Institute-wide', subtitle: 'No center assigned', people: institute.institute_wide.employees_count })} /></div>{expanded.has(`wide:${institute.id}`) && <div className="ml-10 border-l border-emerald-500/20 pl-4">{wideTree.roots.map((department) => <DepartmentBranch key={department.id} department={department} childrenMap={wideTree.children} scope="Institute-wide" context={context} expanded={expanded} toggle={toggle} search={search} onSelect={onSelect} />)}</div>}</div>}{institute.unassigned_employees > 0 && <div className="ml-10 mt-2 flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground"><Users className="size-3.5" />{institute.unassigned_employees} people without a center</div>}</div>}</div>
}

export function OrganizationStructureGraph({ data }: { data: OrgStructureData }) {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(data.institutes.map((institute) => `institute:${institute.id}`)))
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<SelectedItem | null>(null)
  const toggle = (key: string) => setExpanded((previous) => { const next = new Set(previous); if (next.has(key)) next.delete(key); else next.add(key); return next })
  const normalizedSearch = search.trim().toLowerCase()
  const root = data.institutes.find((institute) => institute.is_parent) ?? data.institutes[0]
  const children = data.institutes.filter((institute) => institute.id !== root?.id)
  const people = data.institutes.reduce((sum, institute) => sum + institute.employees_count, 0)
  const centers = data.institutes.reduce((sum, institute) => sum + institute.centers.length, 0)
  const departments = data.institutes.reduce((sum, institute) => sum + institute.centers.reduce((inner, center) => inner + center.departments_count, 0) + institute.institute_wide.departments_count, 0)
  const expandAll = () => setExpanded(new Set(data.institutes.flatMap((institute) => [`institute:${institute.id}`, ...institute.centers.map((center) => `center:${institute.id}:${center.id}`), `wide:${institute.id}`])) )
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Institutes', data.institutes.length], ['Centers', centers], ['Departments', departments], ['People', people]].map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-card px-3 py-2.5"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p></div>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-2"><div className="relative min-w-[240px] flex-1 sm:max-w-md"><Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search institutes, centers or departments" className="h-9 border-0 bg-muted/50 pl-8 shadow-none" aria-label="Search organization structure" /></div><div className="flex gap-1.5"><Button variant="ghost" size="sm" onClick={() => setExpanded(new Set())}><RotateCcw className="size-3.5" />Collapse all</Button><Button variant="outline" size="sm" onClick={expandAll}>Expand branches</Button></div></div>
    <div className="flex items-center gap-4 px-1 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" />Group institute</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-blue-500" />Institute</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-emerald-500" />Center</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" />Department</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-violet-500" />Employee</span></div>
    <div className="overflow-x-auto rounded-2xl border border-border bg-muted/[0.16] p-4 sm:p-6"><div className="min-w-[680px] pb-2">{root ? <InstituteBranch institute={root} root context={context} expanded={expanded} toggle={toggle} search={normalizedSearch} onSelect={setSelected} /> : <p className="p-8 text-center text-sm text-muted-foreground">No institutes found.</p>}{children.length > 0 && <div className="tree-children ml-10 border-l-2 border-blue-500/20 pl-4">{children.map((institute) => <InstituteBranch key={institute.id} institute={institute} context={context} expanded={expanded} toggle={toggle} search={normalizedSearch} onSelect={setSelected} />)}</div>}</div></div>
    {selected && <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4"><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{selected.kind}</p><h3 className="mt-1 font-semibold text-foreground">{selected.label}</h3><p className="mt-1 text-sm text-muted-foreground">{selected.subtitle}</p></div><Button variant="ghost" size="sm" onClick={() => setSelected(null)}>Close</Button></div>{selected.people !== undefined && <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"><Users className="size-4" />{selected.people} people</p>}</div>}
    <style jsx>{`\n      .tree-branch { position: relative; }\n      .tree-branch:not(.tree-root)::before { content: ''; position: absolute; left: -17px; top: 28px; width: 17px; border-top: 1px solid hsl(var(--border)); }\n      .tree-root > .flex > .rounded-xl { border-top: 3px solid hsl(var(--primary)); }\n      .tree-institute > .flex > .rounded-xl { border-top: 3px solid #3b82f6; }\n      .tree-center > .flex > .rounded-xl { border-top: 3px solid #10b981; }\n      .tree-department > .flex > .rounded-xl { border-top: 3px solid #f59e0b; }\n    `}</style>\n  </div>
}
