'use client'

import type { ReactNode } from 'react'
import { ExpandButton, ExpandFrame } from './expand-frame'

/**
 * What a timeline of Project Management stands in: the place it is drawn (the page, or the whole content area once the person presses Expand) and the Expand button, which goes at the right
 * end of the toolbar beside the host's own buttons. `fill` is whether the timeline takes all the height its parent leaves (the project's Timeline tab and the list's Timeline view do).
 */
export function TimelineFrame({ fill, actions, children }: { fill: boolean; actions?: ReactNode; children: (actions: ReactNode) => ReactNode }) {
  return (
    <ExpandFrame fill={fill}>
      {(api) =>
        children(
          <>
            <ExpandButton api={api} />
            {actions}
          </>,
        )
      }
    </ExpandFrame>
  )
}
