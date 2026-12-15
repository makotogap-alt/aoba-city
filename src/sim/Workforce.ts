import { GAME_CONFIG, INCIDENT_CONFIG } from './config'
import { PRODUCTION_RECIPES, productionRecipe } from './IndustryConfig'
import { createBuildingIncidentReader } from './IncidentStatus'
import type { GameState } from './types'

export function workforceCount(state: GameState) {
  const incidents = createBuildingIncidentReader(state)
  let residents = 0, sick = 0
  for (const building of state.buildings) {
    if (building.kind !== 'residential' || building.scenic || building.readyAt > state.day) continue
    residents += building.occupants
    sick += incidents(building.id, building.occupants).medical
  }
  return Math.max(0, Math.floor(residents * GAME_CONFIG.workforceRatio)
    - Math.round(sick * GAME_CONFIG.workforceRatio * INCIDENT_CONFIG.effects.illnessAbsenceRate))
}

export function industryLabor(state: GameState, magicAssigned: number) {
  let needed = 0
  for (const building of state.buildings) {
    if (building.readyAt > state.day || !building.entrance || building.productionMode === 'stopped') continue
    const id = productionRecipe(building)
    if (id) needed += PRODUCTION_RECIPES[id].workers
  }
  const assigned = Math.min(needed, Math.max(0, workforceCount(state) - magicAssigned))
  return { needed, assigned, rate: assigned / Math.max(1, needed) }
}
