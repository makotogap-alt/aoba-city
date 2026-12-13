import { isReady } from './BuildingSystem'
import { FACILITIES, isFacilityKind } from './config'
import type { Building, FacilityKind, GameState, Point } from './types'

export { createIncidentCoverageReader } from './IncidentRouting'

type ServiceIndex = Record<FacilityKind, Building[]>

export function servicesInOperation(state: GameState): ServiceIndex {
  const services = {} as ServiceIndex
  for (const kind of Object.keys(FACILITIES) as FacilityKind[]) services[kind] = []
  for (const building of state.buildings) {
    if (!isFacilityKind(building.kind) || !isReady(building, state.day) || !building.entrance) continue
    services[building.kind].push(building)
  }
  return services
}

export function coveredFraction(services: ServiceIndex, kind: FacilityKind, point: Point, demand: number): number {
  const spec = FACILITIES[kind]
  if (!spec.range) return 0
  let capacity = 0
  for (const facility of services[kind]) {
    const dx = point.x - facility.x - (facility.width - 1) / 2
    const dy = point.y - facility.y - (facility.height - 1) / 2
    const distanceSquared = dx * dx + dy * dy
    if (distanceSquared > spec.range * spec.range) continue
    capacity += facility.capacity * facility.condition * (1 - 0.22 * distanceSquared / (spec.range * spec.range))
  }
  return Math.min(1, capacity / Math.max(1, demand))
}

export function serviceCoverage(services: ServiceIndex, point: Point, demand: number, responseCoverage = 0,
  garbage = coveredFraction(services, 'waste', point, demand),
): number {
  const kinds = ['school', 'fire', 'park'] as const
  return kinds.reduce((sum, kind) => sum + coveredFraction(services, kind, point, demand), responseCoverage + garbage) / 6
}
