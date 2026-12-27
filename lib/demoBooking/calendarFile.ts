import type { BookedTime } from './store'
import { howItHappens } from './types'

const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, '')
const escapeText = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

// Calendar lines hold 75 bytes at most. Longer ones continue on the next line after a space.
function fold(line: string): string {
  const parts: string[] = []
  let part = ''
  for (const character of line) {
    if (Buffer.byteLength(part + character) > 74) {
      parts.push(part)
      part = ''
    }
    part += character
  }
  return [...parts, part].join('\r\n ')
}

// Times are in UTC, so every calendar shows them in its own time zone. The ID stays the same when
// a demo moves and the sequence goes up, so opening the new file updates the old entry.
export function demoCalendar(demo: BookedTime): string {
  const { _id, start, end, revision, updatedAt, videoLink } = demo
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DoughForge//Demo//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:demo-${_id}@doughforge.com`,
    `SEQUENCE:${revision}`,
    `DTSTAMP:${stamp(updatedAt)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    'SUMMARY:DoughForge demo',
    `DESCRIPTION:${escapeText([howItHappens(demo), videoLink].filter(Boolean).join(' '))}`,
    ...(videoLink ? [`LOCATION:${escapeText(videoLink)}`] : []),
    'STATUS:CONFIRMED',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n')
}
