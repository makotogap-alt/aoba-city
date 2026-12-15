import { DEPOT_CAPACITY, STARTING_STOCK, type NaturalResource, type ProductionMode, type Quantities, type RecipeId, type ResourceId } from './IndustryConfig'
import type { MagicAmounts, MagicFusion } from './MagicConfig'
import type { GameState, Point } from './types'

export const INDUSTRY_MAP_VERSION = 1
export const INDUSTRY_EPSILON = 1e-7

export interface ResourceDeposit {
  remaining: number
  day: number
  // Hand-authored deposits are stored with their baseline; normal terrain is reproduced from the map seed.
  initial?: number
  quality?: number
}
export interface Stockpile { anchor: Point; stock: Quantities }
export interface MaterialLine { kind: ResourceId; required: number; available: number }
export type Shortfall = 'stopped' | 'construction' | 'road' | 'workers' | 'condition' | 'terrain' | 'deposit' | 'input' | 'storage' | 'magic'
export interface Constraint { kind: Shortfall; ratio: number; resource?: ResourceId; attribute?: keyof MagicAmounts }
export interface SiteTotals { remaining: number; initial: number; recovery: number; quality: number; dailyLimit: number }
export interface ProductionReport {
  recipe: RecipeId
  mode: ProductionMode
  day: number
  workers: number
  needed: number
  potential: number
  rate: number
  input: Quantities
  output: Quantities
  available: Quantities
  constraints: Constraint[]
  pollution: number
  bonus: number
  fusion: number
  fusionRates?: Partial<Record<MagicFusion, number>>
  demand: MagicAmounts
  received: MagicAmounts
  source?: SiteTotals
}
export interface ResourceDay {
  day: number
  made: Quantities
  used: Quantities
  amount: Quantities
  meals: number
  foodDemand: number
}
export interface IndustryState {
  mapVersion: typeof INDUSTRY_MAP_VERSION
  day: number
  deposits: Partial<Record<NaturalResource, Record<number, ResourceDeposit>>>
  stores: Record<string, Stockpile>
  reports: Record<number, ProductionReport>
  history: ResourceDay[]
  stableDays: number
}
export function addStock(total: Quantities, kind: ResourceId, delta: number) {
  const value = (total[kind] ?? 0) + delta
  if (value > INDUSTRY_EPSILON) total[kind] = value
  else delete total[kind]
}

export function ensureIndustry(state: GameState): IndustryState {
  if (state.industry) return state.industry
  const { map } = state
  let anchor: Point = {
    x: Math.max(0, Math.min(map.width - 1, Math.round(map.center.x))),
    y: Math.max(0, Math.min(map.height - 1, Math.round(map.center.y))),
  }
  let nearest = Infinity
  for (let index = 0; index < map.tiles.length; index++) {
    if (!map.tiles[index].road) continue
    const x = index % map.width, y = Math.floor(index / map.width)
    const distance = (x - map.center.x) ** 2 + (y - map.center.y) ** 2
    if (distance < nearest) { anchor = { x, y }; nearest = distance }
  }
  return state.industry = {
    mapVersion: INDUSTRY_MAP_VERSION, day: state.day, deposits: {}, reports: {}, history: [], stableDays: 0,
    stores: { depot: { anchor, stock: { ...STARTING_STOCK } } },
  }
}

export function setDepot(state: GameState, anchor: Point, stock: Quantities) {
  const industry = ensureIndustry(state)
  industry.stores.depot = {
    anchor, stock: Object.fromEntries(Object.entries(stock).map(([kind, amount]) => [kind, Math.min(DEPOT_CAPACITY, amount)])),
  }
}
