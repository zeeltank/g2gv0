import { redirect } from 'next/navigation'

/**
 * In G2G the template gallery lives in Template Management (`/ai/prompts`). The designer
 * and the "use this template" page link back to `/document-templates`, so that address
 * lands there rather than on a 404.
 */
export default function DocumentTemplatesIndex() {
  redirect('/ai/prompts')
}
