import { planOf } from '@/lib/workspace/marketing'
import type { Campaign, CatalogItem } from '@/lib/workspace/types'

export interface PreparedDraft {
  id: string
  label: string
  campaignId: string
  message: string
  photoId: string
}

const join = (...parts: string[]) => parts.map(part => part.trim()).filter(Boolean).join('\n\n')

export function preparedDrafts(campaigns: readonly Campaign[], catalog: readonly CatalogItem[], bakeryName: string): PreparedDraft[] {
  const fromCampaigns = campaigns.map(campaign => {
    const plan = planOf(campaign)
    const written = plan.posts.facebook?.body || plan.posts.instagram?.body || join(campaign.title, campaign.detail)
    const extras = [plan.price && `Price: ${plan.price}`, plan.pickup && `Pickup: ${plan.pickup}`].filter(Boolean).join('\n')
    const message = plan.posts.facebook?.body ? written : join(written, extras, plan.link)
    return { id: `campaign:${campaign.id}`, label: `Campaign: ${campaign.title}`, campaignId: campaign.id, message, photoId: plan.photoId }
  })
  const fromProducts = catalog.slice(0, 30).map(item => ({
    id: `product:${item.id}`,
    label: `${item.seasonal ? 'Seasonal special' : 'Product'}: ${item.name}`,
    campaignId: '',
    message: join(
      item.seasonal ? `Seasonal special at ${bakeryName}: ${item.name}` : `Fresh from ${bakeryName}: ${item.name}`,
      item.description,
      `$${(item.priceCents / 100).toFixed(2)}${item.priceNote ? ` ${item.priceNote}` : ''}`,
      'Send us a message to order.',
    ),
    photoId: item.photoId,
  }))
  return [...fromCampaigns, ...fromProducts]
}
