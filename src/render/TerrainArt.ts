import { sampleTerrain } from '../sim/MapSystem'
import type { CityMap, Point } from '../sim/types'
export const SEA_COLOR = '#559eb7'
export const TABLE_COLOR = '#d9e2d6'

type Edge = [number, number]
type Field = (x: number, y: number) => number
type TerrainSize = Pick<CityMap, 'width' | 'height'>
type TerrainSampler = (x: number, y: number) => ReturnType<typeof sampleTerrain>

export function artRandom(seed: number, x: number, y: number, variant = 0): number {
  let value = Math.imul((x | 0) ^ seed, 374761393) + Math.imul((y | 0) + variant * 1417, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

const EDGE_CASES: Edge[][] = [
  [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[0, 2]], [[0, 1], [2, 3]], [[1, 2]], [[1, 3]], [[0, 1]], [[3, 0]], [],
]

/** Trace a scalar field with marching squares, then smooth the contour between samples. */
function contour(width: number, height: number, field: Field, threshold: number): Path2D {
  const step = 0.5
  const columns = Math.ceil(width / step) + 5
  const rows = Math.ceil(height / step) + 5
  const values = new Float32Array(columns * rows)
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      const edge = x === 0 || x === columns - 1 || y === 0 || y === rows - 1
      values[y * columns + x] = edge ? -1000 : field((x - 2) * step, (y - 2) * step) - threshold
    }
  }

  const vertices = new Map<number, Point>()
  const edges = new Map<number, number[]>()
  function link(first: number, second: number) {
    if (!edges.has(first)) edges.set(first, [])
    if (!edges.has(second)) edges.set(second, [])
    edges.get(first)!.push(second)
    edges.get(second)!.push(first)
  }
  for (let y = 0; y < rows - 1; y += 1) {
    for (let x = 0; x < columns - 1; x += 1) {
      const top = y * columns + x
      const bottom = top + columns
      const a = values[top]
      const b = values[top + 1]
      const c = values[bottom + 1]
      const d = values[bottom]
      const mask = Number(a > 0) + Number(b > 0) * 2 + Number(c > 0) * 4 + Number(d > 0) * 8
      if (!mask || mask === 15) continue
      let joins = EDGE_CASES[mask]
      if ((a + b + c + d) / 4 > 0) {
        if (mask === 5) joins = EDGE_CASES[10]
        if (mask === 10) joins = EDGE_CASES[5]
      }
      const ids = [top * 2, (top + 1) * 2 + 1, bottom * 2, top * 2 + 1]
      const coordinates = [
        { x: (x - 2 + a / (a - b)) * step, y: (y - 2) * step },
        { x: (x - 1) * step, y: (y - 2 + b / (b - c)) * step },
        { x: (x - 2 + d / (d - c)) * step, y: (y - 1) * step },
        { x: (x - 2) * step, y: (y - 2 + a / (a - d)) * step },
      ]
      for (const [first, second] of joins) {
        vertices.set(ids[first], coordinates[first])
        vertices.set(ids[second], coordinates[second])
        link(ids[first], ids[second])
      }
    }
  }

  const path = new Path2D()
  const visited = new Set<number>()
  for (const [start] of edges) {
    if (visited.has(start)) continue
    const points: Point[] = []
    let last = -1
    let next: number | undefined = start
    while (next !== undefined && !visited.has(next)) {
      visited.add(next)
      points.push(vertices.get(next)!)
      const following: number | undefined = edges.get(next)!.find(id => id !== last)
      last = next
      next = following
    }
    if (points.length < 3) continue
    const end = points[points.length - 1]
    path.moveTo((end.x + points[0].x) / 2, (end.y + points[0].y) / 2)
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i]
      const following = points[(i + 1) % points.length]
      path.quadraticCurveTo(point.x, point.y, (point.x + following.x) / 2, (point.y + following.y) / 2)
    }
    path.closePath()
  }
  return path
}

function fillContour(ctx: CanvasRenderingContext2D, path: Path2D, color: string | CanvasGradient) {
  ctx.fillStyle = color
  ctx.fill(path, 'evenodd')
}

