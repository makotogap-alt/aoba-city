import { findEntrance, planBuilding } from '../sim/BuildingSystem'
import { FACILITIES } from '../sim/config'
import { inPlayable, tileAt, watersideTiles } from '../sim/MapSystem'
import { previewRoad } from '../sim/RoadSystem'
import type { Building, FacilityKind, GameState, Point, Tile, TutorialHint, ZoneKind } from '../sim/types'

export const tutorialStages = ['road', 'zone', 'grow', 'jobs', 'utilities', 'services', 'inspect', 'finance', 'save'] as const
export type TutorialStage = typeof tutorialStages[number] | 'done'
export type TutorialObservation = 'power' | 'water' | 'services' | 'traffic' | 'inspection' | 'finance'
const civicFacilities: FacilityKind[] = ['park', 'school', 'hospital', 'police', 'fire', 'waste']
const directions: Point[] = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }, { x: -1, y: 0 }]

function surfaceRoad(tile?: Tile) {
  return tile?.road?.kind === 'street' || tile?.road?.kind === 'avenue'
}

function location(index: number, width: number): Point {
  return { x: index % width, y: Math.floor(index / width) }
}

function emptyLand(tile?: Tile) {
  return Boolean(tile && tile.terrain !== 'water' && !tile.road && !tile.zone && tile.building === undefined)
}

function same(point: Point, other?: Point) {
  return other !== undefined && point.x === other.x && point.y === other.y
}

export function firstBuilding(state: GameState, kind: Building['kind']): Building | undefined {
  return state.buildings.reduce<Building | undefined>((earliest, item) => {
    if (item.kind !== kind || !item.entrance || (earliest && earliest.readyAt <= item.readyAt)) return earliest
    if (kind === 'water' && state.map.layout === 'diorama' && !watersideTiles(state.map, item).length) return earliest
    return item
  }, undefined)
}

export function firstService(state: GameState): Building | undefined {
  const matches = civicFacilities.flatMap(kind => firstBuilding(state, kind) ?? [])
  return matches.sort((a, b) => a.readyAt - b.readyAt)[0]
}

export function hasDevelopableZone(state: GameState, kind: ZoneKind): boolean {
  const { map } = state
  return map.tiles.some((tile, index) => tile.zone === kind && tile.building === undefined &&
    planBuilding(state, location(index, map.width), kind, tile.density ?? 'auto', true).ok)
}

export function tutorialStage(
  state: GameState, observed: ReadonlySet<TutorialObservation> = new Set(), firstStep = 0, saved = false,
): TutorialStage {
  if (firstStep >= tutorialStages.length) return 'done'
  const people = state.metrics.population > 0
  const housing = people || Boolean(firstBuilding(state, 'residential')) || hasDevelopableZone(state, 'residential')
  const commercial = firstBuilding(state, 'commercial')
  const power = firstBuilding(state, 'power')
  const water = firstBuilding(state, 'water')
  const service = firstService(state)
  const isReady = (building?: Building) => Boolean(building && building.readyAt <= state.day)
  const complete = [
    housing || state.map.tiles.some(tile => surfaceRoad(tile) && (tile.road?.builtAt ?? -1) >= 0),
    housing,
    people,
    isReady(commercial),
    isReady(power) && isReady(water) && observed.has('power') && observed.has('water')
      && (state.map.layout !== 'diorama' || (state.metrics.power > 0 && state.metrics.water > 0)),
    isReady(service) && observed.has('services'),
    observed.has('inspection') && observed.has('traffic'),
    observed.has('finance'),
    saved,
  ]
  return tutorialStages.find((_, index) => index >= firstStep && !complete[index]) ?? 'done'
}

export function tutorialTarget(state: GameState, stage: TutorialStage, facility?: FacilityKind): TutorialHint | undefined {
  const { map } = state
  const distance = (point: Point) => Math.hypot(point.x + .5 - map.center.x, point.y + .5 - map.center.y)
  const lots = () => map.tiles.flatMap((tile, index) => {
    if (!emptyLand(tile)) return []
    const point = location(index, map.width)
    return inPlayable(map, point) ? [point] : []
  })
  if (stage === 'road') {
    const entry = map.startingConnection
    const starts = map.tiles.flatMap((tile, index) => surfaceRoad(tile) ? [location(index, map.width)] : [])
      .filter(point => inPlayable(map, point))
      .sort((a, b) => Number(same(b, entry)) - Number(same(a, entry)) || distance(a) - distance(b))
    const sources = starts.length ? starts : lots().sort((a, b) => distance(a) - distance(b))
    for (const start of sources) {
      for (const length of [2, 1]) {
        for (const direction of directions) {
          const end = { x: start.x + direction.x * length, y: start.y + direction.y * length }
          const plan = previewRoad(state, start, end, { kind: 'street' })
          if (plan.valid && plan.points.slice(1).every(point => emptyLand(tileAt(map, point)))) {
            return { kind: 'road', points: plan.points }
          }
        }
      }
    }
  }

  if (stage === 'zone' || stage === 'jobs') {
    const options = lots().flatMap(point => {
      const entrance = findEntrance(map, { ...point, width: 1, height: 1 })
      if (!entrance) return []
      const road = tileAt(map, entrance)?.road
      return [{ point, score: distance(point) + ((road?.builtAt ?? -1) >= 0 ? 0 : 7) }]
    })
    options.sort((a, b) => a.score - b.score)
    if (options[0]) return { kind: 'zone', point: options[0].point, zone: stage === 'zone' ? 'residential' : 'commercial' }
  }

  if (facility && state.funds >= FACILITIES[facility].cost) {
    const home = firstBuilding(state, 'residential')
    const nearResidents = (point: Point) => home ? Math.hypot(point.x - home.x, point.y - home.y) : distance(point)
    const options = lots().sort((a, b) => nearResidents(a) - nearResidents(b))
    for (const point of options) {
      const plan = planBuilding(state, point, facility, 'auto')
      if (!plan.ok || !plan.points?.every(item => emptyLand(tileAt(map, item)))) continue
      const { width, height } = FACILITIES[facility]
      return { kind: 'plot', point, width, height, tone: facility }
    }
  }

  if (stage === 'inspect') {
    const home = firstBuilding(state, 'residential')
    if (home) return { kind: 'plot', point: { x: home.x, y: home.y }, width: home.width, height: home.height, tone: 'inspect' }
    const road = map.tiles.flatMap((tile, index) => surfaceRoad(tile) ? [location(index, map.width)] : [])
      .filter(point => inPlayable(map, point)).sort((a, b) => distance(a) - distance(b))[0]
    if (road) return { kind: 'plot', point: road, width: 1, height: 1, tone: 'inspect' }
  }
  return undefined
}
