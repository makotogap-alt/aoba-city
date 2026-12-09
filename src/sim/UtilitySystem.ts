import { coveredFraction, type servicesInOperation } from './PublicServiceSystem'
import type { Point } from './types'

export function utilityCoverage(
  services: ReturnType<typeof servicesInOperation>,
  point: Point,
  demand: number,
): { power: number; water: number; sewage: number } {
  return {
    power: coveredFraction(services, 'power', point, demand),
    water: coveredFraction(services, 'water', point, demand),
    sewage: coveredFraction(services, 'sewage', point, demand),
  }
}

