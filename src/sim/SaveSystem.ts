import { FACILITIES, ROADS, ZONES } from './config'
import { mapTile, parcelById, unlockDiorama } from './MapSystem'
import { emptyIncidentState } from './IncidentStatus'
import { attributeKeys, defaultPriority, MAGIC_ATTRIBUTES, MAGIC_FUSIONS, MANA_STORAGE_CAPACITY, type MagicState } from './MagicConfig'
import { ensureMagic, manaCapacity } from './ManaResources'
import { PRODUCTION_MODES, PRODUCTION_RECIPES, RESOURCE_HISTORY_DAYS, RESOURCES, naturalResources, recipesFor } from './IndustryConfig'
import { ensureIndustry, INDUSTRY_MAP_VERSION } from './IndustryState'
import type { ActionResult, GameState, Tile } from './types'

const VERSION = 3
const STORAGE_KEY = 'aoba-city-save-v1'
const DATABASE_MARKER = 'arcana-indexed-save'
export const MAX_SAVE_SIZE = 64_000_000
const BUILDING_KINDS = new Set([
  ...Object.keys(ZONES), ...Object.keys(FACILITIES),
  'harbor', 'hall', 'boathouse', 'farm', 'cottage', 'greenhouse', 'plaza', 'lighthouse',
])
const MAP_TERRAIN = new Set(['grass', 'forest', 'sand', 'water'])
const DENSITIES = new Set(['low', 'medium', 'high'])
const METRIC_KEYS = [
  'population', 'jobs', 'employed', 'unemployed', 'households', 'happiness', 'health', 'education',
  'income', 'housing', 'monthBalance', 'taxIncome', 'maintenance', 'power', 'water',
]

type Fields = Record<string, unknown>
const object = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const integer = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number => number(value) && Number.isInteger(value) && value >= min && value <= max
const unit = (value: unknown): value is number => number(value) && value >= 0 && value <= 1
const text = (value: unknown): value is string => typeof value === 'string' && value.length <= 128
const member = (values: Set<string>, value: unknown): value is string => typeof value === 'string' && values.has(value)
const ownKey = (keys: object, value: unknown): value is string => typeof value === 'string' && Object.hasOwn(keys, value)
const nonnegative = (value: unknown): value is number => number(value) && value >= 0
const amounts = (value: unknown, keys: object = RESOURCES) => object(value) &&
  Object.entries(value).every(([kind, amount]) => ownKey(keys, kind) && nonnegative(amount))

function coordinates(value: unknown, width: number, height: number): value is Fields & { x: number; y: number } {
  return object(value) && integer(value.x, 0, width - 1) && integer(value.y, 0, height - 1)
}

function validTile(value: unknown): value is Fields {
  if (!object(value) || !member(MAP_TERRAIN, value.terrain) || !number(value.elevation) || !unit(value.forest)) return false
  if ((value.powerLine !== undefined && value.powerLine !== true) || (value.waterPipe !== undefined && value.waterPipe !== true)
    || (value.pollution !== undefined && !unit(value.pollution))) return false
  if (value.zone !== undefined && !ownKey(ZONES, value.zone)) return false
  if (value.density !== undefined && value.density !== 'auto' && !member(DENSITIES, value.density)) return false
  if (value.building !== undefined && !integer(value.building, 1)) return false
  if (value.road === undefined) return true
  const road = value.road
  return object(road) && ownKey(ROADS, road.kind) && number(road.speed) && road.speed > 0 && road.speed <= 200
    && (road.direction === 'forward' || road.direction === 'reverse' || road.direction === 'both')
    && (road.signal === 'auto' || road.signal === 'on' || road.signal === 'off')
    && integer(road.links, 0, 255) && integer(road.heading, 0, 7) && integer(road.builtAt, -999)
}

