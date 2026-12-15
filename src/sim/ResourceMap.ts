import { RESOURCES, crystalResources, naturalResources, type IndustryOverlay, type NaturalResource } from './IndustryConfig'
import { ensureIndustry, INDUSTRY_EPSILON } from './IndustryState'
import type { Bounds, GameState, Point } from './types'

function noise(seed: number, x: number, y: number) {
  let value = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296
}

function vein(seed: number, x: number, y: number, scale: number) {
  const cx = Math.floor(x / scale), cy = Math.floor(y / scale)
  const dx = x / scale - cx, dy = y / scale - cy
  return (noise(seed, cx, cy) * (1 - dx) + noise(seed, cx + 1, cy) * dx) * (1 - dy)
    + (noise(seed, cx, cy + 1) * (1 - dx) + noise(seed, cx + 1, cy + 1) * dx) * dy
}

const waterProbes = [[3, 0], [0, 3], [-3, 0], [0, -3], [1, 0], [0, 1], [-1, 0], [0, -1]] as const

function closeToWater(state: GameState, x: number, y: number) {
  const { width, height, tiles } = state.map
  for (const [dx, dy] of waterProbes) {
    const nx = x + dx, ny = y + dy
    if (nx >= 0 && ny >= 0 && nx < width && ny < height && tiles[ny * width + nx].terrain === 'water') return true
  }
  return false
}

const concentrations = new WeakMap<GameState['map'], { revision: number; fields: Partial<Record<NaturalResource, Uint8Array>> }>()
function qualityAt(state: GameState, kind: NaturalResource, index: number) {
  const { map, seed } = state
  let cached = concentrations.get(map)
  if (!cached || cached.revision !== state.terrainRevision) {
    cached = { revision: state.terrainRevision, fields: {} }
    concentrations.set(map, cached)
  }
  const field = cached.fields[kind] ??= new Uint8Array(map.tiles.length).fill(255)
  if (field[index] !== 255) return field[index]
  const tile = map.tiles[index]
  if (tile.terrain === 'water') return field[index] = 0
  const x = index % map.width, y = Math.floor(index / map.width)
  const broad = vein(seed ^ 351, x, y, 14)
  const rough = noise(seed ^ 917, x, y)
  const upland = tile.elevation > 10
  let quality = 0
  switch (kind) {
    case 'timber': quality = tile.terrain === 'forest' ? 72 + rough * 28 : 0; break
    case 'stone': quality = upland || (tile.elevation > 3 && broad > .61) ? 59 + rough * 37 : 0; break
    case 'ore': quality = tile.elevation > 3 && (upland && broad > .38 || broad > .72) ? 63 + rough * 36 : 0; break
    case 'grain':
    case 'vegetables':
      quality = tile.terrain === 'grass' ? (49 + broad * 31 + (closeToWater(state, x, y) ? 18 : 0)) : tile.terrain === 'sand' ? 18 : 0
      break
    case 'fireCrystal': quality = (upland && broad > .43 || tile.elevation > 4 && broad > .78) ? 60 + rough * 40 : 0; break
    case 'waterCrystal': quality = tile.elevation < 9 && closeToWater(state, x, y) && broad > .36 ? 64 + rough * 35 : 0; break
    case 'woodCrystal': quality = tile.terrain === 'forest' && (broad > .50 || rough > .95) ? 60 + rough * 40 : 0; break
  }
  return field[index] = Math.round(quality)
}

export interface DepositView {
  kind: NaturalResource
  index: number
  quality: number
  initial: number
  remaining: number
  dailyLimit: number
  recovery: number
  exhausted: boolean
}

export function readResource(state: GameState, kind: NaturalResource, index: number): DepositView {
  const spec = RESOURCES[kind].natural
  const saved = state.industry?.deposits[kind]?.[index]
  const quality = saved?.quality ?? qualityAt(state, kind, index)
  const initial = saved?.initial ?? Math.round(spec.capacity * quality / 100)
  const recovery = spec.recovery * quality / 100
  const remaining = Math.min(initial, Math.max(0, (saved?.remaining ?? initial) + recovery * Math.max(0, state.day - (saved?.day ?? state.day))))
  return { kind, index, quality, initial, remaining, recovery, dailyLimit: spec.rate * quality / 100, exhausted: initial > 0 && remaining <= INDUSTRY_EPSILON }
}

