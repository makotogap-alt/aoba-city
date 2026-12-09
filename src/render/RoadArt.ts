import { ROAD_DIRECTIONS } from '../sim/RoadSystem'
import type { CityMap, Point, Road, RoadKind, Vehicle } from '../sim/types'
import { CITY_PALETTE } from '../visual/CityPalette'

type SurfaceKind = Exclude<RoadKind, 'tunnel'>

const SURFACES = {
  street: { width: 0.64, shoulder: 0.70, surface: '#fffdf1', curb: '#e4eee6', paint: '#62777a' },
  avenue: { width: 0.76, shoulder: 0.84, surface: '#f9fcf0', curb: '#c8ddd8', paint: '#86a4a6' },
  bridge: { width: 0.57, shoulder: 0.80, surface: '#fffdf0', curb: '#384e5b', paint: '#f8edce' },
  elevated: { width: 0.60, shoulder: 0.77, surface: '#dcf5f0', curb: '#70aebc', paint: '#f4e9ca' },
} satisfies Record<SurfaceKind, { width: number; shoulder: number; surface: string; curb: string; paint: string }>

const GROUND = ['street', 'avenue'] as const
const DECKS = ['bridge', 'elevated'] as const
const SURFACE_ORDER: readonly SurfaceKind[] = [...GROUND, ...DECKS]

interface PathNode {
  center: Point
  arms: { offset: Point; joins: RoadKind | undefined }[]
  road: Road
  water: boolean
}

interface Curve {
  start: Point
  control: Point
  end: Point
}

function collectNodes(map: CityMap): PathNode[] {
  const nodes: PathNode[] = []
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.tiles[y * map.width + x]
      const road = tile.road
      if (!road) continue
      const arms = ROAD_DIRECTIONS.flatMap((direction, index) => {
        if (!(road.links & (1 << index))) return []
        const nx = x + direction.x
        const ny = y + direction.y
        const neighbor = nx >= 0 && ny >= 0 && nx < map.width && ny < map.height
          ? map.tiles[ny * map.width + nx].road
          : undefined
        return [{ offset: { x: direction.x * 0.5, y: direction.y * 0.5 }, joins: neighbor?.kind }]
      })
      nodes.push({ center: { x: x + 0.5, y: y + 0.5 }, arms, road, water: tile.terrain === 'water' })
    }
  }
  return nodes
}

function offsetPoint(point: Point, offset: Point): Point {
  return { x: point.x + offset.x, y: point.y + offset.y }
}

function getCurve(node: PathNode): Curve {
  return {
    start: offsetPoint(node.center, node.arms[0].offset),
    control: node.center,
    end: offsetPoint(node.center, node.arms[1].offset),
  }
}

function nodePath(path: Path2D, node: PathNode, shiftX = 0, shiftY = shiftX) {
  const { center, arms } = node
  const x = center.x + shiftX
  const y = center.y + shiftY
  if (arms.length === 2) {
    const [{ offset: first }, { offset: second }] = arms
    path.moveTo(x + first.x, y + first.y)
    path.quadraticCurveTo(x, y, x + second.x, y + second.y)
    return
  }
  if (!arms.length) {
    path.moveTo(x - 0.001, y)
    path.lineTo(x + 0.001, y)
    return
  }
  for (const { offset } of arms) {
    path.moveTo(x, y)
    path.lineTo(x + offset.x, y + offset.y)
  }
}

function stroke(ctx: CanvasRenderingContext2D, path: Path2D, width: number, color: string) {
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke(path)
}

function roundedFill(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
  ctx.fill()
}

function curvePoint({ start, control, end }: Curve, t: number, offset = 0): Point {
  const u = 1 - t
  const dx = u * (control.x - start.x) + t * (end.x - control.x)
  const dy = u * (control.y - start.y) + t * (end.y - control.y)
  const length = Math.hypot(dx, dy) || 1
  return {
    x: u * u * start.x + 2 * u * t * control.x + t * t * end.x - offset * dy / length,
    y: u * u * start.y + 2 * u * t * control.y + t * t * end.y + offset * dx / length,
  }
}

function curveSection(path: Path2D, curve: Curve, start: number, end: number, offset = 0) {
  const first = curvePoint(curve, start, offset)
  path.moveTo(first.x, first.y)
  for (let step = 1; step <= 7; step++) {
    const point = curvePoint(curve, start + (end - start) * step / 7, offset)
    path.lineTo(point.x, point.y)
  }
}

