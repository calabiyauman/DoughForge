import { mean, median, seriesStat } from './stats'
import type { BlueskySignal, ConfidenceResult, MastodonSignal, PatternKind, PatternResult, SeasonalSignal, WikipediaSignal } from './types'

function spikeAgainstBaseline(series: number[] | null): boolean {
  if (!series || series.length < 24) return false
  const recent = mean(series.slice(-3))
  const baseline = median(series.slice(0, -3))
  const week = seriesStat(series, 7)
  if (recent == null || baseline == null || baseline <= 0) return false
  return recent >= baseline * 1.8 && (week.change ?? 0) >= 25
}

function gradualSeasonalLift(series: number[] | null): boolean {
  if (!series || series.length < 28) return false
  const early = mean(series.slice(0, 7))
  const late = mean(series.slice(-7))
  if (early == null || late == null || early <= 0) return false
  return late >= early * 1.12
}

export function classifyPattern(input: {
  wikipedia: WikipediaSignal
  mastodon: MastodonSignal
  seasonal: SeasonalSignal
}): PatternResult {
  const series = input.wikipedia.views ?? input.mastodon.uses
  if (!series) {
    return {
      kind: 'unavailable',
      label: 'Unavailable',
      reason: 'No complete reading or hashtag series is available to separate a spike from a seasonal pattern.',
    }
  }

  const spike = spikeAgainstBaseline(input.wikipedia.views) || (!input.wikipedia.views && spikeAgainstBaseline(input.mastodon.uses))
  const seasonalWindow = input.seasonal.inSeason
  const seasonalLift = seasonalWindow && gradualSeasonalLift(input.wikipedia.views)

  let kind: Exclude<PatternKind, 'unavailable'>
  if (spike && seasonalWindow) kind = 'mixed'
  else if (spike) kind = 'spike'
  else if (seasonalWindow) kind = 'seasonal'
  else kind = 'steady'

  switch (kind) {
    case 'mixed':
      return {
        kind,
        label: 'Seasonal window with a short spike',
        reason: 'This topic is inside a listed bakery occasion window, and the latest readings also jumped well above the recent baseline.',
      }
    case 'spike':
      return {
        kind,
        label: 'Short spike',
        reason: 'The last three daily readings are well above this topic’s recent baseline, outside a listed seasonal window.',
      }
    case 'seasonal':
      return {
        kind,
        label: seasonalLift ? 'Seasonal pattern' : 'Seasonal window',
        reason: seasonalLift
          ? 'A listed bakery occasion is nearby, and article views rose across the 28-day window rather than only in the last few days.'
          : 'A listed bakery occasion is nearby. The current readings do not show a short viral-style jump.',
      }
    case 'steady':
      return {
        kind,
        label: 'No spike or seasonal window',
        reason: 'Readings are available, and this topic is not in a listed occasion window or a short baseline spike.',
      }
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

export function confidenceForRow(input: {
  wikipedia: WikipediaSignal
  mastodon: MastodonSignal
  bluesky: BlueskySignal
  seasonal: SeasonalSignal
}): ConfidenceResult {
  // A thin or older sample is still shown, but it cannot raise the label.
  const discussion = input.bluesky.status === 'ok' && input.bluesky.adequate
  const flags = [
    input.wikipedia.status === 'ok',
    input.mastodon.status === 'ok',
    discussion,
    input.seasonal.status === 'ok',
  ]
  const availableSources = flags.filter(Boolean).length
  const attemptedSources = flags.length
  const measured = Number(input.wikipedia.status === 'ok') + Number(input.mastodon.status === 'ok') + Number(discussion)

  if (measured === 0) {
    return {
      level: 'unavailable',
      reason: 'No public reading, bakery hashtag, or adequate public conversation sample is available for this topic.',
      availableSources,
      attemptedSources,
    }
  }
  if (input.wikipedia.status === 'ok' && input.mastodon.status === 'ok' && (discussion || input.seasonal.inSeason)) {
    return {
      level: 'high',
      reason: discussion
        ? 'Public reading and bakery posting series are both present, with an adequate sample of public conversation.'
        : 'Public reading and bakery posting series are both present, inside a listed seasonal window.',
      availableSources,
      attemptedSources,
    }
  }
  if (measured >= 2 || (input.wikipedia.status === 'ok' && input.wikipedia.sampleSize >= 28)) {
    return {
      level: 'medium',
      reason: 'At least one complete measured series is present. Missing or thin sources do not count.',
      availableSources,
      attemptedSources,
    }
  }
  return {
    level: 'low',
    reason: 'Only a thin measured sample is available. Treat this as a weak public signal, not local demand.',
    availableSources,
    attemptedSources,
  }
}
