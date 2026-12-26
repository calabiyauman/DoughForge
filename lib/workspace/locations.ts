import { randomUUID } from 'crypto'
import type { Location, OnboardingInput } from '@/lib/workspace/types'

export function locationLabel(location: Pick<Location, 'name' | 'city' | 'region'>): string {
  return `${location.name} · ${location.city}, ${location.region}`
}

export function toPublicLocation(location: Location): { id: string; name: string; city: string; region: string } {
  return {
    id: location.id,
    name: location.name,
    city: location.city,
    region: location.region,
  }
}

export function reconcileLocations(
  bakeryId: string,
  inputLocations: OnboardingInput['locations'],
  existing: Location[],
  now: string
): Location[] {
  const unused = [...existing]
  return inputLocations.map((location) => {
    const index = unused.findIndex((entry) => (
      entry.name === location.name && entry.city === location.city && entry.region === location.region
    ))
    const match = index >= 0 ? unused.splice(index, 1)[0] : null
    return {
      id: match?.id ?? randomUUID(),
      bakeryId,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: match?.createdAt ?? now,
      updatedAt: now,
    }
  })
}
