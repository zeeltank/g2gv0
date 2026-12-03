'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import dagre from '@dagrejs/dagre'
import {
  Background, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider,
  useEdgesState, useNodesState, useReactFlow, type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Building2, CircleUserRound, FolderTree, MapPin, Maximize2, Network, RotateCcw, Search, Users, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/components/auth/gtg-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { employeeDirectoryService, type DirectoryEmployee } from '@/services/organization/employee-directory'
import { type OrgStructureData, type OrgStructureDepartment } from '@/services/organization/structure'

type Kind = 'organization' | 'institute' | 'center' | 'department' | 'employee'
type Data = { kind: Kind; label: string; subtitle?: string; count?: number; status?: number; current?: boolean; imageUrl?: string | null; role?: string | null; onSelect?: (id: string) => void; selected?: boolean }
type GraphNode = Node<Data>
const nodeTypes = { graph: GraphNodeCard }

function initials(value: string) { return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?' }

function GraphNodeCard({ id, data }: NodeProps<GraphNode>) {
  const employee = data.kind === 'employee'
  const Icon = data.kind === 'organization' ? Network : data.kind === 'institute' ? Building2 : data.kind === 'center' ? MapPin : data.kind === 'department' ? FolderTree : CircleUserRound
  return (
    <button type="button" onClick={() => data.onSelect?.(id)} aria-label={`${data.kind}: ${data.label}`} className={cn('group relative w-[250px] rounded-xl border border-border bg-card p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary', employee && 'w-[210px] rounded-lg p-2.5', data.selected && 'border-primary ring-2 ring-primary/20')}>
      <Handle type="target" position={Position.Top} className="!size-2 !border-0 !bg-primary" />
      <div className="flex items-start gap-2.5">
        {employee ? (data.imageUrl ? <img src={data.imageUrl} alt="" className="size-8 shrink-0 rounded-full object-cover" /> : <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{initials(data.label)}</span>) : <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', data.kind === 'organization' ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary')}><Icon className="size-4" aria-hidden="true" /></span>}
        <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5"><span className="truncate text-sm font-semibold text-foreground">{data.label}</span>{data.current && <Badge variant="success" className="shrink-0 text-[10px]">Current</Badge>}{data.status === 0 && <Badge variant="muted" className="shrink-0 text-[10px]">Inactive</Badge>}</span>{data.subtitle && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{data.subtitle}</span>}{data.role && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{data.role}</span>}</span>
      </div>
      {data.count !== undefined && <span className="mt-2 flex items-center gap-1 text-xs text-muted-foreground"><Users className="size-3.5" aria-hidden="true" />{data.count} people</span>}
      <Handle type="source" position={Position.Bottom} className="!size-2 !border-0 !bg-primary" />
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

function addDepartments(scope: string, items: OrgStructureDepartment[], parent: string, expanded: Set<string>, employees: Map<number, DirectoryEmployee[]>, onSelect: (id: string) => void, nodes: GraphNode[], edges: Edge[]) {
  const tree = departmentTree(items)
  const visit = (department: OrgStructureDepartment, parentId: string) => {
    const id = `department:${department.id}`
    nodes.push({ id, type: 'graph', data: { kind: 'department', label: department.name, subtitle: scope, count: department.employees_count, onSelect }, position: { x: 0, y: 0 } })
    edges.push({ id: `${parentId}->${id}`, source: parentId, target: id, type: 'smoothstep' })
    if (expanded.has(id)) {
      for (const person of employees.get(department.id) ?? []) {
        const employeeId = `employee:${person.id}`
        nodes.push({ id: employeeId, type: 'graph', data: { kind: 'employee', label: person.full_name || [person.first_name, person.last_name].filter(Boolean).join(' ') || 'Unnamed employee', subtitle: person.employee_no || undefined, role: person.jobrole || person.profile_name, imageUrl: person.image_url, onSelect }, position: { x: 0, y: 0 } })
        edges.push({ id: `${id}->${employeeId}`, source: id, target: employeeId, type: 'smoothstep' })
      }
    }
    for (const child of tree.children.get(department.id) ?? []) visit(child, id)
  }
  for (const root of tree.roots) visit(root, parent)
}

function makeGraph(data: OrgStructureData, expanded: Set<string>, employees: Map<number, DirectoryEmployee[]>, onSelect: (id: string) => void) {
  const nodes: GraphNode[] = []
  const edges: Edge[] = []
  const organization = `organization:${data.organization?.id ?? 'root'}`
  nodes.push({ id: organization, type: 'graph', data: { kind: 'organization', label: data.organization?.name || 'Organization', subtitle: 'Organization', count: data.institutes.reduce((sum, institute) => sum + institute.employees_count, 0), onSelect }, position: { x: 0, y: 0 } })
  for (const institute of data.institutes) {
    const instituteId = `institute:${institute.id}`
    nodes.push({ id: instituteId, type: 'graph', data: { kind: 'institute', label: institute.name, subtitle: institute.short_code || 'Institute', count: institute.employees_count, current: institute.is_current, onSelect }, position: { x: 0, y: 0 } })
    edges.push({ id: `${organization}->${instituteId}`, source: organization, target: instituteId, type: 'smoothstep' })
    for (const center of institute.centers) {
      const centerId = `center:${institute.id}:${center.id}`
      nodes.push({ id: centerId, type: 'graph', data: { kind: 'center', label: center.name, subtitle: center.code || 'Center', count: center.employees_count, status: center.status, onSelect }, position: { x: 0, y: 0 } })
      edges.push({ id: `${instituteId}->${centerId}`, source: instituteId, target: centerId, type: 'smoothstep' })
      addDepartments(center.name, center.departments, centerId, expanded, employees, onSelect, nodes, edges)
    }
    const wide = institute.institute_wide.departments
    if (wide.length || institute.institute_wide.employees_count) {
      const wideId = `wide:${institute.id}`
      nodes.push({ id: wideId, type: 'graph', data: { kind: 'center', label: 'Institute-wide / No center', subtitle: 'Shared across centers', count: institute.institute_wide.employees_count, onSelect }, position: { x: 0, y: 0 } })
      edges.push({ id: `${instituteId}->${wideId}`, source: instituteId, target: wideId, type: 'smoothstep' })
      addDepartments('Institute-wide', wide, wideId, expanded, employees, onSelect, nodes, edges)
    }
  }
  return { nodes, edges }
}

function layout(nodes: GraphNode[], edges: Edge[]) {
  const graph = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}))
  graph.setGraph({ rankdir: 'TB', ranksep: 72, nodesep: 28, marginx: 32, marginy: 28 })
  for (const node of nodes) graph.setNode(node.id, { width: node.data.kind === 'employee' ? 210 : 250, height: node.data.kind === 'employee' ? 88 : 112 })
  for (const edge of edges) graph.setEdge(edge.source, edge.target)
  dagre.layout(graph)
  return nodes.map((node) => { const width = node.data.kind === 'employee' ? 210 : 250; const height = node.data.kind === 'employee' ? 88 : 112; const point = graph.node(node.id); return { ...node, position: { x: point.x - width / 2, y: point.y - height / 2 } } })
}

