import type { ZoneKind } from '../sim/types'

export const CITY_PALETTE = {
  land: '#b6dad5',
  woodland: '#a0ccc6',
  forest: '#7eafa4',
  forestDeep: '#4e9190',
  water: '#559eb7',
  shallows: '#92ccd1',
  sand: '#c7e6df',
  road: '#fffdf1',
  avenue: '#e4eee6',
  roadEdge: '#fffae9',
  ink: '#304451',
  waterInk: '#446e79',
  paper: '#fffaf0',
} as const

export const ZONE_PALETTE: Record<ZoneKind, { fill: string; ink: string; pale: string }> = {
  residential: { fill: '#68c598', ink: '#33765d', pale: '#d7e9d2' },
  commercial: { fill: '#42b9db', ink: '#456e9d', pale: '#deebf4' },
  industrial: { fill: '#edaa4b', ink: '#956331', pale: '#f3e3bd' },
}