function validBuilding(building: unknown, width: number, height: number): building is Fields & {
  x: number; y: number; width: number; height: number; id: number;
} {
  if (!coordinates(building, width, height)) return false
  return integer(building.id, 1) && member(BUILDING_KINDS, building.kind)
    && integer(building.width, 1, width - building.x) && integer(building.height, 1, height - building.y)
    && member(DENSITIES, building.density) && integer(building.level, 1, 3) && integer(building.variant)
    && integer(building.builtAt, -999) && integer(building.readyAt, building.builtAt)
    && integer(building.capacity) && integer(building.occupants, 0, building.capacity) && unit(building.condition)
    && (building.name === undefined || text(building.name))
    && (building.entrance === undefined || coordinates(building.entrance, width, height))
    && (building.scenic === undefined || typeof building.scenic === 'boolean')
    && (building.productionMode === undefined || (ownKey(PRODUCTION_MODES, building.productionMode) && recipesFor(building.kind).length > 0))
    && (building.recipe === undefined || (ownKey(PRODUCTION_RECIPES, building.recipe) && (recipesFor(building.kind) as readonly string[]).includes(building.recipe)))
    && (building.reservedMaterials === undefined || amounts(building.reservedMaterials))
    && (building.manaStock === undefined || (building.kind === 'manaStorage' && object(building.manaStock)
      && Object.entries(building.manaStock).every(([kind, stock]) => ownKey(MAGIC_ATTRIBUTES, kind)
        && number(stock) && stock >= 0 && stock <= MANA_STORAGE_CAPACITY)))
}

const constraints = new Set(['stopped', 'construction', 'road', 'workers', 'condition', 'terrain', 'deposit', 'input', 'storage', 'magic'])
function validIndustry(value: unknown, day: number, width: number, height: number) {
  if (value === undefined) return true
  if (!object(value) || value.mapVersion !== INDUSTRY_MAP_VERSION || !integer(value.day, 0, day) || !integer(value.stableDays, 0, day)) return false
  const { deposits, stores, history, reports } = value
  if (!object(deposits) || !object(stores) || !Object.hasOwn(stores, 'depot') || !object(reports)
    || !Array.isArray(history) || history.length > RESOURCE_HISTORY_DAYS) return false
  for (const [kind, field] of Object.entries(deposits)) {
    if (!(naturalResources as readonly string[]).includes(kind) || !object(field)) return false
    for (const [index, site] of Object.entries(field)) {
      if (!integer(Number(index), 0, width * height - 1) || !object(site)
        || !integer(site.day, 0, day) || !nonnegative(site.remaining)
        || (site.initial !== undefined && (!nonnegative(site.initial) || site.remaining > site.initial))
        || (site.quality !== undefined && !integer(site.quality, 0, 100))) return false
    }
  }
  for (const [key, pile] of Object.entries(stores)) {
    if ((key !== 'depot' && !/^b[1-9]\d*$/.test(key)) || !object(pile)
      || !coordinates(pile.anchor, width, height) || !amounts(pile.stock)) return false
  }
  for (const [id, report] of Object.entries(reports)) {
    if (!/^[1-9]\d*$/.test(id) || !object(report) || !ownKey(PRODUCTION_RECIPES, report.recipe)
      || !ownKey(PRODUCTION_MODES, report.mode) || !integer(report.day, 0, day)) return false
    if (!['workers', 'needed', 'potential', 'rate', 'pollution', 'bonus', 'fusion'].every(key => nonnegative(report[key]))) return false
    if (!amounts(report.input) || !amounts(report.output) || !amounts(report.available)
      || !amounts(report.demand, MAGIC_ATTRIBUTES) || !amounts(report.received, MAGIC_ATTRIBUTES)) return false
    if (report.fusionRates !== undefined && (!object(report.fusionRates)
      || !Object.entries(report.fusionRates).every(([kind, rate]) => ownKey(MAGIC_FUSIONS, kind) && unit(rate)))) return false
    if (report.source !== undefined && (!object(report.source) ||
      !['remaining', 'initial', 'recovery', 'quality', 'dailyLimit'].every(key => nonnegative((report.source as Fields)[key])))) return false
    if (!Array.isArray(report.constraints) || !report.constraints.every(item => object(item) && member(constraints, item.kind)
      && unit(item.ratio) && (item.resource === undefined || ownKey(RESOURCES, item.resource))
      && (item.attribute === undefined || ownKey(MAGIC_ATTRIBUTES, item.attribute)))) return false
  }
  let previous = -1
  for (const entry of history) {
    if (!object(entry) || !integer(entry.day, previous + 1, day) || !amounts(entry.amount)
      || !amounts(entry.made) || !amounts(entry.used) || !nonnegative(entry.meals) || !nonnegative(entry.foodDemand)) return false
    previous = entry.day
  }
  return true
}

