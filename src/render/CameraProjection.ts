import type { Bounds, Point } from '../sim/types'

export type ViewMode = 'city' | 'plan'

export interface Projection {
  a: number
  b: number
  c: number
  d: number
}

export type ViewCorners = readonly [Point, Point, Point, Point]

const yaw = -27 * Math.PI / 180
const pitch = 0.70
const cosine = Math.cos(yaw)
const sine = Math.sin(yaw)

const projections: Record<ViewMode, Projection> = {
  plan: { a: 1, b: 0, c: 0, d: 1 },
  city: { a: cosine, b: pitch * sine, c: -sine, d: pitch * cosine },
}

export function groundProjection(mode: ViewMode): Projection {
  return projections[mode]
}

export function projectPoint({ a, b, c, d }: Projection, { x, y }: Point): Point {
  return { x: a * x + c * y, y: b * x + d * y }
}

/** Scale per world cell that fits the projected rectangle in the given screen area. */
export function fitScale({ a, b, c, d }: Projection, width: number, height: number, screenWidth: number, screenHeight: number): number {
  const projectedWidth = Math.abs(a) * width + Math.abs(c) * height
  const projectedHeight = Math.abs(b) * width + Math.abs(d) * height
  return Math.min(screenWidth / projectedWidth, screenHeight / projectedHeight)
}

export function unprojectPoint({ a, b, c, d }: Projection, { x, y }: Point): Point {
  const determinant = a * d - b * c
  return { x: (d * x - c * y) / determinant, y: (a * y - b * x) / determinant }
}

export function viewCorners(projection: Projection, center: Point, halfWidth: number, halfHeight: number): ViewCorners {
  const left = -halfWidth
  const top = -halfHeight
  function fromViewport(x: number, y: number): Point {
    const offset = unprojectPoint(projection, { x, y })
    return { x: center.x + offset.x, y: center.y + offset.y }
  }
  return [
    fromViewport(left, top),
    fromViewport(halfWidth, top),
    fromViewport(halfWidth, halfHeight),
    fromViewport(left, halfHeight),
  ]
}

export function footprintDepth(projection: Projection, bounds: Bounds): number {
  const nearX = projection.b > 0 ? bounds.x + bounds.width : bounds.x
  const nearY = projection.d > 0 ? bounds.y + bounds.height : bounds.y
  return projection.b * nearX + projection.d * nearY
}

/** The ground point is the projected pick ray at height zero. */
export function hitsRaisedFootprint(point: Point, up: Point, bounds: Bounds, height: number): boolean {
  let lower = 0
  let upper = height
  for (const axis of ['x', 'y'] as const) {
    const extent = axis === 'x' ? bounds.width : bounds.height
    const distance = point[axis] - bounds[axis]
    if (Math.abs(up[axis]) < 0.000001) {
      if (distance < 0 || distance > extent) return false
      continue
    }
    const first = distance / up[axis]
    const second = (distance - extent) / up[axis]
    lower = Math.max(lower, Math.min(first, second))
    upper = Math.min(upper, Math.max(first, second))
    if (lower > upper) return false
  }
  return true
}
