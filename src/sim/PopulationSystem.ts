import { isReady } from './BuildingSystem'
import { GAME_CONFIG, INCIDENT_CONFIG } from './config'
import { localEnvironment } from './EnvironmentSystem'
import { createBuildingIncidentReader } from './IncidentStatus'
import { magicSnapshot } from './MagicSystem'
import { coveredFraction, createIncidentCoverageReader, serviceCoverage, servicesInOperation } from './PublicServiceSystem'
import { utilityNetwork } from './UtilitySystem'
import { industryLabor, workforceCount } from './Workforce'
import type { Building, GameState } from './types'

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value))
const effects = INCIDENT_CONFIG.effects

function open(building: Building, state: GameState): boolean {
  return !building.scenic && Boolean(building.entrance) && isReady(building, state.day)
}

export function migrate(state: GameState, congestion: number): void {
  const readIncidents = createBuildingIncidentReader(state)
  const modern = state.map.layout === 'diorama'
  const utility = utilityNetwork(state)
  const magic = magicSnapshot(state)
  const industry = industryLabor(state, magic.workersAssigned)
  const jobs = state.buildings.reduce((total, building) => {
    if ((building.kind === 'commercial' || building.kind === 'industrial') && open(building, state)) return total + building.capacity
    return total
  }, 0)
  const housing = state.buildings.reduce((total, building) => {
    return building.kind === 'residential' && open(building, state) ? total + building.capacity : total
  }, 0)
  const opportunity = clamp((jobs + magic.workersRequired + industry.needed) / Math.max(8, housing * GAME_CONFIG.workforceRatio))
  const attraction = clamp(0.43 + opportunity * 0.51 + (state.metrics.happiness - 58) * 0.007
    - (state.taxes.residential - 10) * 0.026 - congestion * 0.18, 0.05, 1)
  const workers = Math.max(0, workforceCount(state) - magic.workersAssigned - industry.assigned)
  const localWork = clamp(workers / Math.max(1, jobs), 0, 1)
  for (const building of state.buildings) {
    if (building.kind !== 'residential' && building.kind !== 'commercial' && building.kind !== 'industrial') continue
    if (!isReady(building, state.day)) continue
    let target = 0
    if (open(building, state)) {
      const incidents = readIncidents(building.id, building.occupants)
      if (building.kind === 'residential') {
        const pollution = localEnvironment(state, building, congestion).pollution
        const attractiveness = clamp(attraction - pollution * 0.45 - (1 - building.condition) * 0.3
          - incidents.healthImpact * effects.illnessMigration - incidents.safetyImpact * effects.crimeMigration, 0.03, 1)
        target = Math.round(building.capacity * attractiveness)
      } else {
        const exports = building.kind === 'industrial' ? 0.24 : 0.12
        const occupancy = clamp(localWork + exports - (state.taxes[building.kind] - 10) * 0.018 - congestion * 0.13
          - incidents.safetyImpact * effects.crimeBusinessActivity)
        target = Math.round(building.capacity * occupancy)
      }
      if (modern) {
        const { power, water, waterContamination } = utility.at(building)
        const service = .40 + .29 * power + .31 * water * (1 - .35 * waterContamination)
        target = Math.round(target * service)
      }
    }
    const difference = target - building.occupants
    const movement = Math.ceil(Math.abs(difference) * 0.22)
    building.occupants += Math.sign(difference) * movement
  }
  const workplaces = state.buildings.filter(building => (building.kind === 'commercial' || building.kind === 'industrial') && open(building, state))
  const assigned = workplaces.reduce((sum, building) => sum + building.occupants, 0)
  const remaining = Math.max(0, workforceCount(state) - magic.workersAssigned - industry.assigned)
  if (assigned > remaining) {
    let fractional = 0
    for (const building of workplaces) {
      fractional += building.occupants * remaining / assigned
      building.occupants = Math.floor(fractional + 1e-9)
      fractional -= building.occupants
    }
  }
}

