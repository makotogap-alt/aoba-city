import { isFacilityKind } from '../sim/config'
import type { Building, Point } from '../sim/types'
import { facility, landmarkPrimaryStructure, scenic } from './BuildingLandmarks'
import { commerce, cottage, housing, industry, lotPrimaryStructure, unfinished } from './BuildingLots'
import { drawPlanBuilding } from './PlanBuildings'
import { buildingView, line, type Canvas } from './BuildingPrimitives'

interface BuildingFrame {
  day: number
  time: number
  /** Ground-space movement that projects a one-tile vertical rise on screen. */
  elevation?: Point
}

export interface BuildingHitBounds {
  x: number
  y: number
  width: number
  height: number
  elevation: number
}

function entrancePath(ctx: Canvas, building: Building) {
  const entrance = building.entrance
  if (!entrance) return
  const roadX = entrance.x + 0.5
  const roadY = entrance.y + 0.5
  const edgeX = Math.max(building.x, Math.min(building.x + building.width, roadX))
  const edgeY = Math.max(building.y, Math.min(building.y + building.height, roadY))
  const distance = Math.hypot(roadX - edgeX, roadY - edgeY)
  if (distance <= 0.26 || distance > 2.5) return
  const dx = (roadX - edgeX) / distance
  const dy = (roadY - edgeY) / distance
  const width = building.kind === 'residential' || building.kind === 'cottage' ? 0.14 : 0.22
  const centerX = building.x + building.width / 2
  const centerY = building.y + building.height / 2
  line(ctx, '#b7d1cf', width + 0.035, roadX - dx * 0.29, roadY - dy * 0.29, edgeX, edgeY, centerX, centerY)
  line(ctx, '#f6faef', width, roadX - dx * 0.29, roadY - dy * 0.29, edgeX, edgeY, centerX, centerY)
}

export function buildingHitBounds(building: Building, day: number): BuildingHitBounds | undefined {
  const part = landmarkPrimaryStructure(building, day)
    ?? (day >= building.readyAt ? lotPrimaryStructure(building) : undefined)
  if (!part) return undefined
  return {
    x: building.x + part.x / 48 * building.width,
    y: building.y + part.y / 48 * building.height,
    width: part.w / 48 * building.width,
    height: part.d / 48 * building.height,
    elevation: (part.z ?? 0) + part.h,
  }
}

export function drawBuilding(ctx: Canvas, building: Building, frame?: BuildingFrame) {
  const day = frame?.day ?? building.readyAt
  const view = buildingView(building, frame?.elevation)
  ctx.save()
  entrancePath(ctx, building)
  ctx.translate(building.x, building.y)
  ctx.scale(building.width / 48, building.height / 48)
  if (!frame?.elevation && day >= building.readyAt && drawPlanBuilding(ctx, building)) {
    ctx.restore()
    return
  }
  if (isFacilityKind(building.kind)) {
    facility(ctx, building.kind, building, view, day)
  } else if (day < building.readyAt && !building.scenic) {
    unfinished(ctx, building, view, day)
  } else {
    switch (building.kind) {
      case 'residential':
        housing(ctx, building, view)
        break
      case 'commercial':
        commerce(ctx, building, view)
        break
      case 'industrial':
        industry(ctx, building, view)
        break
      case 'cottage':
        cottage(ctx, building, view)
        break
      default:
        scenic(ctx, building, view)
    }
  }
  ctx.restore()
}