function validIncidents(value: unknown, day: number, width: number, height: number): boolean {
  if (value === undefined) return true
  if (!object(value) || !integer(value.nextId, 1) || !integer(value.revision)) return false
  const { active, recent, impacts, totals, nextId } = value
  if (!Array.isArray(active) || !Array.isArray(recent) || !object(impacts) || !object(totals)) return false
  const ids = new Set<number>()
  const validOrigin = (entry: Fields) => integer(entry.buildingId, 1) && coordinates(entry.origin, width, height)
    && (entry.kind === 'medical' || entry.kind === 'crime')
  for (const entry of active) {
    if (!object(entry) || !validOrigin(entry) || !integer(entry.id, 1, nextId - 1) || ids.has(entry.id)
      || !integer(entry.createdAt, 0, day) || typeof entry.urgent !== 'boolean') return false
    ids.add(entry.id)
    if (entry.status === 'waiting') {
      if (entry.resolvesAt !== undefined || entry.facilityId !== undefined) return false
    } else {
      if (!integer(entry.resolvesAt, entry.createdAt + 1)) return false
      if (entry.status === 'local') {
        if (!integer(entry.facilityId, 1)) return false
      } else if (entry.status !== 'regional' || entry.facilityId !== undefined) return false
    }
  }
  let previousDay = 0
  for (const entry of recent) {
    if (!object(entry) || !validOrigin(entry) || !integer(entry.day, previousDay, day)
      || (entry.outcome !== 'local' && entry.outcome !== 'regional' && entry.outcome !== 'unresolved')) return false
    previousDay = entry.day
  }
  if (!Object.entries(impacts).every(([id, impact]) => /^\d+$/.test(id) && integer(Number(id), 1)
    && object(impact) && unit(impact.health) && unit(impact.safety))) return false
  return ['medical', 'crime'].every(kind => {
    const group = totals[kind]
    return object(group) && integer(group.created) && integer(group.resolved) && integer(group.unresolved)
      && integer(group.regionalResolved, 0, group.resolved)
  })
}

