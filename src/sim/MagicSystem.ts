import { PRODUCTION_MODES, PRODUCTION_RECIPES, productionRecipe, type ProductionRecipe } from './IndustryConfig'
import {
  activeAttributes, attributeKeys, defaultPriority, isGenerator, MAGIC_FUSIONS, MAGIC_GENERATORS,
  MANA_STORAGE_CAPACITY, MANA_TOWER_RANGE, type MagicAmounts, type MagicAttribute,
  type MagicFusion, type MagicPriority, type ManaDeposit,
} from './MagicConfig'
import { ensureMagic, extractionSites, lotCenter } from './ManaResources'
import { adjacentComponents, lineComponent, utilityTopology } from './UtilityTopology'
import { workforceCount } from './Workforce'
import type { Building, BuildingKind, GameState, Point } from './types'

interface Recipe { priority: MagicPriority; demand: MagicAmounts; fusion?: MagicFusion; production?: true }
const housing: Record<Building['density'], MagicAmounts> = {
  low: { FIRE: 1, WATER: 2 }, medium: { FIRE: 2, WATER: 4, WOOD: 1 }, high: { FIRE: 4, WATER: 8, WOOD: 2 },
}
const recipes: Partial<Record<BuildingKind, Recipe>> = {
  water: { priority: 'infrastructure', demand: { FIRE: 6 } },
  sewage: { priority: 'infrastructure', demand: { FIRE: 4, WOOD: 4 }, fusion: 'lifeHeat' },
  waste: { priority: 'infrastructure', demand: { FIRE: 8, WATER: 2 }, fusion: 'steam' },
  hospital: { priority: 'medical', demand: { FIRE: 1, WATER: 4, WOOD: 2 }, fusion: 'lifeHeat' },
  park: { priority: 'civic', demand: { WATER: 2, WOOD: 5 }, fusion: 'growth' },
  school: { priority: 'civic', demand: { FIRE: 2, WATER: 2, WOOD: 1 } },
  police: { priority: 'civic', demand: { FIRE: 2, WATER: 1 } },
  fire: { priority: 'infrastructure', demand: { WATER: 4 } },
}

export function magicRecipe(building: Pick<Building, 'kind' | 'density' | 'variant' | 'scenic' | 'recipe' | 'productionMode'>): Recipe | undefined {
  if (building.scenic) return
  const production = productionRecipe(building)
  if (production) {
    const { magic } = PRODUCTION_RECIPES[production] as ProductionRecipe
    const factor = PRODUCTION_MODES[building.productionMode ?? 'normal'].mana
    if (!magic || !factor) return
    const demand = Object.fromEntries(Object.entries(magic.demand).map(([kind, amount]) => [kind, amount * factor]))
    return { demand, priority: magic.priority ?? 'industry', fusion: magic.fusion?.kind, production: true }
  }
  if (building.kind === 'residential') return { priority: 'housing', demand: housing[building.density] }
  if (building.kind === 'commercial') return {
    priority: 'commerce', demand: building.variant % 4 === 0 && building.density !== 'high' ? { FIRE: 3, WATER: 4 } : { FIRE: 2, WATER: 2 },
  }
  if (building.kind === 'industrial') {
    const variant = building.variant % 3
    return { priority: 'industry', demand: variant === 0 ? { FIRE: 5, WOOD: 2 } : variant === 1 ? { FIRE: 15, WATER: 4 } : { FIRE: 8, WATER: 2 }, fusion: variant === 0 ? 'lifeHeat' : 'steam' }
  }
  return recipes[building.kind]
}

export interface MagicBalance {
  generated: number; released: number; supply: number; demand: number; consumed: number; charged: number; excess: number; stored: number; capacity: number
}
const emptyBalance = (): MagicBalance => ({ generated: 0, released: 0, supply: 0, demand: 0, consumed: 0, charged: 0, excess: 0, stored: 0, capacity: 0 })
const ledger = () => Object.fromEntries(attributeKeys.map(kind => [kind, emptyBalance()])) as Record<MagicAttribute, MagicBalance>

export interface MagicBuildingReport {
  kind: BuildingKind
  network?: number
  eligible: boolean
  demand: MagicAmounts
  received: MagicAmounts
  fulfillment: number
  utilityPower: number
  operation: number
  reason?: string
  concentration?: number
  generation?: MagicAmounts
  workers?: { needed: number; rate: number }
  stored?: MagicAmounts
  fusion?: { kind: MagicFusion; fulfillment: number }
  food?: number
}

