'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import dagre from '@dagrejs/dagre'
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  Building2,
  CircleUserRound,
  FolderTree,
  MapPin,
  Maximize2,
  Network,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import {
  type OrgStructureData,
  type OrgStructureDepartment,
  type OrgStructureEmployee,
  orgStructureService,
} from '@/services/organization/structure'

type Kind = 'organization' | 'institute' | 'center' | 'department' | 'employee'
type GraphData = {
  kind: Kind
  label: string
  subtitle?: string
  count?: number
  status?: number
  current?: boolean
  role?: string | null
  onSelect?: (id: string) => void
  selected?: boolean
}
type GraphNode = Node<GraphData>

const nodeTypes = { graph: StructureNode }

const levelStyles: Record<Kind, { border: string; icon: string; dot: string; label: string }> = {
  organization: { border: 'border-l-primary', icon: 'bg-primary text-primary-foreground', dot: 'bg-primary', label: 'Organization' },
  institute: { border: 'border-l-blue-500', icon: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', dot: 'bg-blue-500', label: 'Institute' },
  center: { border: 'border-l-emerald-500', icon: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500', label: 'Center' },
  department: { border: 'border-l-amber-500', icon: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', dot: 'bg-amber-500', label: 'Department' },
  employee: { border: 'border-l-violet-500', icon: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', dot: 'bg-violet-500', label: 'Employee' },
}

function initials(value: string) {
  return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

function StructureNode({ id, data }: NodeProps<GraphNode>) {
  const style = levelStyles[data.kind]
  const isEmployee = data.kind === 'employee'
  const Icon = data.kind === 'organization' ? Network : data.kind === 'institute' ? Building2 : data.kind === 'center' ? MapPin : data.kind === 'department' ? FolderTree : CircleUserRound

  return (
    <button
      type="button"
      onClick={() => data.onSelect?.(id)}
      aria-label={`${style.label}: ${data.label}`}
      aria-pressed={data.selected}
      className={cn(
        'group relative w-[248px] overflow-hidden rounded-xl border border-border border-l-4 bg-card px-3.5 py-3 text-left shadow-[0_3px_12px_rgba(15,23,42,0.06)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(15,23,42,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        style.border,
        isEmployee && 'w-[218px] rounded-lg px-3 py-2.5',
        data.selected && 'border-primary bg-primary/[0.03] shadow-[0_0_0_3px_rgba(37,99,235,0.14)]',
      )}
    >
      <Handle type="target" position={Position.Top} className="!size-2 !border-0 !bg-slate-300 dark:!bg-slate-600" />
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{style.label}</span>
        {data.current && <Badge variant="success" className="h-5 px-1.5 text-[10px]">Current</Badge>}
        {data.status === 0 && <Badge variant="muted" className="h-5 px-1.5 text-[10px]">Inactive</Badge>}
      </div>
      <div className="flex items-center gap-2.5">
        <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', style.icon, isEmployee && 'size-8 rounded-full')}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-5 text-foreground">{data.label}</span>
          {data.subtitle && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{data.subtitle}</span>}
          {data.role && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{data.role}</span>}
        </span>
      </div>
      {data.count !== undefined && <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2 py-1 text-[11px] font-medium text-muted-foreground"><Users className="size-3" aria-hidden="true" />{data.count} people</span>}
      <Handle type="source" position={Position.Bottom} className="!size-2 !border-0 !bg-slate-300 dark:!bg-slate-600" />
    </button>
  )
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

function addDepartments(scope: string, items: OrgStructureDepartment[], parent: string, expanded: Set<string>, employees: Map<number, OrgStructureEmployee[]>, onSelect: (id: string) => void, nodes: GraphNode[], edges: Edge[]) {
  const tree = departmentTree(items)
  const visit = (department: OrgStructureDepartment, parentId: string) => {
    const id = `department:${department.id}`
    nodes.push({ id, type: 'graph', data: { kind: 'department', label: department.name, subtitle: scope, count: department.employees_count, onSelect }, position: { x: 0, y: 0 } })
    edges.push({ id: `${parentId}->${id}`, source: parentId, target: id, type: 'smoothstep' })
    if (expanded.has(id)) {
      for (const person of employees.get(department.id) ?? []) {
        const employeeId = `employee:${person.id}`
        nodes.push({ id: employeeId, type: 'graph', data: { kind: 'employee', label: person.full_name || 'Unnamed employee', subtitle: person.employee_no || undefined, role: person.jobrole, onSelect }, position: { x: 0, y: 0 } })
        edges.push({ id: `${id}->${employeeId}`, source: id, target: employeeId, type: 'smoothstep' })
      }
    }
    for (const child of tree.children.get(department.id) ?? []) visit(child, id)
  }
  tree.roots.forEach((root) => visit(root, parent))
}

function makeGraph(data: OrgStructureData, expanded: Set<string>, employees: Map<number, OrgStructureEmployee[]>, onSelect: (id: string) => void) {
  const nodes: GraphNode[] = []
  const edges: Edge[] = []
  const organization = `organization:${data.organization?.id ?? 'root'}`
  const people = data.institutes.reduce((sum, institute) => sum + institute.employees_count, 0)
  nodes.push({ id: organization, type: 'graph', data: { kind: 'organization', label: data.organization?.name || 'Organization', subtitle: 'Parent company', count: people, onSelect }, position: { x: 0, y: 0 } })
  for (const institute of data.institutes) {
    const instituteId = `institute:${institute.id}`
    nodes.push({ id: instituteId, type: 'graph', data: { kind: 'institute', label: institute.name, subtitle: institute.short_code || 'Branch institute', count: institute.employees_count, current: institute.is_current, onSelect }, position: { x: 0, y: 0 } })
    edges.push({ id: `${organization}->${instituteId}`, source: organization, target: instituteId, type: 'smoothstep' })
    for (const center of institute.centers) {
      const centerId = `center:${institute.id}:${center.id}`
      nodes.push({ id: centerId, type: 'graph', data: { kind: 'center', label: center.name, subtitle: center.code || 'Operating center', count: center.employees_count, status: center.status, onSelect }, position: { x: 0, y: 0 } })
      edges.push({ id: `${instituteId}->${centerId}`, source: instituteId, target: centerId, type: 'smoothstep' })
      addDepartments(center.name, center.departments, centerId, expanded, employees, onSelect, nodes, edges)
    }
    const wide = institute.institute_wide.departments
    if (wide.length || institute.institute_wide.employees_count) {
      const wideId = `wide:${institute.id}`
      nodes.push({ id: wideId, type: 'graph', data: { kind: 'center', label: 'Institute-wide', subtitle: 'No center assigned', count: institute.institute_wide.employees_count, onSelect }, position: { x: 0, y: 0 } })
      edges.push({ id: `${instituteId}->${wideId}`, source: instituteId, target: wideId, type: 'smoothstep' })
      addDepartments('Institute-wide', wide, wideId, expanded, employees, onSelect, nodes, edges)
    }
  }
  return { nodes, edges }
}

function layout(nodes: GraphNode[], edges: Edge[]) {
  const graph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}))
  graph.setGraph({ rankdir: 'TB', ranksep: 86, nodesep: 34, marginx: 42, marginy: 36 })
  nodes.forEach((node) => graph.setNode(node.id, { width: node.data.kind === 'employee' ? 218 : 248, height: node.data.kind === 'employee' ? 108 : 132 }))
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target))
  dagre.layout(graph)
  return nodes.map((node) => {
    const width = node.data.kind === 'employee' ? 218 : 248
    const height = node.data.kind === 'employee' ? 108 : 132
    const point = graph.node(node.id)
    return { ...node, position: { x: point.x - width / 2, y: point.y - height / 2 } }
  })
}

function MobileTree({ data, onSelect }: { data: OrgStructureData; onSelect: (id: string) => void }) {
  return <div className="space-y-2 md:hidden" role="tree" aria-label="Organization hierarchy"><div className="rounded-xl border border-border bg-card p-3" role="treeitem" aria-selected="false"><button type="button" className="flex w-full items-center gap-2 text-left font-semibold" onClick={() => onSelect(`organization:${data.organization?.id ?? 'root'}`)}><Network className="size-4 text-primary" />{data.organization?.name || 'Organization'}</button><div className="mt-3 space-y-2 border-l-2 border-primary/20 pl-3">{data.institutes.map((institute) => <div key={institute.id} role="treeitem" aria-selected="false" className="rounded-lg border border-border/70 bg-muted/20 p-2.5"><button type="button" className="flex w-full items-center justify-between gap-2 text-left font-medium" onClick={() => onSelect(`institute:${institute.id}`)}><span className="flex items-center gap-2"><Building2 className="size-4 text-blue-500" />{institute.name}</span><span className="text-xs text-muted-foreground">{institute.employees_count}</span></button><div className="mt-2 space-y-1.5 border-l border-blue-500/20 pl-3">{institute.centers.map((center) => <div key={center.id}><button type="button" className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-sm" onClick={() => onSelect(`center:${institute.id}:${center.id}`)}><span className="flex items-center gap-2"><MapPin className="size-3.5 text-emerald-500" />{center.name}</span><span className="text-xs text-muted-foreground">{center.employees_count}</span></button><div className="space-y-1 pl-5">{center.departments.map((department) => <button key={department.id} type="button" className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs hover:bg-muted" onClick={() => onSelect(`department:${department.id}`)}><span className="flex items-center gap-1.5"><FolderTree className="size-3 text-amber-500" />{department.name}</span><span className="text-muted-foreground">{department.employees_count}</span></button>)}</div></div>)}</div></div>)}</div></div></div>
}

