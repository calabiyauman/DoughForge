import { isCalendarDate } from './calendarDate'
import { safeLink } from './marketing'
import { MARKETING_CHANNEL_CAPS } from './marketingDrafts'
import { CAMPAIGN_CHANNELS, type CampaignChannel, type CampaignDraftInput, type CampaignPost, type IdeaInput } from './types'

// The public Studio kept its work in this browser until December 2026. These turn that saved
// data into campaigns and ideas for a bakery. The old data is only ever read.
export const STUDIO_DATABASE = 'doughforge-pilot'
const FIRST_OWN_PHOTO = 10
// The order the Studio kept its three drafts in.
const COPY: readonly CampaignChannel[] = ['facebook', 'instagram', 'email']

type OldRecord = Record<string, unknown>
// "photo" is a place in the photos list, or null when the campaign had none of its own.
export type StudioWork = { campaigns: { input: CampaignDraftInput; photo: number | null }[]; photos: string[]; ideas: IdeaInput[]; picture: string }

const records = (value: unknown): OldRecord[] => Array.isArray(value) ? value.filter((entry): entry is OldRecord => !!entry && typeof entry === 'object') : []
const words = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : ''
const day = (value: unknown) => typeof value === 'string' && isCalendarDate(value) ? value : ''
const image = (value: unknown) => typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(value) ? value : ''
const link = (value: unknown) => typeof value === 'string' && value.length <= 500 && safeLink(value) ? value : ''

export function studioWork(saved: unknown): StudioWork {
  const state = saved && typeof saved === 'object' ? saved as OldRecord : {}
  const photos = Array.isArray(state.pics) ? state.pics.map(image) : []
  const campaigns = records(state.posts).filter((post) => post.sample !== true && words(post.title, 120)).map((post) => {
    const copy = Array.isArray(post.copy) ? post.copy : []
    const posts: Partial<Record<CampaignChannel, CampaignPost>> = {}
    COPY.forEach((channel, index) => {
      const text = words(copy[index], 5_000)
      if (!text) return
      // The first line of an email was its subject.
      const [subject, ...rest] = channel === 'email' ? text.split('\n') : ['', text]
      posts[channel] = { subject: subject.trim().slice(0, 120), body: rest.join('\n').trim().slice(0, MARKETING_CHANNEL_CAPS[channel]) }
    })
    const own = typeof post.photo === 'number' && !!photos[post.photo - FIRST_OWN_PHOTO] ? post.photo - FIRST_OWN_PHOTO : null
    return {
      photo: own,
      input: {
        title: words(post.title, 120), detail: words(post.detail, 2_000), plannedOn: day(post.date),
        plannedTime: typeof post.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(post.time) ? post.time : '',
        price: words(post.price, 80), pickup: words(post.where, 160), link: link(post.url), topic: words(post.topic, 100),
        channels: CAMPAIGN_CHANNELS.filter((channel) => posts[channel]), posts,
      },
    }
  })
  const ideas = records(state.ideas).filter((idea) => words(idea.name, 120)).map((idea) => ({
    name: words(idea.name, 120), topic: words(idea.topic, 100), url: link(idea.url), notes: words(idea.notes, 2_000), date: day(idea.date), test: null,
  }))
  return { campaigns, photos, ideas, picture: image(state.avatar) }
}

// Leaves out what the bakery already has, so bringing it in twice adds nothing twice.
export function newStudioWork(work: StudioWork, bakery: {
  campaigns: readonly { title: string; plannedOn?: string }[]
  ideas: readonly { name: string }[]
  // Photos already brought in from this browser, by their place in the list.
  photos: Readonly<Record<string, string>>
  hasLogo: boolean
}) {
  const key = ({ title, plannedOn = '' }: { title: string; plannedOn?: string }) => `${title.toLowerCase()}|${plannedOn}`
  const campaigns = new Set(bakery.campaigns.map(key))
  const ideas = new Set(bakery.ideas.map(({ name }) => name.toLowerCase()))
  const once = (seen: Set<string>, value: string) => !seen.has(value) && !!seen.add(value)
  return {
    campaigns: work.campaigns.filter(({ input }) => once(campaigns, key(input))),
    photos: work.photos.flatMap((data, index) => data && !bakery.photos[index] ? [{ index, data }] : []),
    ideas: work.ideas.filter(({ name }) => once(ideas, name.toLowerCase())),
    // The Studio's profile picture, for a bakery that has none yet.
    picture: bakery.hasLogo ? '' : work.picture,
  }
}
