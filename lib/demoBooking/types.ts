// Safe for the browser: no server imports here.

export const DEMO_STATUSES = ['requested', 'booked', 'cancelled', 'done', 'no-show'] as const
export type DemoStatus = (typeof DEMO_STATUSES)[number]

export const DEMO_METHODS = ['video', 'phone'] as const
export type DemoMethod = (typeof DEMO_METHODS)[number]

// Months after the demo, or after asking for one.
export const DEMO_RETENTION_MONTHS = 12

// Clock times such as 09:00, in the owner's time zone. 0 is Sunday.
export interface WeeklyHours { day: number; from: string; to: string }
// Calendar dates such as 2027-01-04, including both ends.
export interface DateRange { from: string; to: string }

export interface DemoSettings {
  timeZone: string
  hours: WeeklyHours[]
  lengthMinutes: number
  gapMinutes: number
  noticeHours: number
  daysAhead: number
  blocked: DateRange[]
  method: DemoMethod
  videoLink: string
}

// No hours, so nobody can book until the owner chooses some.
export const DEFAULT_SETTINGS: DemoSettings = {
  timeZone: 'America/New_York', hours: [], lengthMinutes: 30, gapMinutes: 15, noticeHours: 24, daysAhead: 21,
  blocked: [], method: 'video', videoLink: '',
}

// What the person who holds a demo's own link can see. No name, email or phone number.
export interface DemoView {
  status: DemoStatus
  start: string | null
  minutes: number
  method: DemoMethod
  videoLink: string
  // Still to come, so it can be changed or cancelled.
  open: boolean
}

export interface OpenTimes { times: string[]; minutes: number; method: DemoMethod }
export interface BookedDemo { demo: DemoView; emailed: boolean; calendar: string; manageToken: string }

export function howItHappens({ method, videoLink }: Pick<DemoView, 'method' | 'videoLink'>): string {
  switch (method) {
    case 'video': return videoLink ? 'It’s a video call. Use this link to join:' : 'It’s a video call. We’ll email you the link before the demo.'
    case 'phone': return 'It’s a phone call. We’ll call the number you gave us.'
    default: {
      const exhaustive: never = method
      return exhaustive
    }
  }
}
