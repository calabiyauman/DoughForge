import type { SeriesStat } from './types'

export function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function mean(values: number[]): number | null {
  if (!values.length) return null
  return sum(values) / values.length
}

export function seriesStat(series: number[] | null, windowSize: number): SeriesStat {
  if (!series || series.length < windowSize * 2) {
    return { now: null, last: null, change: null, sampleSize: series?.length ?? 0 }
  }
  const now = sum(series.slice(-windowSize))
  const last = sum(series.slice(-windowSize * 2, -windowSize))
  return {
    now,
    last,
    change: last ? Math.round((now - last) * 1000 / last) / 10 : null,
    sampleSize: series.length,
  }
}

export function allFinite(values: Array<number | undefined>): values is number[] {
  return values.every((value) => typeof value === 'number' && Number.isFinite(value))
}
