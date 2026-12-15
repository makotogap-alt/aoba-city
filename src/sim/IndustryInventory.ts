import { CONSTRUCTION_STOCK, DEPOT_CAPACITY, PRODUCTION_RECIPES, WAREHOUSE_CAPACITY, WORKSHOP_BUFFER,
  isResource, productionRecipe, resourceAmount, resourceIds, type Quantities, type ResourceId } from './IndustryConfig'
import { addStock, ensureIndustry, INDUSTRY_EPSILON, type MaterialLine, type Stockpile } from './IndustryState'
import { inBounds } from './MapSystem'
import { ROAD_DIRECTIONS } from './RoadSystem'
import type { Building, BuildingKind, GameState, Point } from './types'

const topology = new WeakMap<GameState['map'], { revision: number; ids: Int32Array }>()
function connectionIds(state: GameState) {
  const { map, roadRevision } = state
  let entry = topology.get(map)
  if (entry?.revision === roadRevision) return entry.ids
  const { tiles, width } = map
  const ids = new Int32Array(tiles.length).fill(-1)
  for (let index = 0; index < tiles.length; index++) {
    if (!tiles[index].road || ids[index] >= 0) continue
    ids[index] = index
    const queue = [index]
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const tile = queue[cursor]
      const mask = tiles[tile].road!.links
      for (let i = 0; i < ROAD_DIRECTIONS.length; i++) {
        if (!(mask & (1 << i))) continue
        const { x, y } = ROAD_DIRECTIONS[i]
        if (tile % width + x < 0 || tile % width + x >= width) continue
        const next = tile + y * width + x
        if (ids[next] !== -1 || !tiles[next]?.road) continue
        ids[next] = index
        queue.push(next)
      }
    }
  }
  entry = { revision: roadRevision, ids }
  topology.set(map, entry)
  return ids
}

export function roadDistrict(state: GameState, point?: Point) {
  if (!point || !inBounds(state.map, point)) return
  const component = connectionIds(state)[point.y * state.map.width + point.x]
  return component >= 0 ? component : undefined
}

interface Location {
  key: string
  pile: Stockpile
  limit: number
  outputs?: Quantities
  district?: number
}

const limitAt = (site: Location, kind: ResourceId) => !site.outputs || site.outputs[kind] ? site.limit : 0
const siteKey = (id: number) => 'b' + id

function locations(state: GameState, mutable: boolean) {
  const stores = ensureIndustry(state).stores
  const depot = stores.depot
  const sites: Location[] = [{ key: 'depot', pile: depot, limit: DEPOT_CAPACITY, district: roadDistrict(state, depot.anchor) }]
  const present = new Set(sites.map(site => site.key))
  for (const building of state.buildings) {
    const recipe = productionRecipe(building)
    const warehouse = building.kind === 'warehouse' && !building.scenic
    if ((!recipe && !warehouse) || building.readyAt > state.day) continue
    const key = siteKey(building.id)
    const anchor = building.entrance ?? { x: building.x, y: building.y }
    const pile = stores[key] ?? { anchor, stock: {} }
    if (mutable && building.entrance) pile.anchor = building.entrance
    sites.push({ key, pile, limit: warehouse ? WAREHOUSE_CAPACITY : WORKSHOP_BUFFER,
      outputs: recipe ? PRODUCTION_RECIPES[recipe].output : undefined, district: roadDistrict(state, building.entrance) })
    present.add(key)
  }
  for (const [key, pile] of Object.entries(stores)) {
    if (present.has(key)) continue
    if (!Object.keys(pile.stock).length) {
      if (mutable) delete stores[key]
      continue
    }
    // A demolished store leaves a pickup pile on its former access road. It can only release its stock.
    sites.push({ key, pile, limit: 0, district: roadDistrict(state, pile.anchor) })
  }
  return sites
}

interface DistrictStock {
  sites: Location[]
  amount: Quantities
  free: Quantities
}

