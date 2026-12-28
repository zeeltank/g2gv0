import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Context Graph" tab — this route now only forwards a stale link or bookmark there. */
export default function ContextGraphPage() {
  redirect('/ai/knowledge-graph?tab=context')
}
