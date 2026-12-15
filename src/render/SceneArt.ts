import { createIncidentIndicatorReader, createTileIndicatorReader } from '../sim/EnvironmentSystem'
import type { IndustryOverlay } from '../sim/IndustryConfig'
import type { MagicOverlay } from '../sim/MagicConfig'
import { availableParcels, inPlayable, ownedParcels } from '../sim/MapSystem'
import { utilityNetwork } from '../sim/UtilitySystem'
import type { Bounds, CityMap, Demolition, GameState, Overlay, Point, RenderPreview, ZoneKind } from '../sim/types'
import { CITY_PALETTE, ZONE_PALETTE } from '../visual/CityPalette'
import { FACILITY_COLORS } from '../visual/FacilityTheme'
import { drawFacilitySymbol } from './BuildingSymbols'
import { artRandom } from './TerrainArt'
import { utilityColor } from './UtilityArt'

const zones: ZoneKind[] = ['residential', 'commercial', 'industrial']

export function drawZones(ctx: CanvasRenderingContext2D, map: CityMap, bounds: Bounds) {
  const fills = new Map(zones.map(zone => [zone, new Path2D()]))
  const edges = new Map(zones.map(zone => [zone, new Path2D()]))
  const at = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return
    const tile = map.tiles[y * map.width + x]
    return tile.building === undefined && !tile.road ? tile.zone : undefined
  }

  for (let y = bounds.y; y < bounds.y + bounds.height; y += 1) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x += 1) {
      const kind = at(x, y)
      if (!kind) continue
      fills.get(kind)!.rect(x, y, 1, 1)
      const edge = edges.get(kind)!
      if (at(x, y - 1) !== kind) { edge.moveTo(x + 0.035, y + 0.04); edge.lineTo(x + 0.965, y + 0.04) }
      if (at(x, y + 1) !== kind) { edge.moveTo(x + 0.035, y + 0.96); edge.lineTo(x + 0.965, y + 0.96) }
      if (at(x - 1, y) !== kind) { edge.moveTo(x + 0.04, y + 0.035); edge.lineTo(x + 0.04, y + 0.965) }
      if (at(x + 1, y) !== kind) { edge.moveTo(x + 0.96, y + 0.035); edge.lineTo(x + 0.96, y + 0.965) }
    }
  }
  ctx.save()
  for (const kind of zones) {
    const palette = ZONE_PALETTE[kind]
    ctx.fillStyle = palette.fill + '38'
    ctx.fill(fills.get(kind)!)
    ctx.lineWidth = 0.04
    ctx.strokeStyle = palette.ink + '7d'
    ctx.lineCap = 'round'
    ctx.stroke(edges.get(kind)!)
  }
  ctx.restore()
}

