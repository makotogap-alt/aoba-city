import { commitBuilding, findEntrance, occupiedPoints } from './BuildingSystem'
import { GameSystem } from './GameSystem'
import { tileAt } from './MapSystem'
import type { Bounds, Building, FacilityKind, RoadKind, ZoneKind } from './types'

const districts: { blocks: Bounds; kind: ZoneKind; density: 'low' | 'medium' | 'high' }[] = [
  { blocks: { x: 23, y: 15, width: 3, height: 4 }, kind: 'residential', density: 'low' },
  { blocks: { x: 27, y: 15, width: 5, height: 4 }, kind: 'residential', density: 'medium' },
  { blocks: { x: 33, y: 15, width: 5, height: 4 }, kind: 'residential', density: 'low' },
  { blocks: { x: 39, y: 15, width: 3, height: 4 }, kind: 'commercial', density: 'low' },
  { blocks: { x: 23, y: 20, width: 3, height: 5 }, kind: 'residential', density: 'low' },
  { blocks: { x: 27, y: 20, width: 5, height: 5 }, kind: 'commercial', density: 'medium' },
  { blocks: { x: 33, y: 20, width: 5, height: 5 }, kind: 'commercial', density: 'high' },
  { blocks: { x: 39, y: 20, width: 3, height: 5 }, kind: 'commercial', density: 'medium' },
  { blocks: { x: 23, y: 26, width: 3, height: 5 }, kind: 'residential', density: 'medium' },
  { blocks: { x: 27, y: 26, width: 5, height: 5 }, kind: 'residential', density: 'high' },
  { blocks: { x: 33, y: 26, width: 5, height: 5 }, kind: 'commercial', density: 'medium' },
  { blocks: { x: 39, y: 26, width: 3, height: 5 }, kind: 'commercial', density: 'low' },
  { blocks: { x: 23, y: 32, width: 3, height: 3 }, kind: 'industrial', density: 'medium' },
  { blocks: { x: 27, y: 32, width: 5, height: 3 }, kind: 'residential', density: 'low' },
  { blocks: { x: 33, y: 32, width: 5, height: 3 }, kind: 'industrial', density: 'medium' },
]

const civicSites: { kind: FacilityKind; x: number; y: number }[] = [
  { kind: 'power', x: 17, y: 24 }, { kind: 'water', x: 39, y: 15 },
  { kind: 'hospital', x: 33, y: 26 }, { kind: 'school', x: 28, y: 32 },
  { kind: 'park', x: 27, y: 22 }, { kind: 'park', x: 39, y: 32 },
  { kind: 'fire', x: 34, y: 24 }, { kind: 'police', x: 36, y: 26 },
  { kind: 'sewage', x: 39, y: 34 }, { kind: 'waste', x: 23, y: 32 },
]

function addHarbor(city: GameSystem) {
  const plot = { x: 39, y: 28, width: 4, height: 3 }
  const map = city.state.map
  const points = occupiedPoints(plot)
  if (points.some(point => {
    const tile = tileAt(map, point)
    return !tile || tile.terrain === 'water' || tile.road || tile.building !== undefined
  })) return
  const building: Omit<Building, 'id'> = {
    ...plot, kind: 'harbor', name: '青羽港', scenic: true,
    density: 'low', level: 1, variant: 0, condition: 1,
    builtAt: -999, readyAt: -999, occupants: 0, capacity: 0,
    entrance: findEntrance(map, plot),
  }
  commitBuilding(city.state, { ok: true, message: '青羽港', building, points })
}

export function createExampleCity(): GameSystem {
  const city = new GameSystem(undefined, 'coastal')
  city.state.funds = 120_000
  city.renameCity('青羽市・湾岸地区')
  city.state.map.center = { x: 31, y: 24 }
  city.state.map.playable = { x: 2, y: 2, width: 53, height: 43 }
  delete city.state.map.purchasedParcels
  const road = (x: number, y: number, toX: number, toY: number, kind: RoadKind = 'street') =>
    city.roadLine({ x, y }, { x: toX, y: toY }, { kind })

  road(22, 25, 41, 25, 'avenue')
  for (const x of [26, 32, 38]) road(x, 14, x, 35)
  for (const y of [14, 19, 31, 35]) road(23, y, 41, y)
  road(21, 35, 23, 35)
  road(41, 25, 41, 19)
  // A curved connection follows the waterfront between the pier district and the park.
  road(41, 31, 43, 33)
  road(43, 33, 41, 35)
  road(41, 25, 51, 25, 'bridge')
  road(51, 25, 54, 25)

  for (const { kind, x, y } of civicSites) city.place({ x, y }, kind, 'auto')
  addHarbor(city)
  for (const { blocks, kind, density } of districts) {
    for (let y = blocks.y; y < blocks.y + blocks.height; y++) {
      for (let x = blocks.x; x < blocks.x + blocks.width; x++) {
        city.place({ x, y }, kind, density)
      }
    }
    // Fill small leftover streetfront parcels, preserving the larger lots already built.
    if (density !== 'low') {
      for (let y = blocks.y; y < blocks.y + blocks.height; y++) {
        for (let x = blocks.x; x < blocks.x + blocks.width; x++) city.place({ x, y }, kind, 'low')
      }
    }
  }
  for (const x of [51, 52, 53, 54]) city.place({ x, y: 26 }, 'residential', 'low')
  city.advance(255)
  return city
}