function GraphCanvas({ data }: { data: OrgStructureData }) {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const { fitView } = useReactFlow()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [employeeMap, setEmployeeMap] = useState<Map<number, OrgStructureEmployee[]>>(new Map())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [nodes, setNodes, onNodesChange] = useNodesState<GraphNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const selected = selectedId?.split(':')
  const departmentId = selected?.[0] === 'department' ? Number(selected[1]) : null
  const employeeQuery = useQuery({ queryKey: ['organization-structure-employees', context.token, context.subInstituteId, departmentId], queryFn: () => orgStructureService.employees(context, departmentId as number), enabled: !!departmentId && expanded.has(selectedId ?? '') && !employeeMap.has(departmentId), staleTime: 60_000 })
  const renderedEmployees = useMemo(() => departmentId && employeeQuery.data?.data ? new Map(employeeMap).set(departmentId, employeeQuery.data.data) : employeeMap, [departmentId, employeeMap, employeeQuery.data])
  const selectNode = useCallback((id: string) => { setSelectedId(id); if (id.startsWith('department:')) setExpanded((previous) => new Set(previous).add(id)) }, [])

  useEffect(() => {
    const graph = makeGraph(data, expanded, renderedEmployees, selectNode)
    const query = search.trim().toLowerCase()
    const match = query ? graph.nodes.find((node) => node.data.label.toLowerCase().includes(query)) : undefined
    setNodes(layout(graph.nodes, graph.edges).map((node) => ({ ...node, data: { ...node.data, selected: node.id === selectedId || node.id === match?.id } })))
    setEdges(graph.edges)
  }, [data, expanded, renderedEmployees, search, selectedId, selectNode, setEdges, setNodes])

  const selectedNode = selectedId ? nodes.find((node) => node.id === selectedId) : undefined
  const instituteCount = data.institutes.length
  const centerCount = data.institutes.reduce((sum, institute) => sum + institute.centers.length, 0)
  const departmentCount = data.institutes.reduce((sum, institute) => sum + institute.centers.reduce((inner, center) => inner + center.departments_count, 0) + institute.institute_wide.departments_count, 0)
  const peopleCount = data.institutes.reduce((sum, institute) => sum + institute.employees_count, 0)

  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Institutes', instituteCount, 'blue'], ['Centers', centerCount, 'emerald'], ['Departments', departmentCount, 'amber'], ['People', peopleCount, 'violet']].map(([label, value, color]) => <div key={label} className="rounded-xl border border-border bg-card px-3 py-2.5"><p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p><p className={cn('mt-1 text-xl font-semibold tabular-nums', color === 'blue' && 'text-blue-600 dark:text-blue-400', color === 'emerald' && 'text-emerald-600 dark:text-emerald-400', color === 'amber' && 'text-amber-600 dark:text-amber-400', color === 'violet' && 'text-violet-600 dark:text-violet-400')}>{value}</p></div>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-2"><div className="relative min-w-[240px] flex-1 sm:max-w-sm"><Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a branch, center, department..." className="h-9 border-0 bg-muted/50 pl-8 shadow-none" aria-label="Search organization structure" /></div><div className="flex gap-1.5"><Button variant="ghost" size="sm" onClick={() => { setExpanded(new Set()); setEmployeeMap(new Map()); setSelectedId(null); setSearch(''); fitView({ padding: 0.2, duration: 300 }) }}><RotateCcw className="size-3.5" />Reset</Button><Button variant="outline" size="sm" onClick={() => fitView({ padding: 0.2, duration: 300 })}><Maximize2 className="size-3.5" />Fit view</Button></div></div>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground" aria-label="Graph legend">{(['organization', 'institute', 'center', 'department', 'employee'] as Kind[]).map((kind) => <span key={kind} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', levelStyles[kind].dot)} />{levelStyles[kind].label}</span>)}</div>
    <div className="md:hidden"><MobileTree data={data} onSelect={selectNode} /></div>
    <div className="relative hidden h-[680px] overflow-hidden rounded-2xl border border-border bg-[radial-gradient(circle_at_1px_1px,hsl(var(--border)/0.35)_1px,transparent_0)] [background-size:24px_24px] md:block" role="img" aria-label="Interactive organization hierarchy graph"><ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} fitView minZoom={0.2} maxZoom={1.5} onlyRenderVisibleElements defaultEdgeOptions={{ type: 'smoothstep', style: { stroke: 'hsl(var(--border))', strokeWidth: 1.5 } }}><Background color="transparent" /><Controls position="bottom-left" /><MiniMap nodeColor={(node) => levelStyles[(node.data?.kind as Kind) || 'organization'].dot === 'bg-violet-500' ? '#8b5cf6' : levelStyles[(node.data?.kind as Kind) || 'organization'].dot === 'bg-emerald-500' ? '#10b981' : levelStyles[(node.data?.kind as Kind) || 'organization'].dot === 'bg-amber-500' ? '#f59e0b' : '#2563eb'} position="bottom-right" pannable zoomable /></ReactFlow>
      {selectedNode && <aside className="absolute right-4 top-4 z-10 w-[min(330px,calc(100%-2rem))] rounded-2xl border border-border bg-card/95 p-4 shadow-xl backdrop-blur" aria-label="Selected structure item"><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{levelStyles[selectedNode.data.kind].label}</p><h3 className="mt-1 text-base font-semibold text-foreground">{selectedNode.data.label}</h3></div><Button variant="ghost" size="icon-sm" onClick={() => setSelectedId(null)} aria-label="Close details"><X className="size-4" /></Button></div><div className="mt-4 space-y-2 border-t border-border pt-3 text-sm text-muted-foreground">{selectedNode.data.subtitle && <p>{selectedNode.data.subtitle}</p>}{selectedNode.data.count !== undefined && <p className="flex items-center gap-2"><Users className="size-4" />{selectedNode.data.count} people</p>}{selectedNode.data.role && <p>{selectedNode.data.role}</p>}</div>{selectedNode.data.kind === 'department' && <Button size="sm" className="mt-4" onClick={() => setExpanded((previous) => new Set(previous).add(selectedNode.id))}>{employeeQuery.isPending ? 'Loading people...' : 'Show people'}</Button>}</aside>}
    </div>
    <p className="px-1 text-xs text-muted-foreground">Click any node to inspect it. Select a department and choose “Show people” to reveal its employees.</p>
  </div>
}

export function OrganizationStructureGraph({ data }: { data: OrgStructureData }) {
  return <ReactFlowProvider><GraphCanvas data={data} /></ReactFlowProvider>
}
