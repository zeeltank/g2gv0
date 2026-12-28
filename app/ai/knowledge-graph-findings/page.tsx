import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Findings" tab — this route now only forwards a stale link or bookmark there. */
export default function KnowledgeGraphFindingsPage() {
  redirect('/ai/knowledge-graph?tab=findings')
}