function drawPier(ctx: CanvasRenderingContext2D, node: PathNode) {
  if (node.arms.length !== 2) return
  const bridge = node.road.kind === 'bridge'
  if (bridge && !node.water) return
  const direction = node.arms[0].offset
  const along = Math.floor(Math.abs(direction.x) > 0 ? node.center.x : node.center.y)
  if (along % (bridge ? 2 : 3)) return

  ctx.save()
  ctx.translate(node.center.x + (bridge ? 0.16 : 0.26), node.center.y + (bridge ? 0.19 : 0.30))
  ctx.rotate(Math.atan2(direction.y, direction.x))
  roundedFill(ctx, -0.136, -0.427, 0.272, 0.854, 0.082, bridge ? '#537b7eae' : '#66757883')
  roundedFill(ctx, -0.104, -0.405, 0.160, 0.810, 0.053, bridge ? '#759497' : '#b1b5a4')
  ctx.restore()
}

function paintCarriageways(ctx: CanvasRenderingContext2D, nodes: PathNode[]) {
  const paths = { street: new Path2D(), avenue: new Path2D(), bridge: new Path2D(), elevated: new Path2D() }
  const earthShadow = { street: new Path2D(), avenue: new Path2D() }
  const deckShadows = { bridge: new Path2D(), elevated: new Path2D() }
  const railPaths = { bridge: new Path2D(), elevated: new Path2D() }
  const centerMarks = { avenue: new Path2D(), bridge: new Path2D(), elevated: new Path2D() }

  for (const node of nodes) {
    const { kind } = node.road
    if (kind === 'tunnel') continue
    nodePath(paths[kind], node)
    if (kind === 'street' || kind === 'avenue') {
      nodePath(earthShadow[kind], node, 0.045, 0.060)
    } else {
      nodePath(deckShadows[kind], node, kind === 'bridge' ? 0.13 : 0.26, kind === 'bridge' ? 0.16 : 0.29)
    }
    if (node.arms.length !== 2 || kind === 'street') continue
    const curve = getCurve(node)
    if (node.road.direction === 'both') curveSection(centerMarks[kind], curve, 0.37, 0.63)
    if (kind === 'bridge' || kind === 'elevated') {
      for (const side of [-1, 1]) {
        curveSection(railPaths[kind], curve, 0, 1, side * (kind === 'bridge' ? 0.342 : 0.331))
      }
    }
  }

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const kind of GROUND) stroke(ctx, earthShadow[kind], SURFACES[kind].shoulder + 0.035, '#2b627938')
  for (const kind of GROUND) stroke(ctx, paths[kind], SURFACES[kind].shoulder, SURFACES[kind].curb)
  for (const kind of GROUND) stroke(ctx, paths[kind], SURFACES[kind].width, SURFACES[kind].surface)

  stroke(ctx, deckShadows.bridge, 0.83, '#416d7952')
  stroke(ctx, deckShadows.elevated, 0.84, '#314f6158')
  for (const node of nodes) {
    if (node.road.kind === 'bridge' || node.road.kind === 'elevated') drawPier(ctx, node)
  }
  for (const kind of DECKS) {
    const surface = SURFACES[kind]
    stroke(ctx, paths[kind], surface.shoulder, surface.curb)
    stroke(ctx, paths[kind], surface.width, surface.surface)
    stroke(ctx, railPaths[kind], 0.071, kind === 'bridge' ? '#344e5c' : '#c9efea')
  }
  for (const kind of ['avenue', ...DECKS] as const) {
    stroke(ctx, centerMarks[kind], kind === 'avenue' ? 0.025 : 0.021, SURFACES[kind].paint + 'c0')
  }
}

function drawOneWayMark(ctx: CanvasRenderingContext2D, node: PathNode) {
  const { center, arms, road } = node
  if (road.direction === 'both' || arms.length !== 2 || road.kind === 'tunnel') return
  const index = Math.floor(Math.abs(arms[0].offset.x) > 0.1 ? center.x : center.y)
  if (index % 2) return

  const heading = ROAD_DIRECTIONS[road.heading]
  const curve = getCurve(node)
  const position = curvePoint(curve, 0.5)
  const origin = curvePoint(curve, 0.41)
  const dx = position.x - origin.x
  const dy = position.y - origin.y
  const goesForward = (dx * heading.x + dy * heading.y >= 0) === (road.direction === 'forward')

  ctx.save()
  ctx.translate(position.x, position.y)
  ctx.rotate(Math.atan2(dy, dx) + (goesForward ? 0 : Math.PI))
  ctx.strokeStyle = SURFACES[road.kind].paint
  ctx.lineWidth = 0.036
  ctx.beginPath()
  ctx.moveTo(-0.078, -0.069)
  ctx.lineTo(0.041, 0)
  ctx.lineTo(-0.078, 0.069)
  ctx.stroke()
  ctx.restore()
}

