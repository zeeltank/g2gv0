import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Intelligence Quality" tab — this route now only forwards a stale link or bookmark there. */
export default function GraphIntelligenceQualityPage() {
  redirect('/ai/knowledge-graph?tab=quality')
}
