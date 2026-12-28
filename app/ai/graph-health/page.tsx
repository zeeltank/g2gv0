import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Graph Health" tab — this route now only forwards a stale link or bookmark there. */
export default function GraphHealthPage() {
  redirect('/ai/knowledge-graph?tab=health')
}
