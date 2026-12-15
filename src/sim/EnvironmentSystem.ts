import { INCIDENT_CONFIG } from './config'
import { createBuildingIncidentReader } from './IncidentStatus'
import type { IndustryOverlay } from './IndustryConfig'
import type { MagicOverlay } from './MagicConfig'
import { coveredFraction, createIncidentCoverageReader, serviceCoverage, servicesInOperation } from './PublicServiceSystem'
import { utilityNetwork } from './UtilitySystem'
import { tileAt } from './MapSystem'
import type { GameState, Overlay, Point } from './types'

const clamp = (value: number) => Math.min(1, Math.max(0, value))
type Indicator = Exclude<Overlay, 'none' | MagicOverlay | IndustryOverlay>
type IndicatorValues = Record<Indicator, number>

export interface LocalEnvironment {
  air: number
  noise: number
  soil: number
  waterPollution: number
  greenspace: number
  pollution: number
  value: number
}

type IncidentIndicators = Pick<IndicatorValues, 'health' | 'crime'>
const emptyIncidentIndicators: IncidentIndicators = { health: 0, crime: 0 }

export function createIncidentIndicatorReader(state: GameState): (point: Point) => IncidentIndicators {
  const { map } = state
  const modern = map.layout === 'diorama'
  if (!modern && !state.incidents?.active.length && !Object.keys(state.incidents?.impacts ?? {}).length) return () => emptyIncidentIndicators
  const { width, height } = map
  const readIncidents = createBuildingIncidentReader(state)
  const affected = new Map<number, IncidentIndicators>()
  for (const building of state.buildings) {
    const { healthImpact, safetyImpact } = readIncidents(building.id, building.occupants)
    if (!healthImpact && !safetyImpact) continue
    const right = building.x + building.width - 1
    const bottom = building.y + building.height - 1
    for (let y = Math.max(0, building.y - 1); y <= Math.min(height - 1, bottom + 1); y++) {
      for (let x = Math.max(0, building.x - 1); x <= Math.min(width - 1, right + 1); x++) {
        const key = y * width + x
        const previous = affected.get(key) ?? emptyIncidentIndicators
        const dx = Math.max(0, building.x - x, x - right)
        const dy = Math.max(0, building.y - y, y - bottom)
        const falloff = 1 / (1 + dx * dx + dy * dy)
        affected.set(key, { health: Math.max(previous.health, healthImpact * falloff), crime: Math.max(previous.crime, safetyImpact * falloff) })
      }
    }
  }
  const homes = new Set(state.buildings.filter(building => building.kind === 'residential' && building.occupants).map(building => building.id))
  const { at } = utilityNetwork(state)
  return point => {
    const tile = tileAt(map, point)
    if (!tile) return emptyIncidentIndicators
    const incidents = affected.get(point.y * width + point.x) ?? emptyIncidentIndicators
    if (!modern || tile.building === undefined || !homes.has(tile.building)) return incidents
    const exposure = clamp((tile.pollution ?? 0) * .75 + at(point).waterContamination * .85)
    return { health: Math.max(incidents.health, exposure), crime: incidents.crime }
  }
}

export function localEnvironment(state: GameState, point: Point, congestion: number | ReadonlyMap<number, number> = 0): LocalEnvironment {
  const { width, height, tiles } = state.map
  let air = 0
  let noise = 0
  let waterPollution = 0
  let greenspace = 0
  let water = 0
  const startX = Math.max(0, point.x - 3)
  const endX = Math.min(width - 1, point.x + 3)
  const endY = Math.min(height - 1, point.y + 3)
  for (let y = Math.max(0, point.y - 3); y <= endY; y++) {
    const dy = y - point.y
    const row = y * width
    for (let x = startX; x <= endX; x++) {
      const index = row + x
      const dx = x - point.x
      const tile = tiles[index]
      const weight = 1 / (1 + dx * dx + dy * dy)
      if (tile.zone === 'industrial' && tile.building !== undefined && state.map.layout !== 'diorama') {
        air += 0.115 * weight
        noise += 0.07 * weight
        waterPollution += 0.08 * weight
      }
      if (tile.road && tile.road.kind !== 'tunnel') {
        const avenue = tile.road.kind === 'avenue'
        const roadCongestion = typeof congestion === 'number' ? congestion : congestion.get(index) ?? 0
        air += (0.012 + roadCongestion * 0.04) * weight
        noise += ((avenue ? 0.050 : 0.022) + roadCongestion * 0.023) * weight
      }
      if (!tile.road && tile.building === undefined) greenspace += tile.forest * 0.11 * weight
      if (tile.terrain === 'water') {
        water += 0.12 * weight
        waterPollution += (tile.pollution ?? 0) * .22 * weight
      }
    }
  }
  const soil = tileAt(state.map, point)?.pollution ?? 0
  const pollution = clamp(air * .68 + noise * .32 + soil * .82 + waterPollution * clamp(water) * .7)
  return {
    air: clamp(air), noise: clamp(noise), soil, waterPollution: clamp(waterPollution * water),
    greenspace: clamp(greenspace), pollution,
    value: clamp(0.34 + greenspace * 0.4 + water * 0.22 - pollution * 0.5),
  }
}

export function createTileIndicatorReader(state: GameState, congestion?: ReadonlyMap<number, number>): (point: Point) => IndicatorValues {
  const services = servicesInOperation(state)
  const readIncidents = createIncidentIndicatorReader(state)
  const hospitalCoverage = createIncidentCoverageReader(state, 'hospital')
  const policeCoverage = createIncidentCoverageReader(state, 'police')
  const byId = new Map(state.buildings.map((building) => [building.id, building]))
  const population = state.metrics.population
  const { at } = utilityNetwork(state)
  return (point) => {
    const traffic = congestion?.get(point.y * state.map.width + point.x) ?? 0
    const environment = localEnvironment(state, point, congestion)
    const utility = at(point)
    const service = serviceCoverage(services, point, population, hospitalCoverage(point) + policeCoverage(point), utility.garbage)
    const park = coveredFraction(services, 'park', point, population)
    const tile = tileAt(state.map, point)
    const building = tile?.building !== undefined ? byId.get(tile.building) : undefined
    const occupiedHousing = building?.kind === 'residential' ? building.occupants / (building.width * building.height) : 0
    const { health, crime } = readIncidents(point)
    return {
      traffic, power: utility.power, water: utility.water, services: service, health, crime,
      pollution: environment.pollution,
      value: clamp(environment.value + service * 0.2 + park * 0.13 - crime * INCIDENT_CONFIG.effects.crimeLandValue),
      happiness: clamp(state.metrics.happiness / 100 + service * 0.1 + park * 0.1 - environment.pollution * 0.21 - health * .10 - crime * .23),
      density: clamp(occupiedHousing / 16),
    }
  }
}
