import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Recommendation Engine" tab — this route now only forwards a stale link or bookmark there. */
export default function AiRecommendationsPage() {
  redirect('/ai/knowledge-graph?tab=recommendations')
}