interface Tower { building: Building; center: Point; network?: number }
interface Consumer { building: Building; report: MagicBuildingReport; recipe: Recipe }
interface Component { attributes: ReturnType<typeof ledger>; consumers: Map<MagicPriority, Consumer[]>; stores: Building[]; available: MagicAmounts }
interface Effect { pollution: number; forest: number }
export type MagicEffects = Map<number, Effect>
export interface MagicSnapshot {
  day: number
  actual: boolean
  attributes: ReturnType<typeof ledger>
  networks: { id: number; attributes: ReturnType<typeof ledger> }[]
  buildings: ReadonlyMap<number, MagicBuildingReport>
  towers: readonly Tower[]
  workersRequired: number
  workersAssigned: number
  food: number
  componentAt(point: Point): number
}

const epsilon = 1e-8
const amount = (values: MagicAmounts, kind: MagicAttribute) => values[kind] ?? 0
const ready = (building: Building, day: number) => !building.scenic && building.readyAt <= day && Boolean(building.entrance)
const cached = new WeakMap<GameState, { day: number; revision: number; snapshot: MagicSnapshot }>()

export function attributeFulfillment(demand: MagicAmounts, received: MagicAmounts, kinds: readonly MagicAttribute[] = activeAttributes): number {
  const required = kinds.filter(kind => amount(demand, kind) > 0)
  return required.length ? Math.min(...required.map(kind => Math.min(1, amount(received, kind) / amount(demand, kind)))) : 0
}

export function fusionFulfillment(fusion: MagicFusion, demand: MagicAmounts, received: MagicAmounts) {
  const { attributes } = MAGIC_FUSIONS[fusion]
  return attributes.every(kind => amount(demand, kind) > 0) ? attributeFulfillment(demand, received, attributes) : 0
}

function addEffect(effects: MagicEffects, index: number, pollution: number, forest = 0) {
  if (!pollution && !forest) return
  const entry = effects.get(index)
  if (entry) { entry.pollution += pollution; entry.forest += forest }
  else effects.set(index, { pollution, forest })
}

function towerIndex(towers: readonly Tower[]) {
  const cell = MANA_TOWER_RANGE
  const buckets = new Map<string, Tower[]>()
  for (const tower of towers) {
    if (tower.network === undefined) continue
    const key = `${Math.floor(tower.center.x / cell)},${Math.floor(tower.center.y / cell)}`
    const list = buckets.get(key)
    if (list) list.push(tower)
    else buckets.set(key, [tower])
  }
  return (building: Building) => {
    const center = lotCenter(building)
    const bx = Math.floor(center.x / cell), by = Math.floor(center.y / cell)
    const reach = new Map<number, number>()
    for (let y = by - 1; y <= by + 1; y++) {
      for (let x = bx - 1; x <= bx + 1; x++) {
        for (const tower of buckets.get(`${x},${y}`) ?? []) {
          const distance = (center.x - tower.center.x) ** 2 + (center.y - tower.center.y) ** 2
          const network = tower.network!
          if (distance <= cell ** 2 && distance < (reach.get(network) ?? Infinity)) reach.set(network, distance)
        }
      }
    }
    return reach
  }
}