/** Instantaneous pickup along a connected road component. A future transport service can reserve these same stock locations. */
export function industryInventory(state: GameState, mutable = false) {
  const sites = locations(state, mutable)
  const pools = new Map<number, DistrictStock>()
  const stores = ensureIndustry(state).stores
  const poolAt = (district?: number) => district === undefined ? undefined : pools.get(district)
  for (const site of sites) {
    if (site.district === undefined) continue
    let pool = pools.get(site.district)
    if (!pool) { pool = { sites: [], amount: {}, free: {} }; pools.set(site.district, pool) }
    pool.sites.push(site)
    for (const kind of resourceIds) {
      const amount = resourceAmount(site.pile.stock, kind)
      addStock(pool.amount, kind, amount)
      addStock(pool.free, kind, Math.max(0, limitAt(site, kind) - amount))
    }
  }
  function withdraw(district: number | undefined, kind: ResourceId, quantity: number) {
    const pool = poolAt(district)
    if (!mutable || !pool) return 0
    let left = quantity
    for (const site of pool.sites) {
      const stored = resourceAmount(site.pile.stock, kind)
      const take = Math.min(stored, left)
      if (take <= 0) continue
      const limit = limitAt(site, kind)
      addStock(site.pile.stock, kind, -take)
      addStock(pool.free, kind, Math.max(0, limit - stored + take) - Math.max(0, limit - stored))
      left -= take
      if (left <= INDUSTRY_EPSILON) break
    }
    addStock(pool.amount, kind, -(quantity - left))
    return quantity - left
  }
  function deposit(district: number | undefined, kind: ResourceId, quantity: number, producer: number) {
    const pool = poolAt(district)
    if (!mutable || !pool) return 0
    let left = quantity
    const destination = pool.sites.find(site => site.key === siteKey(producer))
    const ordered = destination ? [destination, ...pool.sites.filter(site => site !== destination)] : pool.sites
    for (const site of ordered) {
      const room = Math.max(0, limitAt(site, kind) - resourceAmount(site.pile.stock, kind))
      const moved = Math.min(room, left)
      if (moved <= 0) continue
      stores[site.key] = site.pile
      addStock(site.pile.stock, kind, moved)
      left -= moved
      if (left <= INDUSTRY_EPSILON) break
    }
    addStock(pool.amount, kind, quantity - left)
    addStock(pool.free, kind, -(quantity - left))
    return quantity - left
  }
  function totals(district?: number) {
    const amount: Quantities = {}, capacity: Quantities = {}
    for (const site of district === undefined ? sites : pools.get(district)?.sites ?? []) {
      for (const kind of resourceIds) {
        const stocked = resourceAmount(site.pile.stock, kind)
        addStock(amount, kind, stocked)
        addStock(capacity, kind, Math.max(stocked, limitAt(site, kind)))
      }
    }
    return { amount, capacity }
  }
  return { poolAt, withdraw, deposit, totals, districts: [...pools.keys()] }
}

const previews = new WeakMap<GameState, { revision: number; day: number; inventory: ReturnType<typeof industryInventory> }>()
export function inventorySnapshot(state: GameState) {
  let cached = previews.get(state)
  if (!cached || cached.revision !== state.revision || cached.day !== state.day) {
    cached = { revision: state.revision, day: state.day, inventory: industryInventory(state) }
    previews.set(state, cached)
  }
  return cached.inventory
}

export function materialNeeds(state: GameState, kind: BuildingKind, entrance?: Point): MaterialLine[] {
  const recipe = productionRecipe({ kind })
  if (!recipe) return []
  const required = CONSTRUCTION_STOCK[PRODUCTION_RECIPES[recipe].facility]
  if (!required) return []
  const pool = inventorySnapshot(state).poolAt(roadDistrict(state, entrance))
  return Object.entries(required).flatMap(([kind, required]) =>
    isResource(kind) ? [{ kind, required, available: resourceAmount(pool?.amount ?? {}, kind) }] : [])
}

export function reserveMaterials(state: GameState, building: Omit<Building, 'id'>, materials: readonly MaterialLine[]) {
  const supply = industryInventory(state, true)
  const district = roadDistrict(state, building.entrance)
  const pool = supply.poolAt(district)
  if (materials.some(({ kind, required }) => resourceAmount(pool?.amount ?? {}, kind) < required - INDUSTRY_EPSILON)) return false
  building.reservedMaterials = {}
  for (const { kind, required } of materials) {
    building.reservedMaterials[kind] = supply.withdraw(district, kind, required)
  }
  return true
}

export function refundMaterials(state: GameState, building: Building) {
  if (!building.reservedMaterials) return
  const stores = ensureIndustry(state).stores
  const site = stores[siteKey(building.id)] ??= { anchor: building.entrance ?? { x: building.x, y: building.y }, stock: {} }
  for (const kind of resourceIds) addStock(site.stock, kind, resourceAmount(building.reservedMaterials, kind))
}