function validState(value: unknown): value is GameState {
  if (!object(value) || !integer(value.seed, 0, 0xffffffff) || !text(value.name) || !integer(value.day) || !number(value.funds)) return false
  if (!integer(value.nextBuildingId, 1) || !integer(value.revision) || !integer(value.terrainRevision) || !integer(value.roadRevision)) return false
  const { map, buildings, history, taxes, metrics } = value
  if (!object(map) || !integer(map.width, 1, 500) || !integer(map.height, 1, 500)) return false
  const { width, height, layout, playable, center, tiles, landmarks, startingConnection, purchasedParcels } = map
  if (layout !== undefined && layout !== 'coastal' && layout !== 'diorama') return false
  if (!validIncidents(value.incidents, value.day, width, height)) return false
  if (!validIndustry(value.industry, value.day, width, height)) return false
  if (!coordinates(playable, width, height) || !integer(playable.width, 1, width - playable.x)
    || !integer(playable.height, 1, height - playable.y) || !object(center) || !number(center.x) || !number(center.y)) return false
  if (!Array.isArray(tiles) || tiles.length !== width * height || !tiles.every(validTile)) return false
  if (value.expansionSavings !== undefined && (!number(value.expansionSavings) || value.expansionSavings < 0)) return false
  if (purchasedParcels !== undefined && (!Array.isArray(purchasedParcels)
    || new Set(purchasedParcels).size !== purchasedParcels.length
    || !purchasedParcels.every(id => typeof id === 'string' && parcelById(map as unknown as GameState['map'], id)))) return false
  if (startingConnection !== undefined && !coordinates(startingConnection, width, height)) return false
  if (!Array.isArray(landmarks) || !landmarks.every((mark: unknown) => object(mark) && text(mark.name)
    && number(mark.x) && number(mark.y) && (mark.kind === 'water' || mark.kind === 'land'))) return false
  if (!Array.isArray(buildings) || buildings.length > tiles.length) return false
  const occupied = new Map<number, { x: number; y: number; width: number; height: number }>()
  for (const building of buildings) {
    if (!validBuilding(building, width, height) || occupied.has(building.id) || building.id >= value.nextBuildingId) return false
    occupied.set(building.id, building)
    for (let y = building.y; y < building.y + building.height; y++) {
      for (let x = building.x; x < building.x + building.width; x++) {
        if (tiles[y * width + x].building !== building.id) return false
      }
    }
  }
  for (let index = 0; index < tiles.length; index++) {
    const id = tiles[index].building
    if (id === undefined) continue
    if (!integer(id, 1)) return false
    const building = occupied.get(id)
    const x = index % width
    const y = Math.floor(index / width)
    if (!building || x < building.x || y < building.y || x >= building.x + building.width || y >= building.y + building.height) return false
  }
  if (!Array.isArray(history) || !history.every((month: unknown) => object(month)
    && integer(month.day) && number(month.income) && number(month.expenses) && number(month.balance))) return false
  if (!object(taxes) || !Object.keys(ZONES).every((kind) => integer(taxes[kind], 0, 30))) return false
  if (!object(metrics) || !METRIC_KEYS.every((key) => number(metrics[key]))) return false
  const demand = metrics.demand
  return object(demand) && Object.keys(ZONES).every((kind) => unit(demand[kind]))
}

const tileFields = ['terrain', 'elevation', 'forest', 'road', 'zone', 'density', 'building', 'powerLine', 'waterPipe', 'pollution'] as const

function packField(field: Uint8Array) {
  let bytes = ''
  for (let offset = 0; offset < field.length; offset += 16_384) bytes += String.fromCharCode(...field.subarray(offset, offset + 16_384))
  return btoa(bytes)
}

function restoreMagic(value: unknown, count: number, day: number): MagicState | undefined {
  if (!object(value) || !integer(value.lastDay, 0, day)) return
  const { concentrations, deposits, priority, lastDay } = value
  if (!object(concentrations) || !object(deposits) || !Array.isArray(priority) || priority.length !== defaultPriority.length
    || !defaultPriority.every(kind => priority.includes(kind))) return
  const fields = {} as MagicState['concentrations']
  const resources: MagicState['deposits'] = {}
  for (const kind of attributeKeys) {
    const encoded = concentrations[kind]
    if (typeof encoded !== 'string' || encoded.length !== 4 * Math.ceil(count / 3)) return
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0))
    if (bytes.length !== count || bytes.some(concentration => concentration > 100)) return
    fields[kind] = bytes
    const sites = deposits[kind]
    if (sites === undefined) continue
    if (!object(sites)) return
    const validated: NonNullable<MagicState['deposits'][typeof kind]> = {}
    for (const [key, site] of Object.entries(sites)) {
      const index = Number(key)
      if (String(index) !== key || !integer(index, 0, count - 1) || !object(site)
        || !integer(site.day, 0, day) || !number(site.remaining) || site.remaining < 0 || site.remaining > manaCapacity(kind, bytes[index])) return
      validated[index] = { day: site.day, remaining: site.remaining }
    }
    resources[kind] = validated
  }
  return { concentrations: fields, deposits: resources, priority, lastDay }
}