/** Use shoreline distance for clean shoals where the river, coast, and islands meet. */
function shorelineDistance(width: number, height: number, field: Field): Field {
  const padding = 10
  const columns = width * 2 + padding * 2 + 1
  const rows = height * 2 + padding * 2 + 1
  const source = new Float32Array(columns * rows)
  const distance = new Float32Array(source.length).fill(Infinity)
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      const index = y * columns + x
      source[index] = field((x - padding) / 2, (y - padding) / 2)
      if (source[index] >= 0) distance[index] = 0
    }
  }

  const neighbors = [[-1, 0], [-2, -1], [-1, -1], [0, -1], [1, -1], [2, -1], [-1, -2], [1, -2]]
    .map(([x, y]) => ({ x, y, length: Math.hypot(x, y) / 2 }))
  for (const direction of [1, -1]) {
    for (let row = 2; row < rows - 2; row += 1) {
      for (let column = 2; column < columns - 2; column += 1) {
        const x = direction > 0 ? column : columns - column - 1
        const y = direction > 0 ? row : rows - row - 1
        const index = y * columns + x
        const elevation = source[index]
        if (elevation >= 0) continue
        let closest = distance[index]
        for (const offset of neighbors) {
          const neighbor = index + direction * (offset.x + offset.y * columns)
          const level = source[neighbor]
          const candidate = level >= 0 ? offset.length * -elevation / (level - elevation)
            : distance[neighbor] + offset.length
          closest = Math.min(closest, candidate)
        }
        distance[index] = closest
      }
    }
  }
  return (x, y) => {
    const key = (y * 2 + padding) * columns + x * 2 + padding
    return source[key] >= 0 ? source[key] : -Math.min(12, distance[key])
  }
}

function paintWater(ctx: CanvasRenderingContext2D, { width, height }: TerrainSize, depth: Field) {
  const water = ctx.createLinearGradient(0, 0, width, height)
  water.addColorStop(0, '#70bfd0')
  water.addColorStop(1, SEA_COLOR)
  ctx.fillStyle = water
  ctx.fillRect(0, 0, width, height)
  for (const [distance, color] of [
    [-2.4, '#a8dce21c'],
    [-1.2, '#a8dce22b'],
    [-0.42, '#b8e5e55a'],
  ] as const) {
    fillContour(ctx, contour(width, height, depth, distance), color)
  }
}

function paintLand(ctx: CanvasRenderingContext2D, { width, height }: TerrainSize, sample: TerrainSampler, margin: number, diorama: boolean) {
  const elevation: Field = (x, y) => sample(x, y).elevation
  const land = contour(width, height, elevation, 0)
  ctx.save()
  ctx.translate(0.16, 0.22)
  fillContour(ctx, land, '#2867755e')
  ctx.restore()
  fillContour(ctx, contour(width, height, elevation, -0.065), diorama ? '#e8dfb4' : '#c7e6df')

  const base = ctx.createLinearGradient(0, 0, width, height)
  base.addColorStop(0, diorama ? '#d5e2b0' : '#bbe0da')
  base.addColorStop(1, diorama ? '#adc89c' : '#8fc6c4')
  fillContour(ctx, land, base)

  ctx.save()
  ctx.clip(land, 'evenodd')
  if (diorama) {
    const woods: Field = (x, y) => sample(x, y).forest
    fillContour(ctx, contour(width, height, elevation, 0.76), '#a2bc882a')
    fillContour(ctx, contour(width, height, woods, 0.48), '#61987421')
    fillContour(ctx, contour(width, height, woods, 0.58), '#51896030')
    fillContour(ctx, contour(width, height, woods, 0.68), '#4a7e5633')
    ctx.restore()
    return
  }

  ctx.beginPath()
  for (let x = margin % 6; x < width; x += 6) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
  }
  for (let y = margin % 6; y < height; y += 6) {
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
  }
  ctx.lineWidth = 0.045
  ctx.strokeStyle = '#316c7624'
  ctx.stroke()
  ctx.restore()
}

export function drawTerrain(ctx: CanvasRenderingContext2D, map: CityMap, seed: number, margin = 0) {
  const area = { width: map.width + margin * 2, height: map.height + margin * 2 }
  const columns = area.width * 2 + 3
  const rows = area.height * 2 + 3
  const samples: (ReturnType<typeof sampleTerrain> | undefined)[] = new Array(columns * rows)
  function sample(x: number, y: number) {
    const column = x * 2 + 1
    const row = y * 2 + 1
    if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || column >= columns || row < 0 || row >= rows) {
      return sampleTerrain(seed, x - margin, y - margin, map.layout)
    }
    const key = row * columns + column
    return samples[key] ??= sampleTerrain(seed, x - margin, y - margin, map.layout)
  }
  const depth = shorelineDistance(area.width, area.height, (x, y) => sample(x, y).elevation)
  ctx.save()
  ctx.translate(-margin, -margin)
  paintWater(ctx, area, depth)
  paintLand(ctx, area, sample, margin, map.layout === 'diorama')
  ctx.restore()
}

