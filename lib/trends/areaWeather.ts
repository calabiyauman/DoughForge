import { asArray, asNumber, asRecord, asString, TRENDS_USER_AGENT } from './http'
import { usRegion, validZone } from './preferences'
import type { JsonFetcher } from './types'

const read: JsonFetcher = async url => {
  const response = await fetch(url, {
    headers: { 'User-Agent': TRENDS_USER_AGENT, Accept: 'application/json' },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2100),
  })
  if (!response.ok) throw new Error('Area lookup unavailable')
  return response.json()
}

export async function lookupArea(zip: string, request = read) {
  if (!/^\d{5}$/.test(zip)) return null
  const result = asRecord(await request(`https://api.zippopotam.us/us/${zip}`))
  const place = asRecord(asArray(result?.places)?.[0])
  const region = usRegion(asString(place?.['state abbreviation']) ?? '')
  const lat = Number(place?.latitude)
  const lon = Number(place?.longitude)
  if (result?.['post code'] !== zip || !region || !lat || !lon || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const area = { region, lat, lon, city: asString(place?.['place name']) }
  const point = `${lat.toFixed(2)},${lon.toFixed(2)}`
  const meta = asRecord(await request(`https://api.weather.gov/points/${point}`).catch(() => null))
  const grid = asRecord(meta?.properties)
  const timezone = validZone(grid?.timeZone) ? grid.timeZone : null
  const url = asString(grid?.forecast)
  const forecast: string[] = []
  if (url && /^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/\d+,\d+\/forecast$/.test(url)) {
    const response = asRecord(await request(url).catch(() => null))
    const periods = asArray(asRecord(response?.properties)?.periods) ?? []
    for (const item of periods.slice(0, 3)) {
      const p = asRecord(item)
      const value = asNumber(p?.temperature)
      if (typeof p?.name === 'string' && typeof p.shortForecast === 'string' && value != null && p.temperatureUnit === 'F') {
        forecast.push(`${p.name}: ${p.shortForecast}, ${value}°F`)
      }
    }
  }
  return { ...area, timezone, forecast, asOf: new Date().toISOString(), source: `https://forecast.weather.gov/MapClick.php?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}` }
}

type Result = ReturnType<typeof lookupArea>
const areas = new Map<string, { expires: number; result: Result }>()

// Only publicly reported ZIP context, never the submitted profile or its travel limits.
export function areaWeather(zip: string) {
  const hit = areas.get(zip)
  if (hit && hit.expires > Date.now()) return hit.result
  const result = lookupArea(zip).catch(() => null)
  const entry = { expires: Date.now() + 30 * 60_000, result }
  areas.set(zip, entry)
  if (areas.size > 128) areas.delete(areas.keys().next().value!)
  result.then(data => { if (!data?.forecast.length) entry.expires = Date.now() + 60_000 })
  return result
}
