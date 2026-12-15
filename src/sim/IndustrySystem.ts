import { PRODUCTION_MODES, PRODUCTION_RECIPES, RESOURCE_HISTORY_DAYS, industryFusions, productionRecipe, resourceAmount, resourceIds,
  type ProductionMode, type ProductionRecipe, type Quantities, type ResourceId } from './IndustryConfig'
import { industryInventory, roadDistrict } from './IndustryInventory'
import { addStock, ensureIndustry, INDUSTRY_EPSILON as limit, type Constraint, type ProductionReport } from './IndustryState'
import { activeAttributes, MAGIC_FUSIONS, type MagicAttribute, type MagicFusion } from './MagicConfig'
import { fusionFulfillment, type MagicBuildingReport, type MagicEffects, type MagicSnapshot } from './MagicSystem'
import { harvestSite, readResource, resourceSites, type DepositView } from './ResourceMap'
import { industryLabor } from './Workforce'
import type { Building, GameState } from './types'

const quantities = (stock: Quantities) => resourceIds.flatMap(kind => stock[kind] ? [[kind, stock[kind]] as const] : [])
const proportion = (quantity: number, requested: number) => requested > limit ? Math.min(1, quantity / requested) : 1

export function productionMagic(recipe: ProductionRecipe, mana: MagicBuildingReport | undefined) {
  const share = (kind: MagicAttribute) => proportion(mana?.received[kind] ?? 0, mana?.demand[kind] || Infinity)
  const fusions = industryFusions(recipe.magic)
  const fusionRates: Partial<Record<MagicFusion, number>> = {}
  for (const { kind } of fusions) fusionRates[kind] = mana ? fusionFulfillment(kind, mana.demand, mana.received) : 0
  const fusion = recipe.magic?.fusion ? fusionRates[recipe.magic.fusion.kind] ?? 0 : 0
  const bonus = Math.min(1, activeAttributes.reduce((sum, kind) => sum + (recipe.magic?.boost?.[kind] ?? 0) * share(kind), 0)
    + fusions.reduce((sum, { kind, boost }) => sum + boost * (fusionRates[kind] ?? 0), 0))
  const required = Math.min(1, ...(recipe.magic?.required?.map(share) ?? []))
  return { bonus, fusion, fusionRates, required, share }
}

export function productionModeForecast(recipe: ProductionRecipe, mode: ProductionMode) {
  const spec = PRODUCTION_MODES[mode]
  return {
    input: Object.fromEntries(quantities(recipe.input).map(([kind, amount]) => [kind, amount * spec.rate / recipe.days])) as Quantities,
    output: Object.fromEntries(quantities(recipe.output).map(([kind, amount]) => [kind, amount * spec.rate / recipe.days])) as Quantities,
    demand: Object.fromEntries(Object.entries(recipe.magic?.demand ?? {}).map(([kind, amount]) => [kind, amount * spec.mana])),
    pollution: recipe.pollution * spec.rate * spec.pollution,
  }
}

interface Job {
  building: Building
  district?: number
  recipe: ProductionRecipe
  result: ProductionReport
  sites: DepositView[]
  rate: number
  recoveryBonus: number
  heat: number
  cold: number
}