export function drawPlayableBounds(ctx: CanvasRenderingContext2D, map: CityMap, grid: boolean, market: boolean, scale: number) {
  const owned = ownedParcels(map)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, map.width, map.height)
  for (const { x, y, width, height } of owned) ctx.rect(x, y, width, height)
  ctx.fillStyle = map.layout === 'diorama' ? '#263e463a' : '#263e4650'
  ctx.fill('evenodd')

  ctx.strokeStyle = grid || market ? '#ffffe9e0' : '#fffcefbd'
  ctx.lineWidth = Math.max(0.045, 1.2 / scale)
  ctx.beginPath()
  for (const { x, y, width, height } of owned) {
    const right = x + width
    const bottom = y + height
    if (!inPlayable(map, { x, y: y - 1 })) { ctx.moveTo(x, y); ctx.lineTo(right, y) }
    if (!inPlayable(map, { x: right, y })) { ctx.moveTo(right, y); ctx.lineTo(right, bottom) }
    if (!inPlayable(map, { x, y: bottom })) { ctx.moveTo(right, bottom); ctx.lineTo(x, bottom) }
    if (!inPlayable(map, { x: x - 1, y })) { ctx.moveTo(x, bottom); ctx.lineTo(x, y) }
  }
  ctx.stroke()

  if (grid) {
    ctx.beginPath()
    for (const { x, y, width, height } of owned) {
      for (let i = x; i < x + width; i++) {
        ctx.moveTo(i, y)
        ctx.lineTo(i, y + height)
      }
      for (let i = y; i < y + height; i++) {
        ctx.moveTo(x, i)
        ctx.lineTo(x + width, i)
      }
    }
    ctx.strokeStyle = CITY_PALETTE.ink + '24'
    ctx.lineWidth = 0.027
    ctx.stroke()
  }

  if (market) {
    const labelSize = Math.max(0.8, 10 / scale)
    ctx.font = `700 ${labelSize}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const { id, x, y, width, height } of availableParcels(map)) {
      ctx.fillStyle = '#fff0a02e'
      ctx.fillRect(x, y, width, height)
      ctx.strokeStyle = '#fff3b4'
      ctx.lineWidth = Math.max(0.065, 1.2 / scale)
      ctx.setLineDash([0.38, 0.24])
      ctx.strokeRect(x, y, width, height)
      const cx = x + width / 2
      const cy = y + height / 2
      ctx.fillStyle = '#263a39'
      ctx.beginPath()
      ctx.roundRect(cx - 1.2 * labelSize, cy - 0.77 * labelSize, 2.4 * labelSize, 1.54 * labelSize, 0.26 * labelSize)
      ctx.fill()
      ctx.fillStyle = '#fff3b4'
      ctx.fillText(id, cx, cy)
    }
  }
  ctx.restore()
}

export function drawLandmarkLabels(ctx: CanvasRenderingContext2D, map: CityMap, zoom: number, scale: number) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const labelScale = Math.max(0.038, 0.77 / scale)
  for (const landmark of map.landmarks) {
    const water = landmark.kind === 'water'
    if (zoom > 1.55 && !water) continue
    ctx.save()
    ctx.translate(landmark.x, landmark.y)
    ctx.scale(labelScale, labelScale)
    ctx.fillStyle = water ? CITY_PALETTE.waterInk + 'bd' : CITY_PALETTE.ink + '87'
    ctx.font = water
      ? '600 12px "Noto Sans JP", "Hiragino Sans", Meiryo, sans-serif'
      : '500 10.5px "Noto Sans JP", "Hiragino Sans", Meiryo, sans-serif'
    const characters = [...landmark.name]
    const spacing = water ? 17.4 : 13.4
    for (const [index, character] of characters.entries()) {
      ctx.fillText(character, (index - (characters.length - 1) / 2) * spacing, 0)
    }
    ctx.restore()
  }
  ctx.restore()
}

function cornerOutline(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, length: number) {
  const path = new Path2D()
  for (const [ax, ay, sx, sy] of [[x, y, 1, 1], [x + width, y, -1, 1], [x, y + height, 1, -1], [x + width, y + height, -1, -1]]) {
    path.moveTo(ax + sx * length, ay)
    path.lineTo(ax, ay)
    path.lineTo(ax, ay + sy * length)
  }
  ctx.stroke(path)
}

export function drawSelection(ctx: CanvasRenderingContext2D, state: GameState, point: Point) {
  const { map } = state
  if (point.x < 0 || point.y < 0 || point.x >= map.width || point.y >= map.height) return
  const tile = map.tiles[point.y * map.width + point.x]
  const building = tile.building !== undefined ? state.buildings.find(item => item.id === tile.building) : undefined
  const x = (building?.x ?? point.x) + 0.035
  const y = (building?.y ?? point.y) + 0.035
  const width = (building?.width ?? 1) - 0.07
  const height = (building?.height ?? 1) - 0.07
  ctx.save()
  ctx.strokeStyle = CITY_PALETTE.paper + 'cf'
  ctx.lineWidth = 0.043
  ctx.strokeRect(x, y, width, height)
  ctx.strokeStyle = CITY_PALETTE.ink
  ctx.lineWidth = 0.14
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  cornerOutline(ctx, x, y, width, height, 0.20)
  ctx.strokeStyle = CITY_PALETTE.paper
  ctx.lineWidth = 0.073
  cornerOutline(ctx, x, y, width, height, 0.20)
  ctx.restore()
}

function drawRoadPreview(ctx: CanvasRenderingContext2D, preview: RenderPreview, color: string) {
  const { points } = preview
  if (!points.length) return
  const path = new Path2D()
  path.moveTo(points[0].x + 0.5, points[0].y + 0.5)
  for (let i = 1; i < points.length - 1; i += 1) {
    const point = points[i]
    const next = points[i + 1]
    path.quadraticCurveTo(point.x + 0.5, point.y + 0.5, (point.x + next.x) / 2 + 0.5, (point.y + next.y) / 2 + 0.5)
  }
  const end = points[points.length - 1]
  path.lineTo(end.x + 0.5 + (points.length === 1 ? 0.002 : 0), end.y + 0.5)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 0.73
  ctx.strokeStyle = CITY_PALETTE.paper + 'cb'
  ctx.stroke(path)
  ctx.lineWidth = 0.59
  ctx.strokeStyle = color + 'd9'
  ctx.stroke(path)
  ctx.setLineDash([0.14, 0.11])
  ctx.strokeStyle = CITY_PALETTE.paper
  ctx.lineWidth = 0.04
  ctx.stroke(path)
  ctx.setLineDash([])

  if (preview.origin) drawRoadOrigin(ctx, preview.origin, color)
}

export function drawRoadOrigin(ctx: CanvasRenderingContext2D, point: Point, color: string = ZONE_PALETTE.residential.ink) {
  ctx.save()
  ctx.strokeStyle = CITY_PALETTE.paper
  ctx.fillStyle = color
  ctx.lineWidth = 0.06
  ctx.beginPath()
  ctx.arc(point.x + 0.5, point.y + 0.5, 0.16, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

export function drawPreview(ctx: CanvasRenderingContext2D, preview: RenderPreview) {
  if (!preview.points.length) return
  const facility = preview.facility
  const theme = facility ? FACILITY_COLORS[facility] : undefined
  const color = !preview.valid || preview.tool === 'bulldoze' ? '#dc796e' : '#7bc890'
  ctx.save()
  if (preview.utility) {
    const lineColor = preview.valid ? utilityColor[preview.utility] : '#a23e4c'
    const path = new Path2D()
    const [first, ...route] = preview.points
    path.moveTo(first.x + .5, first.y + .5)
    for (const point of route) path.lineTo(point.x + .5, point.y + .5)
    ctx.lineJoin = 'round'
    ctx.lineWidth = .26
    ctx.strokeStyle = CITY_PALETTE.paper
    ctx.stroke(path)
    ctx.lineWidth = .14
    ctx.strokeStyle = lineColor
    ctx.stroke(path)
    drawRoadOrigin(ctx, preview.origin ?? first, lineColor)
  } else if (preview.tool === 'road') {
    drawRoadPreview(ctx, preview, color)
  } else {
    ctx.fillStyle = color + '78'
    ctx.strokeStyle = color
    ctx.lineWidth = 0.043
    const area = new Set(preview.points.map(point => `${point.x},${point.y}`))
    ctx.beginPath()
    for (const { x, y } of preview.points) {
      ctx.fillRect(x, y, 1, 1)
      if (!area.has(`${x},${y - 1}`)) { ctx.moveTo(x, y); ctx.lineTo(x + 1, y) }
      if (!area.has(`${x},${y + 1}`)) { ctx.moveTo(x, y + 1); ctx.lineTo(x + 1, y + 1) }
      if (!area.has(`${x - 1},${y}`)) { ctx.moveTo(x, y); ctx.lineTo(x, y + 1) }
      if (!area.has(`${x + 1},${y}`)) { ctx.moveTo(x + 1, y); ctx.lineTo(x + 1, y + 1) }
    }
    ctx.stroke()
    if (facility && theme) {
      const columns = preview.points.map(point => point.x)
      const rows = preview.points.map(point => point.y)
      const left = Math.min(...columns)
      const top = Math.min(...rows)
      const width = Math.max(...columns) - left + 1
      const height = Math.max(...rows) - top + 1
      const x = left + width / 2
      const y = top + height / 2
      const radius = Math.min(0.55, 0.33 * Math.min(width, height))
      ctx.beginPath()
      ctx.roundRect(x - radius, y - radius, radius * 2, radius * 2, radius * 0.34)
      ctx.fillStyle = theme.fill
      ctx.fill()
      ctx.strokeStyle = theme.ink
      ctx.stroke()
      drawFacilitySymbol(ctx, facility, x, y, radius * 0.72)
    }
  }
  ctx.restore()
}

type CoverageMode = Exclude<Overlay, 'none' | 'traffic' | MagicOverlay | IndustryOverlay>
const indicatorColors: Record<CoverageMode, { low: number[]; high: number[]; base: number; intensity: number }> = {
  power: { low: [172, 120, 110], high: [239, 201, 104], base: 0.075, intensity: 0.47 },
  water: { low: [151, 127, 113], high: [84, 170, 196], base: 0.068, intensity: 0.46 },
  services: { low: [152, 140, 162], high: [83, 171, 126], base: 0.075, intensity: 0.52 },
  pollution: { low: [142, 159, 133], high: [206, 106, 86], base: 0.01, intensity: 0.70 },
  value: { low: [208, 183, 120], high: [70, 158, 141], base: 0.14, intensity: 0.53 },
  happiness: { low: [202, 122, 114], high: [108, 184, 134], base: 0.10, intensity: 0.48 },
  density: { low: [130, 139, 180], high: [120, 104, 177], base: 0.0, intensity: 0.70 },
  health: { low: [248, 204, 174], high: [200, 66, 75], base: 0.0, intensity: 0.80 },
  crime: { low: [215, 190, 232], high: [130, 61, 160], base: 0.0, intensity: 0.80 },
}

export function paintCoverageOverlay(
  ctx: CanvasRenderingContext2D, state: GameState, mode: CoverageMode, congestion?: ReadonlyMap<number, number>,
  bounds: Bounds = { x: 0, y: 0, width: state.map.width, height: state.map.height },
) {
  const { map } = state
  const groundColors = indicatorColors[mode]
  const waterColors = { low: [125, 141, 179], high: [104, 50, 139], base: 0, intensity: .75 }
  const persistent = mode === 'pollution' && map.layout === 'diorama'
  const incident = mode === 'health' || mode === 'crime'
  const readWater = mode === 'water' && map.layout === 'diorama' ? utilityNetwork(state).at : undefined
  const image = ctx.createImageData(bounds.width, bounds.height)
  let sample: (point: Point) => number
  if (persistent) {
    sample = point => map.tiles[point.y * map.width + point.x].pollution ?? 0
  } else if (mode === 'power' || mode === 'water') {
    const { at } = utilityNetwork(state)
    sample = point => at(point)[mode]
  } else if (incident) {
    const read = createIncidentIndicatorReader(state)
    sample = point => read(point)[mode]
  } else {
    const read = createTileIndicatorReader(state, congestion)
    sample = point => read(point)[mode]
  }
  for (let y = bounds.y; y < bounds.y + bounds.height; y += 1) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x += 1) {
      const index = y * map.width + x
      const pixel = ((y - bounds.y) * bounds.width + x - bounds.x) * 4
      const water = map.tiles[index].terrain === 'water'
      if (water && mode !== 'pollution') continue
      const colors = water && persistent ? waterColors : groundColors
      const point = { x, y }
      const supply = readWater?.(point)
      const value = Math.min(1, Math.max(0, supply?.water ?? sample(point)))
      const strength = incident || mode === 'density' ? Math.sqrt(value) : value
      const colorWeight = mode === 'pollution' ? Math.min(1, value * 2.8) : incident ? strength : value
      const waterRisk = supply ? Math.min(1, supply.waterContamination * 3.5) * value : 0
      for (let color = 0; color < 3; color += 1) {
        const normal = colors.low[color] + (colors.high[color] - colors.low[color]) * colorWeight
        image.data[pixel + color] = normal + (waterColors.high[color] - normal) * waterRisk
      }
      const opacity = persistent ? Math.sqrt(value) : mode === 'pollution' ? Math.min(1, value * 3.5) : strength
      image.data[pixel + 3] = Math.round(255 * Math.min(0.82, colors.base + opacity * colors.intensity))
    }
  }
  ctx.putImageData(image, 0, 0)
}

export function drawDemolition(ctx: CanvasRenderingContext2D, effect: Demolition, now: number) {
  const elapsed = (now - effect.time) / 850
  if (elapsed < 0 || elapsed > 1) return
  const cx = effect.x + effect.width / 2
  const cy = effect.y + effect.height / 2
  const particles = Math.min(22, Math.ceil(effect.width * effect.height * 9))
  ctx.save()
  ctx.globalAlpha = 1 - elapsed
  for (let i = 0; i < particles; i += 1) {
    const angle = artRandom(i, effect.x, effect.y, 84) * Math.PI * 2
    const distance = artRandom(i, effect.x, effect.y, 85) * 1.17 + 0.27
    const ease = elapsed * (2 - elapsed)
    const x = cx + Math.cos(angle) * distance * (0.15 + ease) * Math.min(effect.width, 2)
    const y = cy + Math.sin(angle) * distance * (0.15 + ease) * Math.min(effect.height, 2)
    const size = (0.09 + artRandom(i, effect.x, effect.y, 86) * 0.11) * (0.43 + ease)
    ctx.fillStyle = i % 3 ? '#e5dfc2' : '#f3ead4'
    ctx.beginPath()
    ctx.ellipse(x, y, size, size * 0.73, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
