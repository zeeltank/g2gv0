import { redirect } from 'next/navigation'

/** Folded into the unified Knowledge Graph page's "Reasoning (Live)" tab — this route now only forwards a stale link or bookmark there. */
export default function GraphReasoningPage() {
  redirect('/ai/knowledge-graph?tab=reasoning')
}