function MobileTree({ data, onSelect }: { data: OrgStructureData; onSelect: (id: string) => void }) {
  return <div className="space-y-2 md:hidden" role="tree" aria-label="Organization hierarchy">
    <div className="rounded-lg border border-border bg-card p-3" role="treeitem">
      <button type="button" className="flex w-full items-center gap-2 text-left font-semibold" onClick={() => onSelect(`organization:${data.organization?.id ?? 'root'}`)}><Network className="size-4 text-primary" />{data.organization?.name || 'Organization'}</button>
      <div className="mt-2 space-y-2 border-l border-border pl-3">
        {data.institutes.map((institute) => <div key={institute.id} role="treeitem" className="rounded-lg border border-border/70 p-2.5"><button type="button" className="flex w-full items-center justify-between gap-2 text-left font-medium" onClick={() => onSelect(`institute:${institute.id}`)}><span className="flex items-center gap-2"><Building2 className="size-4 text-primary" />{institute.name}</span><span className="text-xs text-muted-foreground">{institute.employees_count} people</span></button><div className="mt-2 space-y-1.5 border-l border-border pl-3">{institute.centers.map((center) => <div key={center.id} className="rounded-md bg-muted/30 p-2"><button type="button" className="flex w-full items-center justify-between gap-2 text-left text-sm" onClick={() => onSelect(`center:${institute.id}:${center.id}`)}><span className="flex items-center gap-2"><MapPin className="size-3.5 text-primary" />{center.name}</span><span className="text-xs text-muted-foreground">{center.employees_count}</span></button><div className="mt-1.5 space-y-1 pl-5">{center.departments.map((department) => <button key={department.id} type="button" className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs hover:bg-muted" onClick={() => onSelect(`department:${department.id}`)}><span className="flex items-center gap-1.5"><FolderTree className="size-3 text-primary" />{department.name}</span><span className="text-muted-foreground">{department.employees_count}</span></button>)}</div></div>)}{institute.institute_wide.departments.map((department) => <button key={department.id} type="button" className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-xs hover:bg-muted" onClick={() => onSelect(`department:${department.id}`)}><span className="flex items-center gap-1.5"><FolderTree className="size-3 text-primary" />{department.name}</span><span className="text-muted-foreground">{department.employees_count}</span></button>)}</div></div>)}
      </div>
    </div>
  </div>
}

function GraphCanvas({ data }: { data: OrgStructureData }) {
  const { user } = useAuth()
  const context = useMemo(() => getLaravelContext(user), [user])
  const { fitView } = useReactFlow()
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [employeeMap, setEmployeeMap] = useState<Map<number, DirectoryEmployee[]>>(new Map())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [nodes, setNodes, onNodesChange] = useNodesState<GraphNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const selected = selectedId?.split(':')
  const selectedDepartment = selected?.[0] === 'department' ? Number(selected[1]) : null
  const employeeQuery = useQuery({ queryKey: ['organization-structure-employees', context.token, context.subInstituteId, selectedDepartment], queryFn: () => employeeDirectoryService.list(context, { departmentId: String(selectedDepartment), status: '1' }), enabled: !!selectedDepartment && expanded.has(selectedId ?? '') && !employeeMap.has(selectedDepartment), staleTime: 60_000 })

  const renderedEmployees = useMemo(() => {
    if (!selectedDepartment || !employeeQuery.data?.data) return employeeMap
    return new Map(employeeMap).set(selectedDepartment, employeeQuery.data.data)
  }, [employeeMap, employeeQuery.data, selectedDepartment])
  const selectNode = useCallback((id: string) => { setSelectedId(id); if (id.startsWith('department:')) setExpanded((previous) => new Set(previous).add(id)) }, [])
  useEffect(() => {
    const graph = makeGraph(data, expanded, renderedEmployees, selectNode)
    const query = search.trim().toLowerCase()
    const match = query ? graph.nodes.find((node) => node.data.label.toLowerCase().includes(query)) : undefined
    setNodes(layout(graph.nodes, graph.edges).map((node) => ({ ...node, data: { ...node.data, selected: node.id === selectedId || node.id === match?.id } })))
    setEdges(graph.edges)
  }, [data, expanded, renderedEmployees, search, selectedId, selectNode, setEdges, setNodes])
  const selectedNode = selectedId ? nodes.find((node) => node.id === selectedId) : undefined
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="relative min-w-[240px] flex-1 sm:max-w-sm"><Search className="pointer-events-none absolute left-2.5 top-2 size-4 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search structure..." className="pl-8" aria-label="Search organization structure" /></div><div className="flex gap-1.5"><Button variant="outline" size="sm" onClick={() => { setExpanded(new Set()); setEmployeeMap(new Map()); setSearch(''); fitView({ padding: 0.2, duration: 300 }) }}><RotateCcw className="size-3.5" />Reset</Button><Button variant="outline" size="sm" onClick={() => fitView({ padding: 0.2, duration: 300 })}><Maximize2 className="size-3.5" />Fit graph</Button></div></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Graph legend">{[['bg-primary', 'Organization'], ['bg-blue-500', 'Institute'], ['bg-emerald-500', 'Center'], ['bg-amber-500', 'Department'], ['bg-violet-500', 'Employee']].map(([color, label]) => <span key={label} className="inline-flex items-center gap-1.5"><span className={cn('size-2 rounded-full', color)} />{label}</span>)}</div>
      <div className="md:hidden"><MobileTree data={data} onSelect={selectNode} /></div>
      <div className="relative hidden h-[650px] overflow-hidden rounded-xl border border-border bg-muted/20 md:block" role="img" aria-label="Interactive organization hierarchy graph"><ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} fitView minZoom={0.25} maxZoom={1.5} onlyRenderVisibleElements><Background gap={24} size={1} className="opacity-40" /><Controls position="bottom-left" /><MiniMap nodeColor={(node) => node.data?.kind === 'employee' ? '#8b5cf6' : node.data?.kind === 'center' ? '#10b981' : node.data?.kind === 'department' ? '#f59e0b' : '#2563eb'} position="bottom-right" pannable zoomable /></ReactFlow>
        {selectedNode && <aside className="absolute right-3 top-3 z-10 w-[min(340px,calc(100%-1.5rem))] rounded-xl border border-border bg-card p-4 shadow-lg" aria-label="Selected structure item"><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted-foreground">{selectedNode.data.kind}</p><h3 className="mt-1 font-semibold text-foreground">{selectedNode.data.label}</h3></div><Button variant="ghost" size="icon-sm" onClick={() => setSelectedId(null)} aria-label="Close details"><X className="size-4" /></Button></div><div className="mt-4 space-y-2 text-sm text-muted-foreground">{selectedNode.data.subtitle && <p>{selectedNode.data.subtitle}</p>}{selectedNode.data.count !== undefined && <p className="flex items-center gap-2"><Users className="size-4" />{selectedNode.data.count} people</p>}{selectedNode.data.role && <p>{selectedNode.data.role}</p>}</div>{selectedNode.data.kind === 'department' && <Button size="sm" variant="outline" className="mt-4" onClick={() => setExpanded((previous) => new Set(previous).add(selectedNode.id))}>{employeeQuery.isPending ? 'Loading people...' : 'Show people'}</Button>}</aside>}
      </div>
      <p className="text-xs text-muted-foreground">Select a department and choose “Show people” to expand employees. Use the graph controls to pan, zoom, and fit the hierarchy.</p>
    </div>
  )
}

export function OrganizationStructureGraph({ data }: { data: OrgStructureData }) { return <ReactFlowProvider><GraphCanvas data={data} /></ReactFlowProvider> }