function simulate(state: GameState, commit: boolean): { snapshot: MagicSnapshot; effects: MagicEffects } {
  const { map, day, buildings } = state
  const magic = ensureMagic(state)
  const lines = utilityTopology(map, 'powerLine')
  const componentAt = (point: Point) => lineComponent(map, lines, point)
  const networks = new Map<number, Component>()
  const networkFor = (id: number) => {
    let network = networks.get(id)
    if (!network) { network = { attributes: ledger(), stores: [], consumers: new Map(), available: {} }; networks.set(id, network) }
    return network
  }
  const totals = ledger()
  const reports = new Map<number, MagicBuildingReport>()
  const towers: Tower[] = []
  const generators: { building: Building; report: MagicBuildingReport }[] = []
  const consumers: Consumer[] = []
  const changes = new Map<MagicAttribute, Map<number, ManaDeposit>>()
  const stocks = new Map<number, MagicAmounts>()
  const effects: MagicEffects = new Map()
  let workersRequired = 0
  for (const building of buildings) {
    const { id, kind } = building
    const eligible = ready(building, day)
    const recipe = magicRecipe(building)
    const equipment = isGenerator(kind) || kind === 'manaTower' || kind === 'manaStorage'
    if (!recipe && !equipment) continue
    const report: MagicBuildingReport = { kind, eligible, demand: recipe?.demand ?? {}, received: {}, fulfillment: 0, utilityPower: 0, operation: 0 }
    reports.set(id, report)
    if (equipment) {
      // A facility belongs to one conduit component, even when several touch its lot.
      report.network = adjacentComponents(map, lines, building).values().next().value
      if (report.network !== undefined) networkFor(report.network)
    }
    if (!eligible) report.reason = building.readyAt > day ? '建設中' : '道路未接続'
    else if (equipment && report.network === undefined) report.reason = '魔導管未接続'

    if (kind === 'manaTower') {
      towers.push({ building, center: lotCenter(building), network: eligible ? report.network : undefined })
    } else if (kind === 'manaStorage') {
      stocks.set(id, { ...building.manaStock })
      if (eligible && report.network !== undefined) networkFor(report.network).stores.push(building)
    } else if (isGenerator(kind)) {
      generators.push({ building, report })
      if (eligible && report.network !== undefined) workersRequired += MAGIC_GENERATORS[kind].workers
    } else if (recipe && eligible) consumers.push({ building, report, recipe })
  }

  const workersAssigned = Math.min(workersRequired, workforceCount(state))
  const workerRate = workersAssigned / Math.max(1, workersRequired)
  for (const { building, report } of generators) {
    if (!isGenerator(building.kind)) continue
    const { attribute, output, workers, range } = MAGIC_GENERATORS[building.kind]
    const usable = report.eligible && report.network !== undefined
    report.workers = { needed: workers, rate: usable ? workerRate : 0 }
    const changed = changes.get(attribute) ?? new Map<number, ManaDeposit>()
    changes.set(attribute, changed)
    const sites = extractionSites(state, building, attribute, range, changed)
    const quality = sites.reduce((sum, site) => sum + site.quality, 0) / Math.max(1, sites.length)
    const available = sites.reduce((sum, site) => sum + site.remaining, 0)
    const generation = usable ? Math.min(available, output * quality / 100 * workerRate * building.condition) : 0
    report.concentration = quality
    report.generation = { [attribute]: generation }
    report.operation = generation / output
    if (usable && workerRate < 1) report.reason = '労働力不足'
    else if (usable && quality < 85) report.reason = '周辺の魔素濃度による低下'
    else if (usable && building.condition < .9) report.reason = '施設の老朽化'
    if (generation <= epsilon || report.network === undefined) continue
    networkFor(report.network).attributes[attribute].generated += generation
    for (const site of sites) {
      const taken = generation * site.remaining / available
      const remaining = Math.max(0, site.remaining - taken)
      changed.set(site.index, { day, remaining })
      const pressure = Math.max(0, .66 - remaining / Math.max(1, site.capacity))
      if (attribute === 'WATER' && map.tiles[site.index].terrain === 'water') addEffect(effects, site.index, taken * pressure * .004)
      if (attribute === 'WOOD' && map.tiles[site.index].terrain === 'forest') addEffect(effects, site.index, 0, -taken * pressure * .0015)
    }
  }

  for (const network of networks.values()) {
    for (const kind of activeAttributes) {
      network.available[kind] = network.attributes[kind].generated
        + network.stores.reduce((stock, store) => stock + amount(stocks.get(store.id)!, kind), 0)
    }
  }
  const nearbyNetworks = towerIndex(towers)
  for (const consumer of consumers) {
    const { building, recipe, report } = consumer
    const required = activeAttributes.filter(kind => amount(recipe.demand, kind) > 0)
    let best = -1, bestDistance = Infinity
    for (const [id, distance] of nearbyNetworks(building)) {
      const network = networkFor(id)
      const shares = required.map(kind => Math.min(1, amount(network.available, kind) / amount(recipe.demand, kind)))
      const score = shares.length ? Math.min(...shares) + .01 * shares.reduce((sum, share) => sum + share, 0) : 0
      if (score < best || (score === best && distance >= bestDistance)) continue
      best = score
      bestDistance = distance
      report.network = id
    }
    if (report.network === undefined) report.reason = '接続済みの魔導塔の範囲外'
    else {
      const network = networkFor(report.network)
      const batch = network.consumers.get(recipe.priority)
      if (batch) batch.push(consumer)
      else network.consumers.set(recipe.priority, [consumer])
      for (const kind of activeAttributes) network.attributes[kind].demand += amount(recipe.demand, kind)
    }
    for (const kind of activeAttributes) totals[kind].demand += amount(recipe.demand, kind)
  }

  for (const network of networks.values()) {
    for (const kind of activeAttributes) {
      const balance = network.attributes[kind]
      let deficit = Math.max(0, balance.demand - balance.generated)
      for (const store of network.stores) {
        const stock = stocks.get(store.id)!
        const taken = Math.min(deficit, amount(stock, kind))
        stock[kind] = amount(stock, kind) - taken
        balance.released += taken
        deficit -= taken
      }
      balance.supply = balance.generated + balance.released
      let remaining = balance.supply
      for (const priority of magic.priority) {
        const batch = network.consumers.get(priority)
        if (!batch) continue
        const demand = batch.reduce((sum, { recipe }) => sum + amount(recipe.demand, kind), 0)
        const fraction = demand ? Math.min(1, remaining / demand) : 0
        for (const { report } of batch) if (amount(report.demand, kind)) report.received[kind] = amount(report.demand, kind) * fraction
        const spent = Math.min(demand, remaining)
        remaining -= spent
        balance.consumed += spent
      }
      for (const store of network.stores) {
        const stock = stocks.get(store.id)!
        const saved = Math.min(remaining, MANA_STORAGE_CAPACITY - amount(stock, kind))
        stock[kind] = amount(stock, kind) + saved
        remaining -= saved
        balance.charged += saved
        balance.stored += amount(commit ? stock : store.manaStock ?? {}, kind)
        balance.capacity += MANA_STORAGE_CAPACITY
      }
      balance.excess = remaining
      const total = totals[kind]
      total.generated += balance.generated
      total.released += balance.released
      total.supply += balance.supply
      total.consumed += balance.consumed
      total.charged += balance.charged
      total.excess += remaining
    }
  }

  let food = 0
  for (const { building, report, recipe } of consumers) {
    report.fulfillment = attributeFulfillment(report.demand, report.received)
    const used = activeAttributes.reduce((total, kind) => total + amount(report.received, kind), 0)
    const requested = activeAttributes.reduce((total, kind) => total + amount(report.demand, kind), 0)
    report.utilityPower = requested ? Math.min(1, used / requested) : 0
    if (recipe.fusion) report.fusion = { kind: recipe.fusion, fulfillment: fusionFulfillment(recipe.fusion, report.demand, report.received) }
    const magicOnly = building.kind === 'magicFarm'
    report.operation = building.condition * (magicOnly ? report.fusion?.fulfillment ?? 0 : .7 + .3 * report.fulfillment)
    if (report.network !== undefined && report.fulfillment < 1 - epsilon) report.reason = '属性魔力が不足'
    else if (!report.reason && building.condition < .9) report.reason = '施設の老朽化'
    if (building.kind === 'farm' || magicOnly) {
      report.food = building.capacity * report.operation
      food += report.food
    }
    const center = lotCenter(building)
    const index = Math.round(center.y) * map.width + Math.round(center.x)
    if (!recipe.production) addEffect(effects, index, amount(report.received, 'FIRE') * .0008 - amount(report.received, 'WOOD') * .0011)
  }

  for (const tower of towers) {
    const report = reports.get(tower.building.id)!
    if (tower.network === undefined) continue
    const attributes = networkFor(tower.network).attributes
    const through = activeAttributes.some(kind => attributes[kind].supply > epsilon || attributes[kind].stored > epsilon)
    report.operation = through ? tower.building.condition : 0
    if (!through) report.reason = 'ネットワークに魔力がありません'
  }
  for (const building of buildings) {
    if (building.kind !== 'manaStorage') continue
    const report = reports.get(building.id)!
    const stock = commit ? stocks.get(building.id)! : building.manaStock ?? {}
    report.stored = stock
    report.operation = report.eligible && report.network !== undefined ? building.condition : 0
    for (const kind of activeAttributes) {
      totals[kind].stored += amount(stock, kind)
      if (report.eligible) totals[kind].capacity += MANA_STORAGE_CAPACITY
    }
    if (commit) building.manaStock = stock
  }
  if (commit) {
    for (const [kind, changesByTile] of changes) {
      const deposits = magic.deposits[kind] ??= {}
      for (const [index, deposit] of changesByTile) deposits[index] = deposit
    }
    magic.lastDay = day
  }
  return { snapshot: {
    day, actual: commit, attributes: totals, buildings: reports, towers, workersRequired, workersAssigned, food, componentAt,
    networks: [...networks].map(([id, { attributes }]) => ({ id, attributes })),
  }, effects }
}

export function magicSnapshot(state: GameState): MagicSnapshot {
  const prior = cached.get(state)
  if (prior?.day === state.day && prior.revision === state.revision) return prior.snapshot
  const { snapshot } = simulate(state, false)
  cached.set(state, { day: state.day, revision: state.revision, snapshot })
  return snapshot
}

export function advanceMagic(state: GameState): MagicEffects {
  if (ensureMagic(state).lastDay >= state.day) return new Map()
  const { snapshot, effects } = simulate(state, true)
  cached.set(state, { day: state.day, revision: state.revision, snapshot })
  return effects
}

export function setMagicPriority(state: GameState, priority: readonly MagicPriority[]) {
  if (priority.length !== defaultPriority.length || !defaultPriority.every(kind => priority.includes(kind))) return false
  ensureMagic(state).priority = [...priority]
  state.revision++
  return true
}
