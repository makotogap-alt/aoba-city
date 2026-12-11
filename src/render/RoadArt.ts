import { ROAD_DIRECTIONS } from '../sim/RoadSystem'
import type { CityMap } from '../sim/types'

interface TrafficRoad { index: number; path: Path2D }
const graphs = new WeakMap<CityMap, { revision: number; roads: TrafficRoad[] }>()

/** Traffic colours can change without rebuilding the shapes of the roads. */
export function trafficFlowPaths(map: CityMap, congestion: ReadonlyMap<number, number>, revision: number) {
  let graph = graphs.get(map)
  if (graph?.revision !== revision) {
    const roads: TrafficRoad[] = []
    for (const [index, tile] of map.tiles.entries()) {
      if (!tile.road) continue
      const x = index % map.width + .5
      const y = Math.floor(index / map.width) + .5
      const offsets = ROAD_DIRECTIONS.filter((_, direction) => tile.road!.links & (1 << direction))
      const path = new Path2D()
      if (offsets.length === 2) {
        path.moveTo(x + offsets[0].x / 2, y + offsets[0].y / 2)
        path.quadraticCurveTo(x, y, x + offsets[1].x / 2, y + offsets[1].y / 2)
      } else if (offsets.length) {
        for (const offset of offsets) {
          path.moveTo(x, y)
          path.lineTo(x + offset.x / 2, y + offset.y / 2)
        }
      } else {
        path.moveTo(x - .01, y)
        path.lineTo(x + .01, y)
      }
      roads.push({ index, path })
    }
    graph = { revision, roads }
    graphs.set(map, graph)
  }

  const idle = new Path2D()
  const busy = new Path2D()
  const heavy = new Path2D()
  for (const road of graph.roads) {
    const pressure = congestion.get(road.index) ?? 0
    const layer = pressure < .28 ? idle : pressure < .62 ? busy : heavy
    layer.addPath(road.path)
  }
  return { idle, busy, heavy }
}

export function drawTrafficFlow(ctx: CanvasRenderingContext2D, { idle, busy, heavy }: ReturnType<typeof trafficFlowPaths>) {
  ctx.save()
  ctx.lineCap = 'round'
  for (const [path, color, width] of [[idle, '#84c9a7', .35], [busy, '#edc16e', .39], [heavy, '#ec8272', .43]] as const) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke(path)
  }
  ctx.restore()
}
