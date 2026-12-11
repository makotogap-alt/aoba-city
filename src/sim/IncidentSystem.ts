import { isReady } from './BuildingSystem'
import { GAME_CONFIG, INCIDENT_CONFIG, isZoneKind } from './config'
import { localEnvironment } from './EnvironmentSystem'
import { incidentFacility, incidentFacilityCapacity, incidentTravelReader, regionalIncidentTravelReader } from './IncidentRouting'
import { createBuildingIncidentReader, emptyIncidentState, emptyIncidentTotals } from './IncidentStatus'
import { utilityNetwork } from './UtilitySystem'
import type { Building, GameState, Incident, IncidentKind, IncidentOutcome, IncidentState, IncidentTotals } from './types'

export { createIncidentCoverageReader } from './IncidentRouting'
export { getBuildingIncidentSummary } from './IncidentStatus'

const kinds = ['medical', 'crime'] as const
const clamp = (value: number) => Math.min(1, Math.max(0, value))

export interface IncidentReport extends IncidentTotals {
  active: number
  waiting: number
  inProgress: number
  regional: number
  longestWait: number
  recentResolved: number
  recentUnresolved: number
  recentRegionalResolved: number
  localCapacity: number
  localAvailable: number
  regionalCapacity: number
  regionalAvailable: number
}

function randomTrial(state: GameState, building: Building, salt: number): number {
  let hash = state.seed ^ Math.imul(state.day, 0x9e3779b1) ^ Math.imul(building.id, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d)
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b)
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000
}

function addCases(state: GameState, incidents: IncidentState, building: Building, kind: IncidentKind, expected: number, active: number) {
  const salt = kind === 'medical' ? 13 : 43
  const whole = Math.floor(expected)
  const count = Math.min(whole + Number(randomTrial(state, building, salt) < expected - whole),
    INCIDENT_CONFIG.maxCasesPerSitePerDay, Math.min(building.occupants, INCIDENT_CONFIG.maxActiveCasesPerSite) - active)
  for (let index = 0; index < count; index++) {
    incidents.active.push({
      id: incidents.nextId++, kind, buildingId: building.id, origin: { x: building.x, y: building.y },
      createdAt: state.day, urgent: randomTrial(state, building, salt + index + 1) < INCIDENT_CONFIG[kind].urgentShare,
      status: 'waiting',
    })
    incidents.totals[kind].created++
  }
}

function generateIncidents(state: GameState, incidents: IncidentState, congestion: number) {
  const { at } = utilityNetwork(state)
  const readIncidents = createBuildingIncidentReader(state)
  const { population, unemployed, employed, happiness } = state.metrics
  const unemployment = unemployed / Math.max(1, unemployed + employed)
  const insecurity = clamp((70 - happiness) / 40)
  const shortage = clamp((population - 15) / 70)
  const { medical, crime } = INCIDENT_CONFIG

  for (const building of state.buildings) {
    const kind = building.kind
    if (!isZoneKind(kind) || building.occupants < 1 || !isReady(building, state.day) || building.scenic) continue
    const localIncidents = readIncidents(building.id, building.occupants)
    if (kind === 'residential') {
      const local = localEnvironment(state, building, congestion)
      const utilities = at(building)
      const sanitation = state.map.layout === 'diorama' ? shortage * (1 - utilities.garbage) * medical.garbageRisk : 0
      const incidence = medical.baseRisk + local.pollution * medical.pollutionRisk + local.soil * medical.soilRisk
        + utilities.waterContamination * medical.contaminatedWaterRisk + sanitation + shortage *
        ((1 - utilities.water) * medical.waterShortfallRisk + (1 - utilities.sewage) * medical.sewageShortfallRisk)
      addCases(state, incidents, building, 'medical', building.occupants * incidence, localIncidents.medical)
    }
    if (population < 1) continue
    const baseline = kind === 'residential' ? crime.homeRisk : kind === 'commercial' ? crime.commercialRisk : crime.industrialRisk
    const exposure = baseline + crime.unemploymentRisk * unemployment + crime.discontentRisk * insecurity
    addCases(state, incidents, building, 'crime', building.occupants * exposure, localIncidents.crime)
  }
}

function finish(state: GameState, incidents: IncidentState, entry: Incident, outcome: IncidentOutcome['outcome'], building?: Building) {
  const totals = incidents.totals[entry.kind]
  if (outcome === 'unresolved') {
    totals.unresolved++
    if (building) {
      const risk = INCIDENT_CONFIG[entry.kind]
      const amount = entry.urgent ? risk.urgentImpact : risk.unresolvedImpact
      const impact = incidents.impacts[building.id] ??= { health: 0, safety: 0 }
      if (entry.kind === 'medical') impact.health = clamp(impact.health + amount / Math.max(1, Math.sqrt(building.occupants / 4)))
      else impact.safety = clamp(impact.safety + amount)
    }
  } else {
    totals.resolved++
    if (outcome === 'regional') totals.regionalResolved++
  }
  incidents.recent.push({ kind: entry.kind, buildingId: entry.buildingId, origin: entry.origin, day: state.day, outcome })
}

