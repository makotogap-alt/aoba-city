import { ownedParcels } from '../sim/MapSystem'
import { createIncidentCoverageReader, incidentFacility } from '../sim/IncidentRouting'
import { isZoneKind } from '../sim/config'
import type { GameState, IncidentFacilityKind, Point, RenderPreview } from '../sim/types'
import { CITY_PALETTE } from '../visual/CityPalette'
import { FACILITY_COLORS } from '../visual/FacilityTheme'
import { drawFacilitySymbol } from './BuildingSymbols'
import { unprojectPoint, type Projection } from './CameraProjection'

export interface ServiceSite {
  facility: IncidentFacilityKind
  origin: Point
}

function responseFacility(facility?: RenderPreview['facility']): IncidentFacilityKind | undefined {
  return facility === 'hospital' || facility === 'police' ? facility : undefined
}

export function previewServiceSite(preview?: RenderPreview): ServiceSite | undefined {
  if (!preview?.valid || !preview.points.length) return
  const facility = responseFacility(preview.facility)
  if (!facility) return
  return {
    facility,
    origin: {
      x: Math.min(...preview.points.map(point => point.x)),
      y: Math.min(...preview.points.map(point => point.y)),
    },
  }
}

export function paintIncidentReach(ctx: CanvasRenderingContext2D, state: GameState, site: ServiceSite): Path2D {
  const { map } = state
  const reach = createIncidentCoverageReader(state, site.facility, site.origin)
  const color = FACILITY_COLORS[site.facility].ink
  const channels = [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16))
  const image = ctx.createImageData(map.width, map.height)
  for (const { x, y, width, height } of ownedParcels(map)) {
    for (let tileY = y; tileY < y + height; tileY++) {
      for (let tileX = x; tileX < x + width; tileX++) {
        const index = tileY * map.width + tileX
        if (map.tiles[index].terrain === 'water') continue
        const strength = reach({ x: tileX, y: tileY })
        if (strength <= 0) continue
        const offset = index * 4
        image.data[offset] = channels[0]
        image.data[offset + 1] = channels[1]
        image.data[offset + 2] = channels[2]
        image.data[offset + 3] = Math.round(92 * Math.sqrt(strength))
      }
    }
  }
  ctx.putImageData(image, 0, 0)

  const affected = new Path2D()
  for (const building of state.buildings) {
    const eligible = site.facility === 'hospital' ? building.kind === 'residential' : isZoneKind(building.kind)
    if (!eligible || building.occupants <= 0 || reach(building) <= 0) continue
    affected.roundRect(building.x, building.y, building.width, building.height, 0.11)
  }
  return affected
}

export function drawIncidentReach(ctx: CanvasRenderingContext2D, path: Path2D, facility: IncidentFacilityKind) {
  ctx.save()
  ctx.lineWidth = 0.12
  ctx.strokeStyle = CITY_PALETTE.paper + 'dc'
  ctx.stroke(path)
  ctx.lineWidth = 0.064
  ctx.strokeStyle = FACILITY_COLORS[facility].ink
  ctx.stroke(path)
  ctx.restore()
}

export function drawIncidentMarkers(ctx: CanvasRenderingContext2D, state: GameState, projection: Projection, facility: IncidentFacilityKind) {
  const incidents = state.incidents?.active
  if (!incidents?.length) return
  const priority = { local: 0, regional: 1, waiting: 2 }
  const byTile = new Map<string, (typeof incidents)[number]>()
  for (const incident of incidents) {
    if (incidentFacility(incident.kind) !== facility) continue
    const key = `${incident.origin.x},${incident.origin.y}`
    const previous = byTile.get(key)
    if (!previous || priority[incident.status] > priority[previous.status]) byTile.set(key, incident)
  }
  const right = unprojectPoint(projection, { x: 1, y: 0 })
  const down = unprojectPoint(projection, { x: 0, y: 1 })
  const colors = FACILITY_COLORS[facility]

  for (const incident of byTile.values()) {
    const waiting = incident.status === 'waiting'
    const active = incident.status === 'local'
    ctx.save()
    ctx.translate(incident.origin.x + 0.5, incident.origin.y + 0.5)
    ctx.transform(right.x, right.y, down.x, down.y, 0, 0)
    ctx.lineCap = 'round'
    ctx.strokeStyle = colors.ink
    ctx.lineWidth = 0.055
    ctx.beginPath()
    ctx.moveTo(0, -0.09)
    ctx.lineTo(0, -0.33)
    ctx.stroke()

    ctx.fillStyle = waiting ? colors.fill : CITY_PALETTE.paper
    ctx.beginPath()
    ctx.roundRect(-0.25, -0.79, 0.5, 0.5, 0.125)
    ctx.fill()
    if (!waiting && !active) ctx.setLineDash([0.075, 0.045])
    ctx.stroke()
    ctx.setLineDash([])
    drawFacilitySymbol(ctx, facility, 0, -0.54, 0.15)
    ctx.restore()
  }
}