function makeJob(state: GameState, building: Building, magic: MagicSnapshot, labor: number): Job | undefined {
  const id = productionRecipe(building)
  if (!id) return
  const recipe: ProductionRecipe = PRODUCTION_RECIPES[id]
  const mode = building.productionMode ?? 'normal'
  const spec = PRODUCTION_MODES[mode]
  const district = roadDistrict(state, building.entrance)
  const mana = magic.buildings.get(building.id)
  const effects = productionMagic(recipe, mana)
  const sites = recipe.source ? resourceSites(state, building, recipe.source, recipe.range ?? 0) : []
  const soil = recipe.source ? sites.reduce((sum, site) => sum + site.quality, 0)
    / (100 * Math.max(1, recipe.range ? sites.length : building.width * building.height)) : 1
  const constraints: Constraint[] = []
  if (mode === 'stopped') constraints.push({ kind: 'stopped', ratio: 0 })
  if (building.readyAt > state.day) constraints.push({ kind: 'construction', ratio: 0 })
  if (district === undefined) constraints.push({ kind: 'road', ratio: 0 })
  const open = !constraints.length
  if (open && labor < 1 - limit) constraints.push({ kind: 'workers', ratio: labor })
  if (building.condition < .98) constraints.push({ kind: 'condition', ratio: building.condition })
  if (recipe.source && soil < .80) constraints.push({ kind: 'terrain', ratio: soil, resource: recipe.source })
  for (const attribute of activeAttributes) {
    if (!(recipe.magic?.demand[attribute] && spec.mana)) continue
    const share = effects.share(attribute)
    if (share < 1 - limit) {
      const required = recipe.magic.required?.includes(attribute)
      const strength = (recipe.magic.boost?.[attribute] ?? 0) + industryFusions(recipe.magic)
        .filter(({ kind }) => MAGIC_FUSIONS[kind].attributes.some(member => member === attribute))
        .reduce((sum, effect) => sum + effect.boost, 0)
      constraints.push({ kind: 'magic', ratio: required ? share : (1 + strength * share) / (1 + strength), attribute })
    }
  }
  const available = sites.reduce((sum, site) => sum + Math.min(site.dailyLimit, site.remaining), 0)
  const potential = open ? spec.rate * labor * soil * building.condition * effects.required * (1 + effects.bonus) / recipe.days : 0
  const result: ProductionReport = {
    recipe: id, mode, day: state.day, workers: open ? labor * recipe.workers : 0, needed: recipe.workers,
    potential, rate: 0, input: {}, output: {}, available: {}, constraints, pollution: 0,
    bonus: effects.bonus, fusion: effects.fusion, fusionRates: effects.fusionRates,
    demand: mana?.demand ?? productionModeForecast(recipe, mode).demand,
    received: mana?.received ?? {},
  }
  const sourceRate = recipe.source ? proportion(available, resourceAmount(recipe.output, recipe.source) * potential) : 1
  if (recipe.source) {
    result.source = {
      initial: sites.reduce((sum, site) => sum + site.initial, 0),
      remaining: sites.reduce((sum, site) => sum + site.remaining, 0),
      dailyLimit: available, recovery: sites.reduce((sum, site) => sum + site.recovery, 0), quality: soil,
    }
    if (soil && (!available || sourceRate < 1 - limit)) {
      constraints.push({ kind: 'deposit', ratio: available ? sourceRate : 0, resource: recipe.source })
    }
  }
  return { building, district, recipe, result, sites, rate: potential * sourceRate,
    heat: mana?.received.FIRE ?? 0, cold: effects.share('WATER'),
    recoveryBonus: recipe.source === 'timber' ? .50 * effects.share('WOOD') + .50 * effects.fusion : 0 }
}

function districtLimits(jobs: Job[], storage: ReturnType<typeof industryInventory>) {
  const groups = new Map<number, Job[]>()
  for (const job of jobs) {
    if (job.district === undefined || job.building.readyAt > job.result.day || job.result.mode === 'stopped') continue
    const group = groups.get(job.district) ?? []
    group.push(job)
    groups.set(job.district, group)
  }
  for (const [district, group] of groups) {
    const { amount = {}, free = {} } = storage.poolAt(district) ?? {}
    const inputs: Quantities = {}, outputs: Quantities = {}
    for (const { recipe, rate } of group) {
      for (const [kind, quantity] of quantities(recipe.input)) addStock(inputs, kind, quantity * rate)
      for (const [kind, quantity] of quantities(recipe.output)) addStock(outputs, kind, quantity * rate)
    }
    for (const job of group) {
      let factor = 1
      for (const [kind] of quantities(job.recipe.input)) {
        const stock = resourceAmount(amount, kind)
        job.result.available[kind] = stock
        const share = stock <= limit ? 0 : proportion(stock, resourceAmount(inputs, kind))
        if (share < 1 - limit) job.result.constraints.push({ kind: 'input', resource: kind, ratio: share })
        factor = Math.min(factor, share)
      }
      for (const [kind] of quantities(job.recipe.output)) {
        const room = resourceAmount(free, kind)
        const share = room <= limit ? 0 : proportion(room, resourceAmount(outputs, kind))
        if (share < 1 - limit) job.result.constraints.push({ kind: 'storage', resource: kind, ratio: share })
        factor = Math.min(factor, share)
      }
      job.rate *= factor
    }
  }
}

interface Harvest { site: DepositView; capacity: number; requests: { job: Job; amount: number }[]; total: number }
function shareHarvest(state: GameState, jobs: Job[], effects: MagicEffects) {
  const sites = new Map<string, Harvest>()
  const made = new Map<Job, number>()
  for (const job of jobs) {
    const kind = job.recipe.source
    if (!kind || job.rate <= limit) continue
    const wanted = resourceAmount(job.recipe.output, kind) * job.rate
    const available = job.result.source!.dailyLimit
    if (!available) continue
    for (const site of job.sites) {
      const capacity = Math.min(site.dailyLimit, site.remaining)
      if (!capacity) continue
      const key = kind + ':' + site.index
      let harvest = sites.get(key)
      if (!harvest) { harvest = { site, capacity, total: 0, requests: [] }; sites.set(key, harvest) }
      const amount = wanted * capacity / available
      harvest.total += amount
      harvest.requests.push({ job, amount })
    }
  }
  for (const { site, capacity, total, requests } of sites.values()) {
    const ratio = proportion(capacity, total)
    let amount = 0, recovery = 0
    for (const request of requests) {
      const taken = request.amount * ratio
      amount += taken
      recovery += taken * request.job.recoveryBonus
      made.set(request.job, (made.get(request.job) ?? 0) + taken)
    }
    if (amount <= limit) continue
    harvestSite(state, site, amount, recovery / amount)
    if (site.kind === 'timber' && (site.remaining - amount) / site.initial < .60) {
      const effect = effects.get(site.index) ?? { pollution: 0, forest: 0 }
      effect.forest -= amount * .0015 * (1 - Math.min(1, recovery / amount))
      effects.set(site.index, effect)
    }
  }
  for (const job of jobs) {
    const kind = job.recipe.source
    if (!kind) continue
    const rate = (made.get(job) ?? 0) / resourceAmount(job.recipe.output, kind)
    if (rate < job.rate - limit) job.result.constraints.push({ kind: 'deposit', resource: kind, ratio: proportion(rate, job.rate) })
    job.rate = rate
    let remaining = 0
    for (const site of job.sites) remaining += readResource(state, kind, site.index).remaining
    job.result.source!.remaining = remaining
  }
}