export function drawMapTray(ctx: CanvasRenderingContext2D, { width, height }: TerrainSize, drop: Point) {
  const rim = 0.65
  const left = -rim
  const right = width + rim
  const top = -rim
  const bottom = height + rim
  ctx.save()

  // Several translucent shapes give the board a soft cast shadow without a per-frame blur.
  for (const [spread, color] of [[1.5, '#2f443406'], [0.94, '#2f44340d'], [0.42, '#2f44341a']] as const) {
    ctx.fillStyle = color
    ctx.fillRect(left + drop.x - spread, top + drop.y - spread, width + 2 * (rim + spread), height + 2 * (rim + spread))
  }

  const side = drop.x < 0 ? left : right
  ctx.fillStyle = '#839a86'
  ctx.beginPath()
  ctx.moveTo(side, top)
  ctx.lineTo(side + drop.x, top + drop.y)
  ctx.lineTo(side + drop.x, bottom + drop.y)
  ctx.lineTo(side, bottom)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#6f8979'
  ctx.beginPath()
  ctx.moveTo(left, bottom)
  ctx.lineTo(left + drop.x, bottom + drop.y)
  ctx.lineTo(right + drop.x, bottom + drop.y)
  ctx.lineTo(right, bottom)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#f1eed6'
  ctx.strokeStyle = '#728c79'
  ctx.lineWidth = 0.12
  ctx.fillRect(left, top, width + rim * 2, height + rim * 2)
  ctx.strokeRect(left, top, width + rim * 2, height + rim * 2)
  ctx.restore()
}

const FOLIAGE = [
  { dark: '#28717b', mid: '#4e9c9e', lit: '#78bdb0', bright: '#a7d5bc' },
  { dark: '#3b704e', mid: '#629c5a', lit: '#91b96b', bright: '#becd80' },
  { dark: '#3f7350', mid: '#6a9b54', lit: '#9ab967', bright: '#c0d582' },
  { dark: '#2f6a50', mid: '#548e58', lit: '#7cb176', bright: '#aaca82' },
] as const

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, heading = 0) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, heading, 0, Math.PI * 2)
  ctx.fill()
}

function treeShadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, projected: boolean) {
  const length = projected ? 1.77 : 1.34
  oval(ctx, x + radius * 0.87, y + radius * 0.64, radius * length, radius * 0.67, '#36574437', 0.47)
  oval(ctx, x + radius * 0.18, y + radius * 0.19, radius * 0.76, radius * 0.51, '#38594049', 0.39)
}

function pineLayer(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, lift: Point, index: number) {
  const colors = FOLIAGE[index]
  const topX = x + lift.x * 0.66
  const topY = y + lift.y * 0.66
  ctx.fillStyle = colors.dark
  ctx.beginPath()
  ctx.moveTo(topX - r * 0.06, topY - r * 0.82)
  ctx.quadraticCurveTo(x + r * 0.49, y - r * 0.36, x + r, y + r * 0.35)
  ctx.quadraticCurveTo(x + r * 0.36, y + r * 0.73, x - r * 0.83, y + r * 0.48)
  ctx.quadraticCurveTo(x - r, y + r * 0.32, x - r * 0.82, y + r * 0.12)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = colors.lit
  ctx.beginPath()
  ctx.moveTo(topX - r * 0.06, topY - r * 0.82)
  ctx.quadraticCurveTo(x + r * 0.04, y - r * 0.23, x - r * 0.045, y + r * 0.49)
  ctx.quadraticCurveTo(x - r * 0.42, y + r * 0.54, x - r * 0.83, y + r * 0.38)
  ctx.quadraticCurveTo(x - r * 0.47, y - r * 0.12, topX - r * 0.06, topY - r * 0.82)
  ctx.fill()
}

interface TreePosition {
  x: number
  y: number
  radius: number
  variation: number
}

