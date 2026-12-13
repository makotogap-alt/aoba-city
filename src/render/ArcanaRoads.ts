import { roadNeighbors } from '../sim/RoadSystem'
import type { CityMap, Point, RoadKind } from '../sim/types'
import { ART_CELL } from './ArcanaSprites'
import { groundProjection, projectPoint, type ViewMode } from './CameraProjection'

type Surface = { fill: string; edge: string; detail: string; width: number }
export const roadSurfaces: Record<RoadKind, Surface> = {
  street: { fill: '#a58257', edge: '#63533c', detail: '#bf9c68', width: 5 },
  cobble: { fill: '#9d9683', edge: '#625f56', detail: '#c8b99c', width: 7 },
  avenue: { fill: '#aaa18b', edge: '#625f54', detail: '#d4c19d', width: 8 },
  arcane: { fill: '#716b88', edge: '#4c465f', detail: '#b89ff0', width: 8 },
  bridge: { fill: '#a19a86', edge: '#535753', detail: '#d4c8ab', width: 8 },
  elevated: { fill: '#8e8b83', edge: '#574f4d', detail: '#bdb69e', width: 7 },
  tunnel: { fill: '#71545e', edge: '#3b3645', detail: '#d4a4c2', width: 6 },
}
const surfaceKinds = ['street', 'cobble', 'avenue', 'arcane', 'bridge', 'elevated'] as const
export const PLAN_ROAD_INK = '#eed6a4'
export type RoadPaths = Map<RoadKind, Path2D>

/** Meet the neighbouring tile at the shared midpoint, including links between road types. */
export function traceRoad(paths: RoadPaths, map: CityMap, tile: Point, kind: RoadKind, mode: ViewMode) {
  let path = paths.get(kind)
  if (!path) {
    path = new Path2D()
    paths.set(kind, path)
  }
  const projection = groundProjection(mode)
  const center = projectPoint(projection, { x: tile.x + .5, y: tile.y + .5 })
  const x = center.x * ART_CELL
  const y = center.y * ART_CELL
  const neighbors = roadNeighbors(map, tile)
  if (!neighbors.length) {
    path.moveTo(x - .5, y)
    path.lineTo(x + .5, y)
    return
  }
  for (const neighbor of neighbors) {
    const half = projectPoint(projection, { x: (neighbor.x - tile.x) / 2, y: (neighbor.y - tile.y) / 2 })
    path.moveTo(x, y)
    path.lineTo(x + half.x * ART_CELL, y + half.y * ART_CELL)
  }
}

export function drawRoadBorders(ctx: CanvasRenderingContext2D, paths: RoadPaths, minWidth = 0) {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const kind of surfaceKinds) {
    const path = paths.get(kind)
    if (!path) continue
    const surface = roadSurfaces[kind]
    ctx.strokeStyle = surface.edge
    ctx.lineWidth = Math.max(surface.width, minWidth) + (kind === 'bridge' ? 5 : 3)
    ctx.stroke(path)
  }
  const deck = paths.get('bridge')
  if (deck) {
    ctx.strokeStyle = '#c4b598'
    ctx.lineWidth = Math.max(roadSurfaces.bridge.width, minWidth) + 2
    ctx.stroke(deck)
  }
  ctx.restore()
}

export function drawRoadSurfaces(ctx: CanvasRenderingContext2D, paths: RoadPaths, minWidth = 0, mode: ViewMode = 'city') {
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const kind of surfaceKinds) {
    const path = paths.get(kind)
    if (!path) continue
    const surface = roadSurfaces[kind]
    ctx.strokeStyle = mode === 'city' ? surface.fill : kind === 'bridge' ? '#f9eacb' : PLAN_ROAD_INK
    ctx.lineWidth = Math.max(surface.width, minWidth)
    ctx.stroke(path)
    if (kind === 'arcane' && minWidth === 0) {
      ctx.strokeStyle = '#a28dd388'
      ctx.lineWidth = 1
      ctx.stroke(path)
    }
  }
  ctx.restore()
}

export function drawTunnels(ctx: CanvasRenderingContext2D, paths: readonly (Path2D | undefined)[]) {
  ctx.save()
  ctx.strokeStyle = '#c3a6cd'
  ctx.lineWidth = 2.1
  ctx.setLineDash([3, 2])
  for (const path of paths) if (path) ctx.stroke(path)
  ctx.restore()
}
