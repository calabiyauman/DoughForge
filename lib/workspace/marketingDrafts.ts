import type {
  Bakery,
  BakeryTone,
  CatalogItem,
  LocalItemRecommendation,
  Location,
  MarketingChannelDraft,
} from '@/lib/workspace/types'

export const MARKETING_CHANNEL_CAPS = {
  facebook: 500,
  instagram: 400,
  email: 800,
} as const

export const MARKETING_COST_NOTE =
  'This draft was generated locally from recorded bakery facts. No paid copy API was used, and nothing is sent.'

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`
}

function clamp(text: string, max: number): { body: string; truncated: boolean } {
  if (text.length <= max) {
    return { body: text, truncated: false }
  }
  return { body: `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`, truncated: true }
}

function pickupLine(locations: Location[]): string {
  const cities = [...new Set(locations.map((location) => location.city.trim()).filter(Boolean))]
  if (cities.length === 0) return ''
  if (cities.length === 1) return `Pickup in ${cities[0]}.`
  return `Pickup in ${cities.slice(0, -1).join(', ')} or ${cities[cities.length - 1]}.`
}

function toneLead(tone: BakeryTone, bakeryName: string, itemName: string): string {
  switch (tone) {
    case 'Warm':
      return `A little something from ${bakeryName}: ${itemName}.`
    case 'Direct':
      return `${itemName} from ${bakeryName}.`
    case 'Playful':
      return `${itemName} is ready at ${bakeryName}.`
    default: {
      const exhaustive: never = tone
      return exhaustive
    }
  }
}

function channelHeading(channel: MarketingChannelDraft): string {
  switch (channel.channel) {
    case 'facebook':
      return 'Facebook'
    case 'instagram':
      return 'Instagram'
    case 'email':
      return `Email\nSubject: ${channel.subject}`
    default: {
      const exhaustive: never = channel.channel
      return exhaustive
    }
  }
}

function photoNoteFor(item: CatalogItem): { photoReady: boolean; photoNote: string } {
  if (item.photoId || item.photoUrl) {
    return {
      photoReady: true,
      photoNote: 'A catalog photo is already stored for this item. Use that original bakery photo with the draft.',
    }
  }
  return {
    photoReady: false,
    photoNote: 'No catalog photo is stored for this item. Add an original bakery photo before posting.',
  }
}

export function formatCampaignDetail(input: {
  channels: MarketingChannelDraft[]
  photoNote: string
  planningNote: string
  ownerNote: string
  costNote: string
}): string {
  const channelBlocks = input.channels.map((channel) => {
    const heading = channelHeading(channel)
    return `${heading}\n${channel.body}`
  })
  return [
    'Workspace draft. Approval records bakery review. Nothing is sent.',
    input.photoNote,
    input.planningNote,
    input.ownerNote ? `Owner note: ${input.ownerNote}` : '',
    input.costNote,
    ...channelBlocks,
  ].filter(Boolean).join('\n\n').slice(0, 2000)
}

export function buildMarketingDrafts(input: {
  bakery: Bakery
  locations: Location[]
  item: CatalogItem
  canOrder?: boolean
  recommendation?: LocalItemRecommendation | null
  ownerNote?: string
}): {
  channels: MarketingChannelDraft[]
  photoReady: boolean
  photoNote: string
  costNote: string
  planningNote: string
} {
  const { bakery, locations, item } = input
  const ownerNote = input.ownerNote?.trim() ?? ''
  const price = money(item.priceCents)
  const pickup = item.fulfillment === 'local_delivery' ? 'Local delivery.' : pickupLine(locations)
  const notice = item.noticeLabel || `${item.leadTimeHours}-hour notice`
  const shopPath = input.canOrder !== false && bakery.storefront.enabled && item.listedOnShop ? `/shop/${bakery.storefront.slug}` : ''
  const description = item.description.trim()
  const lead = toneLead(bakery.tone, bakery.name, item.name)
  const facts = [description, `${item.name} starts at ${price}.`, pickup, notice, shopPath ? `Request this item at ${shopPath}.` : '']
    .filter(Boolean)
    .join(' ')
  const ownerLine = ownerNote ? ` ${ownerNote}` : ''

  const facebook = clamp(`${lead} ${facts}${ownerLine}`.trim(), MARKETING_CHANNEL_CAPS.facebook)
  const instagram = clamp(
    [`${item.name} · ${price}`, description, pickup, notice, shopPath].filter(Boolean).join('\n') + ownerLine,
    MARKETING_CHANNEL_CAPS.instagram
  )
  const emailBody = clamp(
    [
      bakery.tone === 'Warm' ? `Hello from ${bakery.name},` : `${bakery.name}`,
      `${item.name} starts at ${price}.`,
      description,
      pickup,
      notice,
      shopPath ? `You can send a request at ${shopPath}. The bakery confirms availability and pricing.` : 'The bakery confirms availability and pricing.',
      ownerNote,
      bakery.name,
    ].filter(Boolean).join('\n\n'),
    MARKETING_CHANNEL_CAPS.email
  )

  const channels: MarketingChannelDraft[] = [
    { channel: 'facebook', subject: '', body: facebook.body, characterCap: MARKETING_CHANNEL_CAPS.facebook, truncated: facebook.truncated },
    { channel: 'instagram', subject: '', body: instagram.body, characterCap: MARKETING_CHANNEL_CAPS.instagram, truncated: instagram.truncated },
    {
      channel: 'email',
      subject: `${item.name} | ${bakery.name}`.slice(0, 120),
      body: emailBody.body,
      characterCap: MARKETING_CHANNEL_CAPS.email,
      truncated: emailBody.truncated,
    },
  ]

  const photo = photoNoteFor(item)
  const planningNote = input.recommendation?.postingWindow
    ? `Planning note: ${input.recommendation.postingWindow}`
    : `Planning note: Use a ${item.leadTimeHours}-hour notice window in ${bakery.timezone}.`

  return {
    channels,
    photoReady: photo.photoReady,
    photoNote: photo.photoNote,
    costNote: MARKETING_COST_NOTE,
    planningNote,
  }
}