function drawTree(ctx: CanvasRenderingContext2D, tree: TreePosition, up?: Point) {
  const { x, y, radius: r, variation } = tree
  const index = Math.min(FOLIAGE.length - 1, Math.floor(variation * FOLIAGE.length))
  const colors = FOLIAGE[index]
  const conifer = variation > 0.72
  const height = r * (conifer ? 1.55 : 1.06)
  const lift = up ? { x: up.x * height, y: up.y * height } : { x: -r * 0.09, y: -r * 0.27 }
  if (up) {
    ctx.strokeStyle = '#77694d'
    ctx.lineCap = 'round'
    ctx.lineWidth = r * 0.24
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + lift.x, y + lift.y)
    ctx.stroke()
  }
  const cx = x + lift.x
  const cy = y + lift.y
  if (conifer) {
    pineLayer(ctx, x + lift.x * 0.42, y + lift.y * 0.42, r * 0.93, lift, index)
    pineLayer(ctx, x + lift.x * 0.76, y + lift.y * 0.76 - r * 0.14, r * 0.75, lift, index)
    pineLayer(ctx, cx, cy - r * 0.33, r * 0.49, lift, index)
    return
  }

  oval(ctx, cx + r * 0.07, cy + r * 0.11, r * 0.97, r * 0.88, colors.dark, 0.34)
  oval(ctx, cx + r * 0.36, cy - r * 0.19, r * 0.65, r * 0.65, colors.mid, 0.41)
  oval(ctx, cx - r * 0.29, cy + r * 0.04, r * 0.66, r * 0.62, colors.mid)
  oval(ctx, cx - r * 0.28, cy - r * 0.29, r * 0.62, r * 0.58, colors.lit, -0.38)
  oval(ctx, cx + r * 0.23, cy - r * 0.40, r * 0.52, r * 0.48, colors.lit)
  oval(ctx, cx - r * 0.34, cy - r * 0.43, r * 0.32, r * 0.19, colors.bright, -0.36)
}

function drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  oval(ctx, x + r * 0.42, y + r * 0.37, r, r * 0.57, '#4a766646', 0.29)
  oval(ctx, x, y, r * 0.93, r * 0.67, '#8b9380', 0.25)
  ctx.fillStyle = '#bdbe9f'
  ctx.beginPath()
  ctx.moveTo(x - r * 0.77, y + r * 0.24)
  ctx.lineTo(x - r * 0.31, y - r * 0.60)
  ctx.lineTo(x + r * 0.45, y - r * 0.54)
  ctx.lineTo(x + r * 0.67, y - r * 0.13)
  ctx.lineTo(x - r * 0.02, y + r * 0.29)
  ctx.closePath()
  ctx.fill()
}

function isSettled(map: CityMap, x: number, y: number) {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false
  const tile = map.tiles[y * map.width + x]
  return Boolean(tile.building !== undefined || tile.zone || (tile.road && tile.road.kind !== 'tunnel'))
}

export function drawFlora(ctx: CanvasRenderingContext2D, map: CityMap, seed: number, up?: Point) {
  const trees: TreePosition[] = []
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const tile = map.tiles[y * map.width + x]
      if (tile.elevation < 0.28 || isSettled(map, x, y)) continue
      const random = artRandom(seed, x, y, 58)
      const px = x + 0.25 + artRandom(seed, x, y, 52) * 0.50
      const py = y + 0.27 + artRandom(seed, x, y, 53) * 0.49
      const size = artRandom(seed, x, y, 55)
      const nearRoad = isSettled(map, x - 1, y) || isSettled(map, x + 1, y) ||
        isSettled(map, x, y - 1) || isSettled(map, x, y + 1)
      if (tile.elevation < 1.12) {
        if (!nearRoad && random < 0.055 && sampleTerrain(seed, px, py, map.layout).elevation > 0.24) {
          drawRock(ctx, px, py, 0.087 + size * 0.15)
          if (size > 0.68) drawRock(ctx, px - 0.22, py + 0.15, 0.075)
        }
        continue
      }

      const forest = tile.terrain === 'forest'
      const chance = forest ? 0.14 + (tile.forest - 0.51) * 0.52 : 0.025
      if (random >= chance || (nearRoad && random > 0.025)) continue
      const radius = nearRoad ? 0.15 : forest ? 0.20 + size * 0.24 : 0.16 + size * 0.14
      trees.push({ x: px, y: py, radius, variation: artRandom(seed, x, y, 54) })
      if (!nearRoad && tile.forest > 0.64 && random < 0.19) {
        const direction = px > x + 0.5 ? -1 : 1
        trees.push({ x: px + direction * 0.32, y: py + 0.13, radius: radius * 0.69, variation: artRandom(seed, x, y, 56) })
      }
    }
  }

  const yaw = up ? Math.atan2(up.x, -up.y) : 0
  const depthX = -Math.sin(yaw)
  const depthY = Math.cos(yaw)
  trees.sort((a, b) => (a.x - b.x) * depthX + (a.y - b.y) * depthY)
  for (const tree of trees) treeShadow(ctx, tree.x, tree.y, tree.radius, Boolean(up))
  for (const tree of trees) drawTree(ctx, tree, up)
}
