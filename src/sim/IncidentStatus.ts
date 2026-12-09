import { INCIDENT_CONFIG } from './config'
import type { GameState, Incident, IncidentState, IncidentTotals } from './types'

export interface BuildingIncidentSummary {
  medical: number
  crime: number
  healthImpact: number
  safetyImpact: number
}

export function emptyIncidentTotals(): IncidentTotals {
  return { created: 0, resolved: 0, unresolved: 0, regionalResolved: 0 }
}

export function emptyIncidentState(): IncidentState {
  return {
    nextId: 1, revision: 0, active: [], recent: [], impacts: {},
    totals: { medical: emptyIncidentTotals(), crime: emptyIncidentTotals() },
  }
}

interface SiteDemand {
  medical: number
  crime: number
  medicalWeight: number
  crimeWeight: number
}

const indexedDemand = new WeakMap<Incident[], Map<number, SiteDemand>>()

export function createBuildingIncidentReader(state: GameState): (id: number, occupants?: number) => BuildingIncidentSummary {
  const active = state.incidents?.active
  let index = active && indexedDemand.get(active)
  if (!index) {
    index = new Map()
    for (const entry of active ?? []) {
      const demand = index.get(entry.buildingId) ?? { medical: 0, crime: 0, medicalWeight: 0, crimeWeight: 0 }
      const age = Math.max(0, state.day - entry.createdAt)
      const progress = entry.status === 'waiting' ? 1 + Math.min(.65, .65 * age / INCIDENT_CONFIG[entry.kind].maxWait)
        : entry.status === 'regional' ? .7 : .4
      const weight = (entry.urgent ? 1.35 : 1) * progress
      if (entry.kind === 'medical') {
        demand.medical++
        demand.medicalWeight += weight
      } else {
        demand.crime++
        demand.crimeWeight += weight
      }
      index.set(entry.buildingId, demand)
    }
    if (active) indexedDemand.set(active, index)
  }
  return (id, occupants = 0) => {
    const demand = index.get(id)
    const impact = state.incidents?.impacts[id]
    return {
      medical: demand?.medical ?? 0,
      crime: demand?.crime ?? 0,
      healthImpact: Math.min(1, (impact?.health ?? 0) + (demand?.medicalWeight ?? 0) / Math.max(3, occupants) * 1.7),
      safetyImpact: Math.min(1, (impact?.safety ?? 0) + (demand?.crimeWeight ?? 0) * .2),
    }
  }
}

export function getBuildingIncidentSummary(state: GameState, id: number): BuildingIncidentSummary {
  return createBuildingIncidentReader(state)(id, state.buildings.find(building => building.id === id)?.occupants)
}