function drawSignal(ctx: CanvasRenderingContext2D, width: number) {
  const side = -width / 2 - 0.104
  roundedFill(ctx, -0.164, side - 0.023, 0.19, 0.136, 0.04, '#334f5971')
  roundedFill(ctx, -0.175, side - 0.061, 0.185, 0.116, 0.038, '#344f57')
  roundedFill(ctx, -0.147, side - 0.037, 0.039, 0.066, 0.015, '#e0a285')
  roundedFill(ctx, -0.083, side - 0.037, 0.041, 0.066, 0.015, '#9dbb9b')
}

function drawJunction(ctx: CanvasRenderingContext2D, node: PathNode) {
  const { center, road, arms } = node
  if (road.kind === 'tunnel') return
  const crossroads = arms.length >= 3
  const hasSignal = road.signal === 'on' || road.signal === 'auto' && crossroads
  if (!crossroads && !hasSignal) return

  const approaches = arms.length ? arms : [{ offset: { x: 1, y: 0 }, joins: undefined }]
  const signalArm = approaches.findIndex(arm => arm.joins !== 'tunnel')
  const surface = SURFACES[road.kind]
  for (const [index, { offset, joins }] of approaches.entries()) {
    if (joins === 'tunnel') continue
    const angle = Math.atan2(offset.y, offset.x)
    const approach = joins ?? road.kind
    const topKind = SURFACE_ORDER[Math.max(SURFACE_ORDER.indexOf(road.kind), SURFACE_ORDER.indexOf(approach))]
    const closestSurface = SURFACES[topKind]
    const distance = Math.hypot(offset.x, offset.y) * 0.96
    ctx.save()
    ctx.translate(center.x + Math.cos(angle) * distance, center.y + Math.sin(angle) * distance)
    ctx.rotate(angle)
    if (crossroads && (road.kind !== 'street' || approach !== 'street')) {
      for (const lane of [-2, -1, 0, 1, 2]) {
        roundedFill(ctx, -0.060, lane * 0.082 - 0.024, 0.120, 0.048, 0.011, closestSurface.paint)
      }
    } else if (crossroads || hasSignal && arms.length > 0 && index === signalArm) {
      roundedFill(ctx, -0.012, 0.027, 0.025, 0.183, 0.011, closestSurface.paint + '9c')
    }
    if (hasSignal && index === signalArm) drawSignal(ctx, surface.shoulder)
    ctx.restore()
  }
}

function drawDeckJoints(ctx: CanvasRenderingContext2D, node: PathNode) {
  const { center, road, arms } = node
  if ((road.kind !== 'bridge' && road.kind !== 'elevated') || arms.length !== 2) return
  const [{ offset: first }, { offset: second }] = arms
  if (Math.abs(first.x + second.x) > 0.01 || Math.abs(first.y + second.y) > 0.01) return
  const along = Math.floor(Math.abs(first.x) > 0.1 ? center.x : center.y)
  if (along % 2) return

  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.rotate(Math.atan2(first.y, first.x))
  roundedFill(ctx, -0.012, -0.28, 0.024, 0.56, 0.008, '#263d4a2b')
  for (const edge of [-0.35, 0.35]) {
    roundedFill(ctx, -0.078, edge - 0.041, 0.156, 0.082, 0.028, road.kind === 'bridge' ? '#fff0ce' : '#f1f1dc')
  }
  ctx.restore()
}

function drawPortal(ctx: CanvasRenderingContext2D, node: PathNode) {
  if (node.road.kind !== 'tunnel') return
  for (const { offset, joins } of node.arms) {
    if (!joins || joins === 'tunnel') continue
    ctx.save()
    ctx.translate(node.center.x + offset.x, node.center.y + offset.y)
    ctx.rotate(Math.atan2(offset.y, offset.x))
    roundedFill(ctx, -0.115, -0.354, 0.252, 0.708, 0.087, '#53696b5c')
    roundedFill(ctx, -0.091, -0.338, 0.198, 0.676, 0.067, '#e3dfc4')
    roundedFill(ctx, -0.041, -0.255, 0.154, 0.51, 0.060, '#42545f')
    roundedFill(ctx, -0.075, -0.293, 0.026, 0.586, 0.012, '#fff0d0')
    ctx.restore()
  }
}

