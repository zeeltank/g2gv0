import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Enrichment Review" tab — this route now only forwards a stale link or bookmark there. */
export default function GraphQuarantinePage() {
  redirect('/ai/knowledge-graph?tab=enrichment')
}
