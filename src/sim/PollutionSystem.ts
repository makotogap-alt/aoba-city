import { isReady } from './BuildingSystem'
import { POLLUTION_CONFIG, isZoneKind } from './config'
import type { MagicEffects } from './MagicSystem'
import { utilityNetwork } from './UtilitySystem'
import type { Building, CityMap, GameState } from './types'

const cutoff = .002

function agePollution({ tiles, width }: CityMap) {
  const carried = new Float32Array(tiles.length)
  for (let index = 0; index < tiles.length; index++) {
    const tile = tiles[index]
    if (!tile.pollution) continue
    if (tile.terrain !== 'water') {
      const remaining = tile.pollution * POLLUTION_CONFIG.soilRetention
      if (remaining > cutoff) tile.pollution = remaining
      else delete tile.pollution
      continue
    }
    let remaining = tile.pollution * POLLUTION_CONFIG.waterRetention
    // The river flows east. Transfer only through adjacent water tiles.
    const next = index + 1
    if (next % width && tiles[next]?.terrain === 'water') {
      carried[next] += remaining * .11
      remaining *= .89
    }
    carried[index] += remaining
  }
  for (let index = 0; index < tiles.length; index++) {
    if (!carried[index] && !tiles[index].pollution) continue
    const tile = tiles[index]
    if (tile.terrain !== 'water') continue
    if (carried[index] > cutoff) tile.pollution = Math.min(1, carried[index])
    else delete tile.pollution
  }
}

function emit(map: CityMap, building: Building, radius: number, soil: number, runoff: number) {
  const { x, y, width, height } = building
  const right = x + width - 1
  const bottom = y + height - 1
  for (let row = Math.max(0, y - radius); row <= Math.min(map.height - 1, bottom + radius); row++) {
    for (let column = Math.max(0, x - radius); column <= Math.min(map.width - 1, right + radius); column++) {
      const distance = Math.hypot(Math.max(0, x - column, column - right), Math.max(0, y - row, row - bottom))
      if (distance > radius) continue
      const tile = map.tiles[row * map.width + column]
      const rate = tile.terrain === 'water' ? runoff : soil
      const load = rate * (1 - distance / (radius + 1)) ** 2
      if (load < cutoff) continue
      tile.pollution = Math.min(1, (tile.pollution ?? 0) + load)
    }
  }
}

export function advancePollution(state: GameState, magic?: MagicEffects) {
  if (state.map.layout !== 'diorama') {
    if (magic?.size) applyMagicPollution(state.map, magic)
    return
  }
  const { map } = state
  agePollution(map)
  const { at } = utilityNetwork(state)
  const sanitation = Math.min(1, Math.max(0, (state.metrics.population - 18) / 44))
  for (const building of state.buildings) {
    if (building.scenic || !building.entrance || !isReady(building, state.day)) continue
    const industry = state.industry?.reports[building.id]
    if (industry?.day === state.day && industry.pollution > 0) emit(map, building, 3, industry.pollution, industry.pollution * .38)
    if (building.kind === 'industrial' && building.occupants) {
      const { radius, soil, runoff } = POLLUTION_CONFIG.industrial
      const activity = Math.min(1.4, .28 + building.occupants / 15)
      const { sewage } = at(building)
      emit(map, building, radius, soil * activity, runoff * activity * (1 - .65 * sewage))
    }
    if (building.kind === 'waste') {
      const { radius, soil, runoff } = POLLUTION_CONFIG.waste
      const { power } = at(building)
      emit(map, building, radius, soil * (1 - .28 * power), runoff * (1 - .35 * power))
    }
    if (sanitation && isZoneKind(building.kind) && building.occupants) {
      const { garbage, sewage } = at(building)
      const load = sanitation * Math.min(1, building.occupants / 10)
      emit(map, building, 2, .013 * load * (1 - garbage), .025 * load * (1 - sewage))
    }
  }
  if (magic?.size) applyMagicPollution(map, magic)
}

function applyMagicPollution(map: CityMap, magic: MagicEffects) {
  for (const [index, { pollution, forest }] of magic) {
    const tile = map.tiles[index]
    const remaining = Math.max(0, Math.min(1, (tile.pollution ?? 0) + pollution))
    if (remaining > cutoff || pollution > 0) tile.pollution = remaining
    else delete tile.pollution
    if (forest) tile.forest = Math.max(0, Math.min(1, tile.forest + forest))
  }
}