const ranges = new WeakMap<GameState['map'], { revision: number; sites: Map<string, number[]> }>()
export function resourceSites(state: GameState, lot: Bounds, kind: NaturalResource, range: number) {
  let cached = ranges.get(state.map)
  if (!cached || cached.revision !== state.terrainRevision) {
    cached = { revision: state.terrainRevision, sites: new Map() }
    ranges.set(state.map, cached)
  }
  const key = [kind, lot.x, lot.y, lot.width, lot.height, range].join(',')
  let sites = cached.sites.get(key)
  if (!sites) {
    const { width, height } = state.map
    const cx = lot.x + (lot.width - 1) / 2, cy = lot.y + (lot.height - 1) / 2
    sites = []
    const reach = Math.ceil(range + Math.max(lot.width, lot.height) / 2)
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(height - 1, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(width - 1, cx + reach); x++) {
        const inLot = x >= lot.x && x < lot.x + lot.width && y >= lot.y && y < lot.y + lot.height
        if (range ? (x - cx) ** 2 + (y - cy) ** 2 > range ** 2 : !inLot) continue
        const index = y * width + x
        if (readResource(state, kind, index).initial > 0) sites.push(index)
      }
    }
    if (cached.sites.size >= 4096) cached.sites.delete(cached.sites.keys().next().value!)
    cached.sites.set(key, sites)
  }
  return sites.map(index => readResource(state, kind, index))
}

export function setResourceSite(state: GameState, point: Point, kind: NaturalResource, initial: number, remaining = initial, quality = 100) {
  const field = ensureIndustry(state).deposits[kind] ??= {}
  field[point.y * state.map.width + point.x] = { initial, quality, remaining, day: state.day }
  ranges.delete(state.map)
}

export function harvestSite(state: GameState, site: DepositView, quantity: number, recoveryBonus: number) {
  const field = ensureIndustry(state).deposits[site.kind] ??= {}
  const before = field[site.index]
  const recovered = Math.min(quantity, site.recovery * recoveryBonus)
  field[site.index] = { ...before, remaining: Math.max(0, site.remaining - quantity + recovered), day: state.day }
}

export function resourceLayerColor(state: GameState, index: number, overlay: IndustryOverlay) {
  if (overlay.startsWith('industry-')) {
    const id = state.map.tiles[index].building
    const report = id === undefined ? undefined : state.industry?.reports[id]
    if (!report) return
    if (overlay === 'industry-input') return report.constraints.some(c => c.kind === 'input') ? '#e66c51bd' : undefined
    if (overlay === 'industry-storage') return report.constraints.some(c => c.kind === 'storage') ? '#e6a456bd' : undefined
    const utilization = Math.min(1, report.potential > INDUSTRY_EPSILON ? report.rate / report.potential : 0)
    return 'hsl(' + Math.round(8 + utilization * 113) + ' 53% 60% / .7)'
  }
  if (overlay === 'resource-remaining' || overlay === 'resource-exhausted') {
    let lowest = Infinity
    for (const kind of naturalResources) {
      const site = readResource(state, kind, index)
      if (overlay === 'resource-exhausted' && site.exhausted) return '#ed795cd9'
      if (site.initial) lowest = Math.min(lowest, site.remaining / site.initial)
    }
    if (overlay === 'resource-remaining' && Number.isFinite(lowest)) return 'hsl(' + Math.round(8 + lowest * 112) + ' 58% 61% / .7)'
    return
  }
  const kinds: readonly NaturalResource[] = overlay === 'resource-crystals' ? crystalResources
    : [overlay === 'resource-timber' ? 'timber' : overlay === 'resource-stone' ? 'stone' : overlay === 'resource-ore' ? 'ore' : 'grain']
  let best: NaturalResource = kinds[0], strength = 0
  for (const kind of kinds) {
    const quality = state.industry?.deposits[kind]?.[index]?.quality ?? qualityAt(state, kind, index)
    if (quality > strength) { best = kind; strength = quality }
  }
  if (strength) return RESOURCES[best].color + Math.round(30 + strength * 1.73).toString(16).padStart(2, '0')
}