function feedResidents(state: GameState, storage: ReturnType<typeof industryInventory>, used: Quantities) {
  const districts = new Map<number, number>()
  let foodDemand = 0, meals = 0
  for (const building of state.buildings) {
    if (building.kind !== 'residential' || building.scenic || building.readyAt > state.day || !building.occupants) continue
    const district = roadDistrict(state, building.entrance)
    const needed = building.occupants * .14
    foodDemand += needed
    if (district !== undefined) districts.set(district, (districts.get(district) ?? 0) + needed)
  }
  for (const [district, demand] of districts) {
    let left = demand
    for (const kind of ['food', 'grain', 'vegetables'] as const) {
      const consumed = storage.withdraw(district, kind, left)
      addStock(used, kind, consumed)
      meals += consumed
      left -= consumed
    }
  }
  return { meals, foodDemand }
}

export function advanceIndustry(state: GameState, magic: MagicSnapshot, effects: MagicEffects) {
  const industry = ensureIndustry(state)
  if (industry.day >= state.day) return
  const storage = industryInventory(state, true)
  const made: Quantities = {}, used: Quantities = {}
  const labor = industryLabor(state, magic.workersAssigned)
  const levels = new Map<number, Job[]>()
  const reports: typeof industry.reports = {}
  for (const building of state.buildings) {
    if (building.reservedMaterials && building.readyAt <= state.day) {
      for (const [kind, amount] of quantities(building.reservedMaterials)) addStock(used, kind, amount)
      delete building.reservedMaterials
    }
    const job = makeJob(state, building, magic, labor.rate)
    if (!job) continue
    reports[building.id] = job.result
    const group = levels.get(job.recipe.level) ?? []
    group.push(job)
    levels.set(job.recipe.level, group)
  }
  for (const level of [...levels.keys()].sort((a, b) => a - b)) {
    const jobs = levels.get(level)!
    districtLimits(jobs, storage)
    if (jobs.some(job => job.recipe.source)) shareHarvest(state, jobs, effects)
    for (const { recipe, district, result, rate, building, heat, cold } of jobs) {
      result.rate = rate > limit ? rate : 0
      result.constraints.sort((a, b) => a.ratio - b.ratio)
      if (!result.rate) continue
      for (const [kind, quantity] of quantities(recipe.input)) {
        const consumed = storage.withdraw(district, kind, quantity * rate)
        result.input[kind] = consumed
        addStock(used, kind, consumed)
      }
      for (const [kind, quantity] of quantities(recipe.output)) {
        const produced = storage.deposit(district, kind, quantity * rate, building.id)
        result.output[kind] = produced
        addStock(made, kind, produced)
      }
      const mode = PRODUCTION_MODES[result.mode]
      const utilization = Math.min(1, rate / Math.max(limit, mode.rate))
      const heatLoad = heat * .0008 * utilization
      result.pollution = (recipe.pollution * rate * mode.pollution + heatLoad)
        * (1 - Math.max(cold * .28, (result.fusionRates?.steam ?? 0) * .40))
      if (result.received.WOOD) {
        const x = building.x + Math.floor(building.width / 2)
        const y = building.y + Math.floor(building.height / 2)
        const index = y * state.map.width + x
        const effect = effects.get(index) ?? { pollution: 0, forest: 0 }
        effect.pollution -= result.received.WOOD * .0011 * utilization
        effects.set(index, effect)
      }
    }
  }
  const { meals, foodDemand } = feedResidents(state, storage, used)
  industry.day = state.day
  industry.reports = reports
  industry.history.push({ day: state.day, made, used, amount: storage.totals().amount, meals, foodDemand })
  if (industry.history.length > RESOURCE_HISTORY_DAYS) industry.history.shift()
  const sustained = resourceAmount(made, 'timber') >= 10 && resourceAmount(made, 'planks') >= 6
    && resourceAmount(made, 'materials') >= 5 && resourceAmount(made, 'devices') >= 1
    && !Object.values(reports).some(report => report.mode !== 'stopped' && report.rate <= limit && report.constraints.some(c => c.kind === 'input'))
  industry.stableDays = sustained ? industry.stableDays + 1 : 0
}

