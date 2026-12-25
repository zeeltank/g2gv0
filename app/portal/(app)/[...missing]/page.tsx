import { notFound } from 'next/navigation'

/* Any other /portal address: shown inside the portal, not as the employee app's page. */
export default function PortalMissingPage() {
  notFound()
}
