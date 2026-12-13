import { attributeKeys, defaultPriority, MAGIC_ATTRIBUTES, type MagicAttribute, type MagicState, type ManaDeposit } from './MagicConfig'
import type { Bounds, CityMap, GameState, Point } from './types'

function variation(x: number, y: number, seed: number): number {
  const value = Math.imul(x ^ seed, 0x45d9f3b) ^ Math.imul(y + seed, 0x119de1f3)
  return (Math.imul(value ^ (value >>> 16), 0x45d9f3b) >>> 0) / 0x1_0000_0000
}

export function isCrystalVein(x: number, y: number, seed: number, elevation: number) {
  return elevation > 10 && variation(Math.floor(x / 7), Math.floor(y / 7), seed ^ 811) > .91
}

export function createManaFields(map: CityMap, seed: number) {
  const fields = Object.fromEntries(attributeKeys.map(kind => [kind, new Uint8Array(map.tiles.length)])) as MagicState['concentrations']
  for (let index = 0; index < map.tiles.length; index++) {
    const tile = map.tiles[index]
    const x = index % map.width
    const y = Math.floor(index / map.width)
    const local = variation(x, y, seed ^ 0x9e11)
    const region = variation(Math.floor(x / 9), Math.floor(y / 9), seed ^ 0x3bc9)
    const vein = tile.terrain !== 'water' && isCrystalVein(x, y, seed, tile.elevation)
    const enchantedForest = tile.terrain === 'forest' && (tile.forest >= .74 || region > .76)
    for (const kind of attributeKeys) fields[kind][index] = 3 + Math.floor(local * 7)
    fields.FIRE[index] = tile.terrain === 'water' ? 1 : vein ? 77 + Math.floor(local * 23)
      : Math.floor(7 + 13 * local + region * (tile.elevation > 8 ? 15 : 4))
    fields.EARTH[index] = vein ? 72 + Math.floor(local * 25) : fields.EARTH[index]
    fields.WATER[index] = tile.terrain === 'water' ? Math.floor((tile.elevation > -6 ? 72 : 32) + local * 24)
      : tile.terrain === 'sand' ? 14 + Math.floor(local * 10) : fields.WATER[index]
    fields.WOOD[index] = enchantedForest ? 87 + Math.floor(local * 14) : tile.terrain === 'forest'
      ? 52 + Math.floor(tile.forest * 27 + local * 9) : fields.WOOD[index]
  }
  return fields
}

export function ensureMagic(state: GameState): MagicState {
  return state.magic ??= {
    concentrations: createManaFields(state.map, state.seed), deposits: {}, priority: [...defaultPriority], lastDay: state.day,
  }
}

export function manaCapacity(kind: MagicAttribute, concentration: number) {
  return concentration * MAGIC_ATTRIBUTES[kind].capacity
}

export function manaRecovery(kind: MagicAttribute, concentration: number) {
  const finite = (kind === 'FIRE' || kind === 'EARTH') && concentration >= 70
  return finite ? 0 : manaCapacity(kind, concentration) * MAGIC_ATTRIBUTES[kind].recovery
}

export function readDeposit(magic: MagicState, kind: MagicAttribute, index: number, day: number, pending?: ManaDeposit) {
  const concentration = magic.concentrations[kind][index] ?? 0
  const capacity = manaCapacity(kind, concentration)
  const recovery = manaRecovery(kind, concentration)
  const prior = pending ?? magic.deposits[kind]?.[index]
  const remaining = prior ? Math.min(capacity, prior.remaining + Math.max(0, day - prior.day) * recovery) : capacity
  return { concentration, capacity, remaining, recovery }
}

export function lotCenter(lot: Bounds): Point {
  return { x: lot.x + (lot.width - 1) / 2, y: lot.y + (lot.height - 1) / 2 }
}

/** Only tiles in the extractor's radius are read. Depleted sites recover lazily. */
export function extractionSites(state: GameState, lot: Bounds, kind: MagicAttribute, range: number, changed?: ReadonlyMap<number, ManaDeposit>) {
  const { map, day } = state
  const magic = ensureMagic(state)
  const center = lotCenter(lot)
  const samples: { index: number; quality: number; remaining: number; capacity: number; distance: number }[] = []
  for (let y = Math.max(0, Math.ceil(center.y - range)); y <= Math.min(map.height - 1, center.y + range); y++) {
    for (let x = Math.max(0, Math.ceil(center.x - range)); x <= Math.min(map.width - 1, center.x + range); x++) {
      const distance = (x - center.x) ** 2 + (y - center.y) ** 2
      if (distance > range ** 2) continue
      const index = y * map.width + x
      const { capacity, concentration, remaining } = readDeposit(magic, kind, index, day, changed?.get(index))
      samples.push({ index, capacity, remaining, quality: capacity ? concentration * remaining / capacity : 0, distance })
    }
  }
  samples.sort((a, b) => b.quality - a.quality || a.distance - b.distance || a.index - b.index)
  return samples.slice(0, 8)
}
