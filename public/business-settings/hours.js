// Reads opening hours only when they have one meaning. Anything else is handed back as it
// was written, so a person can correct it.
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DAY = 'mon(?:days?)?|mo|tue(?:s(?:days?)?)?|tu|wed(?:nesdays?)?|we|thu(?:rs?(?:days?)?)?|th|fri(?:days?)?|fr|sat(?:urdays?)?|sa|sun(?:days?)?|su'
const TIME = '(\\d{1,2})(?::(\\d{2})(?::\\d{2})?)? ?(am|pm)?'
const label = /^(?:(?:opening|business|store|shop|bakery) )?(?:hours|open) ?:? ?/
const everyDay = /^(?:daily|every ?day|7 days a week)\b/
const dayStart = new RegExp(`^(${DAY})\\b\\.?`)
const dayNext = new RegExp(`^ ?([-,]) ?(${DAY})\\b\\.?`)
const timeRange = new RegExp(`^${TIME} ?- ?${TIME}(?![\\d:])`)

const dayIndex = text => DAYS.findIndex(day => day.slice(0, 2).toLowerCase() === text.slice(0, 2))

/** @returns {[number, number]|null} Minutes after midnight, or null when more than one reading makes sense. */
function interval([, h1, m1, half1, h2, m2, half2]) {
  const [start, end] = [Number(h1), Number(h2)]
  const [startMinutes, endMinutes] = [Number(m1 || 0), Number(m2 || 0)]
  if (startMinutes > 59 || endMinutes > 59) return null
  const at = (hour, minutes, half) => (half ? hour % 12 + (half === 'pm' ? 12 : 0) : hour) * 60 + minutes
  // Some sites write midnight to midnight for "closed" and others for "always open".
  const valid = (from, to) => (from || to) && from < (to || 1440) && to <= 1440 ? /** @type {[number, number]} */ ([from, to || 1440]) : null
  if (half1 || half2) {
    if (start < 1 || start > 12 || end < 1 || end > 12) return null
    if (half1 && half2) return valid(at(start, startMinutes, half1), at(end, endMinutes, half2))
    // "8–4 pm" can only start in the morning. "7–9 pm" could be either, so it isn't guessed.
    const readings = ['am', 'pm'].map(half => valid(at(start, startMinutes, half1 || half), at(end, endMinutes, half2 || half))).filter(Boolean)
    return readings.length === 1 ? readings[0] : null
  }
  // Without am or pm, only the 24-hour clock is clear.
  const clock = end > 12 || (m1 && m2 && h1.length === 2 && h2.length === 2)
  return clock && start < 24 && end <= 24 ? valid(at(start, startMinutes), at(end, endMinutes)) : null
}

function time(minutes) {
  const hour = Math.floor(minutes / 60) % 24
  const rest = minutes % 60
  return `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, '0')}` : ''} ${hour < 12 ? 'am' : 'pm'}`
}

/** @param {string} raw @returns {Array<Array<[number, number]>|null>|null} One entry per day. Null means nothing clear. */
function week(raw) {
  /** @type {Array<Array<[number, number]>|undefined>} */
  const found = Array(7).fill(undefined)
  const text = raw.toLowerCase().replace(/[–—−]/g, '-').replace(/\b(?:to|through|thru|until|till)\b/g, '-').replace(/&|\band\b/g, ',')
    .replace(/\b([ap])\.?m\b\.?/g, '$1m').replace(/(\d)([ap])m\b/g, '$1 $2m').replace(/\bnoon\b/g, '12 pm').replace(/\bmidnight\b/g, '12 am')
  for (const line of text.split('\n')) {
    let rest = line.replace(/[^\S\n]+/g, ' ').trim().replace(label, '')
    while (rest) {
      const days = new Set()
      const daily = rest.match(everyDay)
      const first = rest.match(dayStart)
      if (daily) {
        for (let day = 0; day < 7; day++) days.add(day)
        rest = rest.slice(daily[0].length)
      } else if (first) {
        let last = dayIndex(first[1])
        days.add(last)
        rest = rest.slice(first[0].length)
        for (let next = rest.match(dayNext); next; next = rest.match(dayNext)) {
          const day = dayIndex(next[2])
          if (next[1] === '-') for (let step = last; step !== day; step = (step + 1) % 7) days.add(step)
          days.add(day)
          last = day
          rest = rest.slice(next[0].length)
        }
      } else return null
      rest = rest.replace(/^ ?[:-]? ?/, '')
      /** @type {Array<[number, number]>} */
      const open = []
      if (/^closed\b/.test(rest)) rest = rest.slice(6)
      else {
        for (let match = rest.match(timeRange); match; match = rest.match(timeRange)) {
          const range = interval(match)
          if (!range) return null
          open.push(range)
          rest = rest.slice(match[0].length)
          const another = rest.match(/^ ?, ?(?=\d)/)
          if (!another) break
          rest = rest.slice(another[0].length)
        }
        if (!open.length) return null
      }
      for (const day of days) {
        const before = found[day]
        // The same day twice is a break in the day, or two different schedules.
        if (before && (!before.length || !open.length || before.some(([from, to]) => open.some(([a, b]) => a < to && from < b)))) {
          if (JSON.stringify(before) !== JSON.stringify(open)) return null
        } else found[day] = [...before || [], ...open].sort((a, b) => a[0] - b[0])
      }
      const gap = rest.match(/^ ?[,;|.]? ?/)
      rest = rest.slice(gap ? gap[0].length : 0)
    }
  }
  return found.some(Boolean) ? found.map(day => day ?? null) : null
}

/**
 * Monday to Sunday, each with its open times in minutes after midnight. Null for a day nobody mentioned.
 * @param {string} raw
 */
export function readWeek(raw) {
  return raw.length <= 2000 ? week(raw) : null
}

/**
 * Days nobody mentioned are left out, never shown as closed.
 * @param {string} raw
 * @returns {{text: string, sure: boolean}}
 */
export function readHours(raw) {
  const days = raw.length <= 2000 ? week(raw) : null
  if (!days) return { text: raw.trim(), sure: false }
  const range = ([from, to]) => to - from === 1440 ? 'open 24 hours' : `${time(from)}–${time(to)}`
  const texts = days.map(day => day && (day.map(range).join(', ') || 'closed'))
  const lines = []
  for (let first = 0; first < 7; first++) {
    if (!texts[first]) continue
    let last = first
    while (last < 6 && texts[last + 1] === texts[first]) last++
    lines.push(`${DAYS[first]}${last > first ? `–${DAYS[last]}` : ''} ${texts[first]}`)
    first = last
  }
  return { text: lines.join('\n'), sure: true }
}
