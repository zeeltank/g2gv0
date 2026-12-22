/**
 * Master setup: which side of a sideways-scrolling strip has more of it out of sight. Pure.
 *
 * The leave-type tabs scroll sideways when they do not fit (1024 px with six leave types). Nothing says so unless the strip shows a fade on the side that has more. A pixel or two of slack
 * (sub-pixel widths, zoom) is not "more".
 */

const SLACK = 2

export interface ScrollSides {
  before: boolean
  after: boolean
}

export function scrollSides(scrollLeft: number, clientWidth: number, scrollWidth: number): ScrollSides {
  const left = Math.max(0, scrollLeft)

  return {
    before: left > SLACK,
    after: scrollWidth - (left + clientWidth) > SLACK,
  }
}
