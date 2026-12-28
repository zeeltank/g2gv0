import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Competency Relationships" tab — this route now only forwards a stale link or bookmark there. */
export default function CompetencyRelationshipsPage() {
  redirect('/ai/knowledge-graph?tab=competency')
}
