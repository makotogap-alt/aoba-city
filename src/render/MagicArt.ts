import { activeAttributes, isGenerator, MAGIC_ATTRIBUTES, MAGIC_GENERATORS, MANA_TOWER_RANGE, type MagicAttribute, type MagicOverlay } from '../sim/MagicConfig'
import { magicSnapshot } from '../sim/MagicSystem'
import { ensureMagic, lotCenter, readDeposit } from '../sim/ManaResources'
import { utilityDirections, utilityTopology, type UtilityTopology } from '../sim/UtilityTopology'
import type { Bounds, GameState, RenderPreview } from '../sim/types'

const wires = new WeakMap<UtilityTopology, Map<number, Path2D>>()
const wireColors = ['#e9addb', '#84ded2', '#f5c472', '#91b8f4', '#b7d37a', '#ef9f90']

export function paintEssence(ctx: CanvasRenderingContext2D, state: GameState, mode: MagicOverlay, area: Bounds) {
  const kind = mode.split('-')[1] as MagicAttribute
  const magic = ensureMagic(state)
  const field = magic.concentrations[kind]
  const deposits = magic.deposits[kind]
  const color = MAGIC_ATTRIBUTES[kind].color.slice(1).match(/../g)!.map(value => Number.parseInt(value, 16))
  const image = ctx.createImageData(area.width, area.height)
  for (let y = 0; y < area.height; y++) {
    for (let x = 0; x < area.width; x++) {
      const index = (y + area.y) * state.map.width + x + area.x
      const pixel = (y * area.width + x) * 4
      let concentration = field[index] / 100
      if (deposits?.[index]) {
        const { remaining, capacity } = readDeposit(magic, kind, index, state.day)
        concentration *= remaining / Math.max(1, capacity)
      }
      image.data[pixel] = color[0]
      image.data[pixel + 1] = color[1]
      image.data[pixel + 2] = color[2]
      image.data[pixel + 3] = Math.round(190 * concentration ** .77)
    }
  }
  ctx.putImageData(image, 0, 0)
}

function circle(ctx: CanvasRenderingContext2D, lot: Bounds, radius: number, color: string, fill: string) {
  const center = lotCenter(lot)
  ctx.beginPath()
  ctx.arc(center.x + .5, center.y + .5, radius, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = color
  ctx.stroke()
}

export function drawTowerRanges(ctx: CanvasRenderingContext2D, state: GameState) {
  ctx.save()
  ctx.lineWidth = .105
  for (const { building, network } of magicSnapshot(state).towers) {
    const on = network !== undefined
    ctx.setLineDash(on ? [] : [.38, .24])
    circle(ctx, building, MANA_TOWER_RANGE, on ? '#e9c8f7' : '#ccba9d', on ? '#b889ca32' : '#c9bba018')
  }
  ctx.restore()
}

export function drawMagicBuildRange(ctx: CanvasRenderingContext2D, preview: RenderPreview) {
  const building = preview.building
  if (!building) return
  const spec = isGenerator(building.kind) ? MAGIC_GENERATORS[building.kind] : undefined
  if (!spec && building.kind !== 'manaTower') return
  const color = spec ? MAGIC_ATTRIBUTES[spec.attribute].color : '#e9c8f7'
  ctx.save()
  ctx.lineWidth = .09
  ctx.setLineDash([.35, .22])
  circle(ctx, building, spec?.range ?? MANA_TOWER_RANGE, color, `${color}20`)
  ctx.restore()
}

export function drawMagicNetworks(ctx: CanvasRenderingContext2D, state: GameState) {
  const topology = utilityTopology(state.map, 'powerLine')
  let paths = wires.get(topology)
  if (!paths) {
    paths = new Map()
    const { width, height } = state.map
    const directions = utilityDirections('powerLine').filter(({ x, y }) => y > 0 || (y === 0 && x > 0))
    for (const { x, y } of topology.sites) {
      const id = topology.ids[y * width + x]
      let path = paths.get(id)
      if (!path) { path = new Path2D(); paths.set(id, path) }
      path.moveTo(x + .4, y + .5)
      path.lineTo(x + .6, y + .5)
      for (const step of directions) {
        const nx = x + step.x, ny = y + step.y
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || topology.ids[ny * width + nx] !== id) continue
        path.moveTo(x + .5, y + .5)
        path.lineTo(nx + .5, ny + .5)
      }
    }
    wires.set(topology, paths)
  }
  const flowing = new Set(magicSnapshot(state).networks.filter(({ attributes }) => activeAttributes.some(kind => attributes[kind].supply > 0)).map(({ id }) => id))
  ctx.save()
  ctx.lineCap = 'round'
  for (const [id, path] of paths) {
    ctx.setLineDash(flowing.has(id) ? [] : [.32, .19])
    ctx.lineWidth = .32
    ctx.strokeStyle = '#2e2725c9'
    ctx.stroke(path)
    ctx.lineWidth = .17
    ctx.strokeStyle = wireColors[id % wireColors.length]
    ctx.stroke(path)
  }
  ctx.restore()
}

export function drawMagicStatus(ctx: CanvasRenderingContext2D, state: GameState, mode: MagicOverlay, area: Bounds) {
  const kind = mode.split('-')[1] as MagicAttribute | undefined
  const snapshot = magicSnapshot(state)
  ctx.save()
  ctx.lineWidth = .11
  for (const building of state.buildings) {
    const { x, y, width, height } = building
    if (x >= area.x + area.width || y >= area.y + area.height || x + width <= area.x || y + height <= area.y) continue
    const report = snapshot.buildings.get(building.id)
    if (!report?.eligible) continue
    const demand = kind ? report.demand[kind] ?? 0 : activeAttributes.reduce((total, attribute) => total + (report.demand[attribute] ?? 0), 0)
    if (!demand) continue
    const fulfillment = kind ? (report.received[kind] ?? 0) / demand : report.fulfillment
    if (mode === 'manaShortage' && fulfillment >= .999) continue
    ctx.strokeStyle = fulfillment < .999 ? '#fbad81' : MAGIC_ATTRIBUTES[kind!].color
    ctx.fillStyle = fulfillment < .999 ? '#d46b4f36' : `${ctx.strokeStyle.slice(0, 7)}32`
    ctx.setLineDash(fulfillment < .999 ? [.24, .15] : [])
    ctx.fillRect(x + .04, y + .04, width - .08, height - .08)
    ctx.strokeRect(x + .04, y + .04, width - .08, height - .08)
  }
  ctx.restore()
}
