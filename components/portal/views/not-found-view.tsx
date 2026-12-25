import { CircleHelp } from 'lucide-react'
import Link from 'next/link'
import { PortalButton } from '../ui/controls'
import { PageHeader } from '../ui/page'
import { EmptyBlock } from '../ui/states'

export function NotFoundView() {
  return (
    <>
      <PageHeader title="Page not found" />
      <EmptyBlock
        icon={<CircleHelp className="size-6" />}
        title="There is nothing at this address"
        action={
          <PortalButton asChild>
            <Link href="/portal">Go to Home</Link>
          </PortalButton>
        }
      >
        The link may be old or mistyped.
      </EmptyBlock>
    </>
  )
}
