import type { CatalogPhoto, WorkspaceSnapshot, WorkspaceUsage } from '@/lib/workspace/types'

export const USAGE_COST_NOTE =
  'Dollar cost depends on the host MongoDB and app plan. These figures are tenant usage estimates only.'

export function estimateTenantUsage(input: {
  catalogItems: number
  campaignDrafts: number
  salesRows: number
  photos: CatalogPhoto[]
  bakeryJson: string
}): WorkspaceUsage {
  const photoBytes = input.photos.reduce((total, photo) => total + photo.byteSize, 0)
  return {
    catalogItems: input.catalogItems,
    campaignDrafts: input.campaignDrafts,
    salesRows: input.salesRows,
    photoCount: input.photos.length,
    photoBytes,
    estimatedStoredBytes: photoBytes + Buffer.byteLength(input.bakeryJson, 'utf8'),
    costNote: USAGE_COST_NOTE,
  }
}

export function usageFromSnapshotParts(
  bakeryJson: string,
  catalogItems: number,
  campaignDrafts: number,
  salesRows: number,
  photos: CatalogPhoto[]
): WorkspaceUsage {
  return estimateTenantUsage({
    catalogItems,
    campaignDrafts,
    salesRows,
    photos,
    bakeryJson,
  })
}

export function emptyUsage(): WorkspaceUsage {
  return usageFromSnapshotParts('{}', 0, 0, 0, [])
}

export function snapshotUsageJson(snapshot: Pick<WorkspaceSnapshot, 'bakery' | 'locations' | 'campaigns' | 'catalog' | 'sales' | 'photos'>): string {
  return JSON.stringify({
    bakery: snapshot.bakery,
    locations: snapshot.locations,
    campaigns: snapshot.campaigns,
    catalog: snapshot.catalog,
    sales: snapshot.sales,
    photos: snapshot.photos,
  })
}
