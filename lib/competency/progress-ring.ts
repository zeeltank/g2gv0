/**
 * THE GEOMETRY OF A PROGRESS RING (UI-1, 7 Dec 2026; owner decision 4).
 *
 * The "Plans in progress" ring used `strokeDasharray="289"` on a circle of radius 46 percent of 56 px, whose circumference is 161.9 px, so 50 percent drew 89 percent of the ring and
 * anything from 56 percent a full one. The dash is now one circumference of the circle that is actually drawn, and the part left undrawn is `circumference * (1 - percent / 100)`: the
 * radius comes from the size and the stroke, never from a number typed beside them.
 */
export interface RingGeometry {
  radius: number
  circumference: number
  /** The `stroke-dashoffset` that leaves the right part of the arc undrawn (the arc starts at the top when the svg is turned back a quarter). */
  offset: number
  /** The percent actually drawn, clamped to 0 to 100. */
  percent: number
}

export function ringGeometry(percent: number, size = 56, stroke = 4): RingGeometry {
  const clamped = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return { radius, circumference, offset: circumference * (1 - clamped / 100), percent: clamped }
}