function checkAssignments(state: GameState, buildings: ReadonlyMap<number, Building>): boolean {
  const incidents = state.incidents!
  let changed = false
  const active: Incident[] = []
  const residentsWithCases = new Map<number, number>()
  for (const entry of incidents.active) {
    const site = buildings.get(entry.buildingId)
    const existingCases = residentsWithCases.get(entry.buildingId) ?? 0
    if (!site || !isReady(site, state.day) || (entry.kind === 'medical' && site.occupants <= existingCases)) {
      finish(state, incidents, entry, 'unresolved')
      changed = true
      continue
    }
    if (entry.kind === 'medical') residentsWithCases.set(entry.buildingId, existingCases + 1)
    if (entry.status === 'local') {
      const facility = entry.facilityId === undefined ? undefined : buildings.get(entry.facilityId)
      if (!facility || incidentFacilityCapacity(state, facility) === 0) {
        const { resolvesAt: _date, facilityId: _facility, ...waiting } = entry
        active.push({ ...waiting, status: 'waiting' })
        changed = true
        continue
      }
    }
    active.push(entry)
  }
  if (changed) incidents.active = active
  return changed
}

export function reconcileIncidents(state: GameState): void {
  if (!state.incidents?.active.length && !Object.keys(state.incidents?.impacts ?? {}).length) return
  const buildings = new Map(state.buildings.map(building => [building.id, building]))
  const assignmentChanged = checkAssignments(state, buildings)
  let impactChanged = false
  for (const key of Object.keys(state.incidents!.impacts)) {
    if (buildings.has(Number(key))) continue
    delete state.incidents!.impacts[Number(key)]
    impactChanged = true
  }
  if (assignmentChanged || impactChanged) state.incidents!.revision++
}

function serviceQueues(state: GameState, incidents: IncidentState, buildings: ReadonlyMap<number, Building>, congestion: number) {
  const occupied = new Map<number, number>()
  const regional = { medical: 0, crime: 0 }
  const waiting: Incident[] = []
  const active: Incident[] = []

  for (const entry of incidents.active) {
    if (entry.status === 'waiting') waiting.push(entry)
    else if (entry.resolvesAt !== undefined && entry.resolvesAt <= state.day) finish(state, incidents, entry, entry.status)
    else {
      active.push(entry)
      if (entry.status === 'regional') regional[entry.kind]++
      else if (entry.facilityId !== undefined) occupied.set(entry.facilityId, (occupied.get(entry.facilityId) ?? 0) + 1)
    }
  }

  if (waiting.length) {
    const local = { medical: [], crime: [] } as Record<IncidentKind, {
      facility: Building; read: ReturnType<typeof incidentTravelReader>; available: number;
    }[]>
    for (const facility of buildings.values()) {
      if ((facility.kind !== 'hospital' && facility.kind !== 'police') || !facility.entrance) continue
      const capacity = incidentFacilityCapacity(state, facility) - (occupied.get(facility.id) ?? 0)
      if (capacity <= 0) continue
      local[facility.kind === 'hospital' ? 'medical' : 'crime'].push({
        facility, read: incidentTravelReader(state, facility.kind, facility.entrance), available: capacity,
      })
    }
    const regionalRoutes = { medical: regionalIncidentTravelReader(state, 'medical'), crime: regionalIncidentTravelReader(state, 'crime') }
    waiting.sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.createdAt - b.createdAt || a.id - b.id)
    for (const entry of waiting) {
      const building = buildings.get(entry.buildingId)!
      const age = state.day - entry.createdAt
      const { maxWait, urgentMaxWait } = INCIDENT_CONFIG[entry.kind]
      if (age >= (entry.urgent ? urgentMaxWait : maxWait)) {
        finish(state, incidents, entry, 'unresolved', building)
        continue
      }

      let choice: typeof local.medical[number] | undefined
      let nearest = Infinity
      for (const option of local[entry.kind]) {
        if (option.available <= 0) continue
        const distance = option.read(building.entrance)
        if (distance === undefined || distance >= nearest) continue
        choice = option
        nearest = distance
      }
      const travelDays = (distance: number) => Math.floor(distance / INCIDENT_CONFIG.responseTilesPerDay + congestion * 2)
      if (choice) {
        choice.available--
        const spec = INCIDENT_CONFIG.local[incidentFacility(entry.kind)]
        const days = (entry.urgent ? spec.urgentDays : spec.days) + travelDays(nearest)
        active.push({ ...entry, status: 'local', facilityId: choice.facility.id, resolvesAt: state.day + days })
        continue
      }
      const spec = INCIDENT_CONFIG.regional[entry.kind]
      if (regional[entry.kind] < spec.capacity && age >= spec.delay) {
        const distance = regionalRoutes[entry.kind](building.entrance)
        if (distance !== undefined) {
          regional[entry.kind]++
          const days = (entry.urgent ? spec.urgentDays : spec.days) + travelDays(distance)
          active.push({ ...entry, status: 'regional', resolvesAt: state.day + days })
          continue
        }
      }
      active.push(entry)
    }
  }
  incidents.active = active
}