export function populationMetrics(state: GameState, congestion: number) {
  const readIncidents = createBuildingIncidentReader(state)
  let population = 0
  let sickResidents = 0
  let housing = 0
  let jobs = 0
  let filled = 0
  for (const building of state.buildings) {
    if (building.scenic || !isReady(building, state.day)) continue
    if (building.kind === 'residential') {
      population += building.occupants
      sickResidents += readIncidents(building.id, building.occupants).medical
      if (building.entrance) housing += building.capacity
    }
    if ((building.kind === 'commercial' || building.kind === 'industrial') && building.entrance) {
      jobs += building.capacity
      filled += building.occupants
    }
  }
  const workforce = Math.max(0, Math.floor(population * GAME_CONFIG.workforceRatio)
    - Math.round(sickResidents * GAME_CONFIG.workforceRatio * effects.illnessAbsenceRate))
  const magic = magicSnapshot(state)
  const industry = industryLabor(state, magic.workersAssigned)
  jobs += magic.workersRequired + industry.needed
  const employed = Math.min(workforce, filled + magic.workersAssigned + industry.assigned)
  const unemployed = workforce - employed
  const services = servicesInOperation(state)
  const hospitalCoverage = createIncidentCoverageReader(state, 'hospital')
  const policeCoverage = createIncidentCoverageReader(state, 'police')
  let comfort = 0
  let health = 0
  let education = 0
  let power = 0
  let water = 0
  const modern = state.map.layout === 'diorama'
  const scarcity = clamp((population - GAME_CONFIG.exemptUtilityPopulation) / 140, modern ? .20 : 0)
  const { at } = utilityNetwork(state)
  for (const building of state.buildings) {
    if (building.kind !== 'residential' || building.occupants < 1 || building.scenic) continue
    const point = { x: building.x, y: building.y }
    const local = localEnvironment(state, point, congestion)
    const utilities = at(point)
    const convenience = serviceCoverage(services, point, population, hospitalCoverage(point) + policeCoverage(point), utilities.garbage)
    const park = coveredFraction(services, 'park', point, population)
    const schooling = coveredFraction(services, 'school', point, population)
    const shortfall = 1 - (utilities.power + utilities.water) / 2
    const residents = building.occupants
    const incidents = readIncidents(building.id, residents)
    const manaComfort = 6 * (magic.buildings.get(building.id)?.fulfillment ?? 0)
    comfort += residents * (72 + convenience * 9 + park * 7 + local.value * 8 + manaComfort - local.pollution * 27 - scarcity * shortfall * 19
      - incidents.healthImpact * effects.illnessHappiness - incidents.safetyImpact * effects.crimeHappiness)
    const sanitation = modern ? (1 - utilities.garbage) * scarcity * 8 + utilities.waterContamination * 33 : 0
    health += residents * (78 - local.pollution * 30 - scarcity * (2 - utilities.water - utilities.sewage) * 10 - sanitation
      - incidents.healthImpact * effects.illnessHealthIndex)
    education += residents * (44 + schooling * 46)
    power += residents * utilities.power
    water += residents * utilities.water
  }
  const meals = state.industry?.history.at(-1)
  const foodBenefit = meals ? 4 * clamp(meals.meals / Math.max(1, meals.foodDemand)) : 4 * clamp(magic.food / Math.max(1, population))
  const happiness = population ? comfort / population + foodBenefit - (unemployed / Math.max(1, workforce)) * 16
    - (state.taxes.residential - 10) * 1.1 - congestion * 15 : 72
  return {
    population, housing, jobs, employed, unemployed,
    households: Math.ceil(population / 2.35),
    happiness: Math.round(clamp(happiness, 0, 100)),
    health: population ? Math.round(clamp(health / population, 0, 100)) : 78,
    education: population ? Math.round(education / population) : 44,
    income: population ? Math.round(2_400 * employed / Math.max(1, workforce)) : 0,
    power: population ? power / population : 0,
    water: population ? water / population : 0,
  }
}
