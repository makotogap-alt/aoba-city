import { isReady } from './BuildingSystem'
import { FACILITIES, GAME_CONFIG, INCIDENT_CONFIG, ROADS, TAX_BASE, UTILITY_LINES, isFacilityKind, isZoneKind } from './config'
import { createBuildingIncidentReader } from './IncidentStatus'
import { magicSnapshot } from './MagicSystem'
import { populationMetrics } from './PopulationSystem'
import type { GameState, Metrics, ZoneKind } from './types'

export function calculateMetrics(state: GameState, congestion = 0): Metrics {
  const population = populationMetrics(state, congestion)
  const readIncidents = createBuildingIncidentReader(state)
  const magic = magicSnapshot(state)
  const pending: Record<ZoneKind, number> = { residential: 0, commercial: 0, industrial: 0 }
  const readyCapacity: Record<ZoneKind, number> = { residential: 0, commercial: 0, industrial: 0 }
  let taxIncome = 0
  let maintenance = 0
  let commercialDisruption = 0
  let commercialSites = 0
  for (const tile of state.map.tiles) {
    if (tile.road) maintenance += ROADS[tile.road.kind].upkeep
    if (tile.powerLine) maintenance += UTILITY_LINES.powerLine.upkeep
    if (tile.waterPipe) maintenance += UTILITY_LINES.waterPipe.upkeep
  }
  for (const building of state.buildings) {
    if (building.scenic) continue
    if (isFacilityKind(building.kind)) maintenance += FACILITIES[building.kind].upkeep
    if (!isZoneKind(building.kind)) continue
    if (!isReady(building, state.day)) {
      pending[building.kind] += building.capacity
      continue
    }
    if (!building.entrance) continue
    readyCapacity[building.kind] += building.capacity
    const local = readIncidents(building.id, building.occupants)
    if (building.kind === 'commercial') {
      commercialDisruption += local.safetyImpact
      commercialSites++
    }
    const activity = 1 - local.healthImpact * INCIDENT_CONFIG.effects.illnessTaxRevenue
      - local.safetyImpact * INCIDENT_CONFIG.effects.crimeTaxRevenue
    const output = building.kind === 'residential' ? 1 : 1 + .22 * (magic.buildings.get(building.id)?.fulfillment ?? 0)
    taxIncome += building.occupants * TAX_BASE[building.kind] * state.taxes[building.kind] * activity * output / 100
  }

  const people = population.population
  const workforce = people * GAME_CONFIG.workforceRatio
  const workersNeeded = (readyCapacity.commercial + readyCapacity.industrial) - workforce
  const spareHousing = Math.max(0, readyCapacity.residential - people)
  const vitality = Math.max(0, 1 - congestion * 0.25 - Math.max(0, 65 - population.happiness) / 100)
  const demand = (kind: ZoneKind, initial: number, market: number, coverage: number, stock: number) => {
    const taxEffect = (state.taxes[kind] - 10) * 0.022
    const disruption = kind === 'commercial'
      ? commercialDisruption / Math.max(1, commercialSites) * INCIDENT_CONFIG.effects.crimeCommercialDemand : 0
    return Math.min(1, Math.max(0.07, initial + market * vitality - stock / coverage - taxEffect - disruption))
  }
  taxIncome = Math.round(taxIncome)
  return {
    ...population,
    demand: {
      residential: demand('residential', 0.78, Math.min(0.29, Math.max(0, workersNeeded) / 160), 70 + people * 0.9, spareHousing * 0.6 + pending.residential),
      commercial: demand('commercial', 0.48, people / (people + 80) * 0.63, 46 + people * 0.53, readyCapacity.commercial * 0.75 + pending.commercial),
      industrial: demand('industrial', 0.56, people / (people + 100) * 0.42, 64 + people * 0.48, readyCapacity.industrial * 0.73 + pending.industrial),
    },
    taxIncome, maintenance, monthBalance: taxIncome - maintenance,
  }
}

export function settleMonth(state: GameState): void {
  const { taxIncome, maintenance, monthBalance } = state.metrics
  state.funds += monthBalance
  if (state.map.layout !== 'diorama') state.expansionSavings = Math.max(0, (state.expansionSavings ?? 0) + monthBalance)
  state.history.push({ day: state.day, income: taxIncome, expenses: maintenance, balance: monthBalance })
  if (state.history.length > GAME_CONFIG.retainedMonths) state.history.shift()
}
