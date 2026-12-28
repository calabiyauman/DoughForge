import type { library } from './videoLibrary'

type Group = (typeof library)[number]
export type LibraryVideo = { id: string; title: string; category: string; idea: string; trial: string; index: number; count: number }

export const videoLink = (id: string) => `https://www.youtube.com/watch?v=${id}`

// A mix shows the first video of every product before anyone's second. "mix" moves the start.
export function libraryVideos(groups: readonly Group[], { category, topic, order, mix }: {
  category: string; topic: string; order: 'mix' | 'az' | 'saved'; mix: number
}): LibraryVideo[] {
  const wanted = groups.filter((group) => (!topic || group.name === topic) && (!category || group.category === category))
  const videos = wanted.flatMap((group, place) => group.ids.filter((id) => /^[\w-]{11}$/.test(id)).map((id, index) => ({
    id, title: group.name, category: group.category, idea: group.idea, trial: group.trial, index, count: group.ids.length, place: (place + mix) % wanted.length,
  })))
  videos.sort((a, b) => order === 'mix' ? a.index - b.index || a.place - b.place : a.title.localeCompare(b.title) || a.index - b.index)
  return videos.map(({ place: _place, ...video }) => video)
}