export function drawRoads(ctx: CanvasRenderingContext2D, map: CityMap) {
  const nodes = collectNodes(map)
  ctx.save()
  paintCarriageways(ctx, nodes)
  for (const node of nodes) {
    drawOneWayMark(ctx, node)
    drawJunction(ctx, node)
    drawDeckJoints(ctx, node)
    drawPortal(ctx, node)
  }
  ctx.restore()
}

export function drawTunnels(ctx: CanvasRenderingContext2D, map: CityMap) {
  const path = new Path2D()
  for (const node of collectNodes(map)) {
    if (node.road.kind === 'tunnel') nodePath(path, node)
  }
  ctx.save()
  ctx.lineCap = 'round'
  stroke(ctx, path, 0.41, '#51657871')
  ctx.setLineDash([0.14, 0.18])
  stroke(ctx, path, 0.045, CITY_PALETTE.roadEdge)
  ctx.restore()
}

const PAINTS: Readonly<Record<string, string>> = {
  '#f8dd98': '#edb643',
  '#faf6e0': '#f6f0dc',
  '#df8976': '#ed795c',
  '#688a9d': '#5b849e',
  '#a9c5c5': '#79b79d',
  '#f0b88b': '#e69754',
  '#f4f0d8': '#a8a5c8',
  '#ded8bf': '#f1ddb3',
  '#b99573': '#c18a62',
  '#99a9a5': '#83a7a4',
}

export function drawVehicle(ctx: CanvasRenderingContext2D, car: Vehicle) {
  const truck = car.kind === 'truck'
  const length = truck ? 0.405 : 0.316
  const width = truck ? 0.176 : 0.163
  const radius = truck ? 0.033 : 0.055
  const tail = -length / 2
  const edge = -width / 2

  ctx.save()
  ctx.translate(car.x + 0.034, car.y + 0.045)
  ctx.rotate(car.angle)
  roundedFill(ctx, tail, edge, length + 0.027, width + 0.017, radius, '#344b555e')
  ctx.restore()

  ctx.save()
  ctx.translate(car.x, car.y)
  ctx.rotate(car.angle)
  roundedFill(ctx, tail - 0.01, edge - 0.008, length + 0.021, width + 0.016, radius, '#496169bb')
  roundedFill(ctx, tail, edge, length, width, radius, PAINTS[car.color.toLowerCase()] ?? car.color)

  if (truck) {
    roundedFill(ctx, tail + 0.012, edge + 0.014, length * 0.59, width - 0.028, 0.022, '#f6e6bd')
    roundedFill(ctx, tail + 0.02, edge + 0.018, length * 0.53, 0.018, 0.008, '#fff5d8')
  } else {
    roundedFill(ctx, tail + 0.048, edge + 0.032, 0.039, width - 0.064, 0.017, '#53696a')
    roundedFill(ctx, tail + 0.094, edge + 0.025, length - 0.19, 0.017, 0.008, '#fff2c79e')
  }
  roundedFill(ctx, length / 2 - 0.101, edge + 0.027, 0.052, width - 0.054, 0.016, '#456671')
  roundedFill(ctx, length / 2 - 0.036, edge + 0.025, 0.024, 0.027, 0.008, '#fff6cf')
  roundedFill(ctx, length / 2 - 0.036, -edge - 0.052, 0.024, 0.027, 0.008, '#fff6cf')
  ctx.restore()
}

export function trafficFlowPaths(map: CityMap, congestion: ReadonlyMap<number, number>) {
  const idle = new Path2D()
  const busy = new Path2D()
  const heavy = new Path2D()
  for (const node of collectNodes(map)) {
    const index = Math.floor(node.center.y) * map.width + Math.floor(node.center.x)
    const pressure = congestion.get(index) ?? 0
    nodePath(pressure < 0.28 ? idle : pressure < 0.62 ? busy : heavy, node)
  }
  return { idle, busy, heavy }
}

export function drawTrafficFlow(ctx: CanvasRenderingContext2D, { idle, busy, heavy }: ReturnType<typeof trafficFlowPaths>) {
  ctx.save()
  ctx.lineCap = 'round'
  stroke(ctx, idle, 0.35, '#64b398de')
  stroke(ctx, busy, 0.39, '#efb85a')
  stroke(ctx, heavy, 0.43, '#ec8272')
  ctx.restore()
}