export function advanceIncidents(state: GameState, congestion: number): void {
  const incidents = state.incidents ??= emptyIncidentState()
  const dayThreshold = state.day - INCIDENT_CONFIG.recentDays
  if (incidents.recent.length && incidents.recent[0].day <= dayThreshold) {
    incidents.recent = incidents.recent.filter(item => item.day > dayThreshold)
  }
  const impacts = Object.keys(incidents.impacts)
  const changedBefore = incidents.active.length > 0 || impacts.length > 0
  const buildings = new Map(state.buildings.map(building => [building.id, building]))
  for (const key of impacts) {
    const id = Number(key)
    const impact = incidents.impacts[id]
    impact.health *= INCIDENT_CONFIG.impactRetention
    impact.safety *= INCIDENT_CONFIG.impactRetention
    if (!buildings.has(id) || (impact.health < INCIDENT_CONFIG.impactCutoff && impact.safety < INCIDENT_CONFIG.impactCutoff)) delete incidents.impacts[id]
  }
  checkAssignments(state, buildings)
  // A new array lets readers distinguish this day's assignments from the previous snapshot.
  incidents.active = [...incidents.active]
  generateIncidents(state, incidents, congestion)
  if (incidents.active.length) serviceQueues(state, incidents, buildings, congestion)
  if (changedBefore || incidents.active.length) incidents.revision++
}

export function getIncidentReport(state: GameState): Record<IncidentKind, IncidentReport> {
  const incidents = state.incidents
  const group = (kind: IncidentKind): IncidentReport => ({
    ...(incidents?.totals[kind] ?? emptyIncidentTotals()),
    active: 0, waiting: 0, inProgress: 0, regional: 0, longestWait: 0,
    recentResolved: 0, recentUnresolved: 0, recentRegionalResolved: 0,
    localCapacity: 0, localAvailable: 0,
    regionalCapacity: INCIDENT_CONFIG.regional[kind].capacity, regionalAvailable: INCIDENT_CONFIG.regional[kind].capacity,
  })
  const report = { medical: group('medical'), crime: group('crime') }
  for (const building of state.buildings) {
    if (building.kind !== 'hospital' && building.kind !== 'police') continue
    const kind = building.kind === 'hospital' ? 'medical' : 'crime'
    report[kind].localCapacity += incidentFacilityCapacity(state, building)
  }
  for (const entry of incidents?.active ?? []) {
    const stats = report[entry.kind]
    stats.active++
    if (entry.status === 'waiting') {
      stats.waiting++
      stats.longestWait = Math.max(stats.longestWait, state.day - entry.createdAt)
    } else if (entry.status === 'regional') stats.regional++
    else stats.inProgress++
  }
  for (const entry of incidents?.recent ?? []) {
    if (entry.day <= state.day - INCIDENT_CONFIG.recentDays) continue
    const stats = report[entry.kind]
    if (entry.outcome === 'unresolved') stats.recentUnresolved++
    else stats.recentResolved++
    if (entry.outcome === 'regional') stats.recentRegionalResolved++
  }
  for (const kind of kinds) {
    const stats = report[kind]
    stats.localAvailable = Math.max(0, stats.localCapacity - stats.inProgress)
    stats.regionalAvailable = Math.max(0, stats.regionalCapacity - stats.regional)
  }
  return report
}

export function getIncidentFacilityStatus(state: GameState, id: number): { capacity: number; occupied: number; waiting: number; available: number } | undefined {
  const facility = state.buildings.find(building => building.id === id)
  if (!facility || (facility.kind !== 'hospital' && facility.kind !== 'police')) return undefined
  const capacity = incidentFacilityCapacity(state, facility)
  if (!capacity || !facility.entrance) return { capacity: 0, occupied: 0, waiting: 0, available: 0 }
  const kind = facility.kind === 'hospital' ? 'medical' : 'crime'
  const read = incidentTravelReader(state, facility.kind, facility.entrance)
  const byId = new Map(state.buildings.map(building => [building.id, building]))
  let occupied = 0
  let waiting = 0
  for (const entry of state.incidents?.active ?? []) {
    if (entry.kind !== kind) continue
    if (entry.status === 'local' && entry.facilityId === id) occupied++
    if (entry.status === 'waiting' && read(byId.get(entry.buildingId)?.entrance) !== undefined) waiting++
  }
  return { capacity, occupied, waiting, available: Math.max(0, capacity - occupied) }
}