/** Save seeded terrain as deltas and store mana concentrations as one byte per tile and attribute. */
export function serializeGame(state: GameState): string {
  const { tiles, ...map } = state.map
  const { width, height, layout } = map
  const changes: [number, Partial<Tile>][] = []
  for (const [index, tile] of tiles.entries()) {
    const base = mapTile(state.seed, index % width, Math.floor(index / width), width, height, layout)
    const delta: Partial<Tile> = {}
    let changed = false
    for (const field of tileFields) {
      if (tile[field] === base[field]) continue
      Object.assign(delta, { [field]: tile[field] })
      changed = true
    }
    if (changed) changes.push([index, delta])
  }
  const magic = ensureMagic(state)
  const concentrations = Object.fromEntries(attributeKeys.map(kind => [kind, packField(magic.concentrations[kind])]))
  return JSON.stringify({ version: VERSION, state: { ...state, map: { ...map, changes }, magic: { ...magic, concentrations } } })
}

function restoreTiles(value: Fields): boolean {
  const { map, seed } = value
  if (!integer(seed, 0, 0xffffffff) || !object(map) || !integer(map.width, 1, 500) || !integer(map.height, 1, 500)) return false
  const { width, height, layout, changes } = map
  if (layout !== undefined && layout !== 'coastal' && layout !== 'diorama') return false
  if (!Array.isArray(changes) || changes.length > width * height) return false
  const tiles = Array.from({ length: width * height }, (_, index) =>
    mapTile(seed, index % width, Math.floor(index / width), width, height, layout),
  )
  let previous = -1
  for (const change of changes) {
    if (!Array.isArray(change) || change.length !== 2 || !integer(change[0], previous + 1, tiles.length - 1) || !object(change[1])) return false
    const [index, fields] = change
    for (const field of tileFields) {
      if (Object.hasOwn(fields, field)) Object.assign(tiles[index], { [field]: fields[field] })
    }
    previous = index
  }
  delete map.changes
  map.tiles = tiles
  return true
}

export function deserializeGame(data: string): GameState | null {
  if (data.length > MAX_SAVE_SIZE) return null
  try {
    const value: unknown = JSON.parse(data)
    if (!object(value) || !object(value.state)) return null
    if (value.version === VERSION || value.version === 2) {
      if (!restoreTiles(value.state)) return null
    } else if (value.version !== 1) return null
    if (!validState(value.state)) return null
    if (value.version === VERSION) {
      const magic = restoreMagic(value.state.magic, value.state.map.tiles.length, value.state.day)
      if (!magic) return null
      value.state.magic = magic
    } else {
      delete value.state.magic
      ensureMagic(value.state)
    }
    value.state.incidents ??= emptyIncidentState()
    value.state.expansionSavings ??= Math.max(0, value.state.history.reduce((sum, month) => sum + month.balance, 0))
    unlockDiorama(value.state.map)
    ensureIndustry(value.state)
    return value.state
  } catch {
    return null
  }
}

function databaseSave<T>(mode: IDBTransactionMode, useSlot: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('arcana-city-saves', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('cities')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      const transaction = database.transaction('cities', mode)
      const operation = useSlot(transaction.objectStore('cities'))
      transaction.oncomplete = () => { database.close(); resolve(operation.result) }
      transaction.onabort = () => { database.close(); reject(transaction.error) }
    }
  })
}

export async function saveGame(state: GameState): Promise<ActionResult> {
  try {
    const data = serializeGame(state)
    if (data.length > MAX_SAVE_SIZE) throw new Error('City exceeds the save limit')
    try {
      localStorage.setItem(STORAGE_KEY, data)
    } catch {
      await databaseSave('readwrite', store => store.put(data, 'current'))
      localStorage.setItem(STORAGE_KEY, DATABASE_MARKER)
    }
    return { ok: true, message: 'このブラウザに都市を保存しました。' }
  } catch {
    return { ok: false, message: '保存領域を利用できません。セーブデータをファイルに書き出せます。' }
  }
}

export async function loadGame(): Promise<GameState | null> {
  try {
    const local = localStorage.getItem(STORAGE_KEY)
    const data: unknown = local === DATABASE_MARKER ? await databaseSave('readonly', store => store.get('current')) : local
    return typeof data === 'string' ? deserializeGame(data) : null
  } catch {
    return null
  }
}

export function hasSave(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null
  } catch {
    return false
  }
}
