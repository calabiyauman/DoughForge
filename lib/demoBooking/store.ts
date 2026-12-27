import type { Db } from 'mongodb'
import { requestKey } from '@/lib/admin/invites'
import { isDuplicate } from '@/lib/earlyAccess/limits'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { demoSettings } from './settings'
import { openTimes, overlaps } from './times'
import type { Visitor } from './tokens'
import { DEMO_RETENTION_MONTHS, type DemoMethod, type DemoSettings, type DemoStatus } from './types'

export type EmailState = 'sent' | 'failed' | 'unknown' | 'off'

export interface Demo extends Visitor {
  _id: string
  // A scrambled form of the email, to match people with the early access list.
  person: string
  status: DemoStatus
  start: Date | null
  end: Date | null
  // As it was when this was booked. Changing the settings later doesn't change it.
  method: DemoMethod
  videoLink: string
  phone: string
  timeZone: string
  note: string
  // The order in which times were taken. See takeTime below. Missing until a demo has a time.
  turn?: number
  // Goes up with each change of time and when cancelled, so emails and calendars can tell them apart.
  revision: number
  // How the latest emails went. Null until one has been tried.
  visitorEmail: EmailState | null
  ownerEmail: EmailState | null
  createdAt: Date
  updatedAt: Date
  expiresAt: Date
}
export type BookedTime = Demo & { start: Date; end: Date }
type Details = Pick<Demo, 'phone' | 'timeZone'>

const MINUTE = 60_000
const MAX_UPCOMING_EACH = 2
const TRIES = 10

const confirmed = { writeConcern: { w: 'majority' } } as const

// The same words for too many demos and too many tries, so it isn't proof that someone
// else's email has a demo booked.
export const notNow = () => new WorkspaceError(429, 'too_many_requests', 'We can’t book another demo online for this email right now. Nothing was booked. Email us and we’ll find a time.')
const timeTaken = () => new WorkspaceError(409, 'time_taken', 'That time isn’t open anymore. Please choose another.')
const gone = () => new WorkspaceNotFoundError('That demo has changed or no longer exists. Reload the page to check.')

let ready: Promise<unknown> | undefined

// Without the unique index two people could book one time, so nothing is booked until it's there.
export async function demoDb(): Promise<Db> {
  const db = await getMongoDb()
  ready ??= ensureDemoIndexes(db).catch(error => {
    ready = undefined
    throw error
  })
  await ready
  return db
}

export async function ensureDemoIndexes(db: Db) {
  const demos = db.collection('demos')
  await Promise.all([
    demos.createIndex({ turn: 1 }, { unique: true, partialFilterExpression: { turn: { $type: 'number' } } }),
    demos.createIndex({ status: 1, end: 1 }),
    demos.createIndex({ person: 1 }),
    demos.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ])
}

function keepUntil(from: Date): Date {
  const until = new Date(from)
  until.setUTCMonth(until.getUTCMonth() + DEMO_RETENTION_MONTHS)
  return until
}

const timed = (start: Date, minutes: number) => ({ start, end: new Date(start.getTime() + minutes * MINUTE), expiresAt: keepUntil(start) })
const howNow = ({ method, videoLink }: DemoSettings) => ({ method, videoLink: method === 'video' ? videoLink : '' })
const isOpen = (settings: DemoSettings, busy: BookedTime[], start: Date, now: Date) =>
  openTimes(settings, busy, now).some(time => time.getTime() === start.getTime())

export type DemoStore = ReturnType<typeof demoStore>

export function demoStore(db: Db, now = () => new Date()) {
  const demos = db.collection<Demo>('demos')
  const upcoming = async () => await demos.find({ status: 'booked', end: { $gt: now() } }).toArray() as BookedTime[]
  const latestTurn = async () => (await demos.find({ turn: { $gt: 0 } }).sort({ turn: -1 }).limit(1).toArray())[0]

  // The only way a time is taken. Everyone reads the latest turn, then the times already taken,
  // then saves with the next turn. Turns are unique in the database, so if anyone took a time in
  // between, this save fails and starts again with their demo in view. A unique start time would
  // miss demos that only partly overlap.
  async function takeTime<T>(save: (turn: number, busy: BookedTime[]) => Promise<T>): Promise<T> {
    for (let tries = 0; tries < TRIES; tries++) {
      const last = await latestTurn()
      const busy = await upcoming()
      try {
        return await save((last?.turn ?? 0) + 1, busy)
      } catch (error) {
        if (!isDuplicate(error)) throw error
      }
    }
    throw new WorkspaceError(503, 'busy', 'A lot of people are booking right now. Nothing was booked. Please try again.')
  }

  function newDemo(id: string, { email, name, bakeryName }: Visitor, settings: DemoSettings, details: Details): Demo {
    const at = now()
    return {
      _id: id, person: requestKey(email), email, name, bakeryName, status: 'requested', start: null, end: null,
      ...howNow(settings), ...details, note: '', revision: 0, visitorEmail: null, ownerEmail: null,
      createdAt: at, updatedAt: at, expiresAt: keepUntil(at),
    }
  }

  // Only if nobody else has changed it since it was read.
  async function change(demo: Demo, fields: Partial<Demo>): Promise<Demo> {
    const changed = await demos.findOneAndUpdate(
      { _id: demo._id, status: demo.status, revision: demo.revision },
      { $set: { ...fields, updatedAt: now() } },
      { returnDocument: 'after', ...confirmed }
    )
    if (!changed) throw gone()
    return changed
  }
  const next = (demo: Demo) => ({ revision: demo.revision + 1, visitorEmail: null, ownerEmail: null })

  return {
    find: (id: string): Promise<Demo | null> => demos.findOne({ _id: id }),
    async openTimes(settings: DemoSettings, except = ''): Promise<Date[]> {
      return openTimes(settings, (await upcoming()).filter(({ _id }) => _id !== except), now())
    },

    // Sending the same form twice gives back the demo it already made.
    async book(id: string, visitor: Visitor, start: Date, details: Details): Promise<BookedTime> {
      const settings = await demoSettings(db)
      return takeTime(async (turn, busy) => {
        const earlier = await demos.findOne({ _id: id })
        if (earlier?.status === 'booked' && earlier.start?.getTime() === start.getTime()) return earlier as BookedTime
        if (earlier && earlier.status !== 'requested') {
          throw new WorkspaceError(409, 'already_used', 'You’ve already booked a demo from here. To change it, use the link you got when you booked.')
        }
        const demo = newDemo(id, visitor, settings, details)
        if (busy.filter(({ person }) => person === demo.person).length >= MAX_UPCOMING_EACH) throw notNow()
        if (!isOpen(settings, busy, start, now())) throw timeTaken()
        const booked = { ...timed(start, settings.lengthMinutes), status: 'booked' as const, turn }
        // They asked for a demo first, then chose a time.
        if (earlier) return await change(earlier, { ...howNow(settings), ...details, ...booked, ...next(earlier) }) as BookedTime
        const added = { ...demo, ...booked }
        await demos.insertOne(added, confirmed)
        return added
      })
    },

    // Null when this person is already waiting for a time, so asking twice adds nothing.
    async request(id: string, visitor: Visitor, details: Details): Promise<Demo | null> {
      const demo = newDemo(id, visitor, await demoSettings(db), details)
      if (await demos.findOne({ $or: [{ _id: id }, { person: demo.person, status: 'requested' }] })) return null
      try {
        await demos.insertOne(demo, confirmed)
        return demo
      } catch (error) {
        if (isDuplicate(error)) return null
        throw error
      }
    },

    // For the visitor: only their own upcoming demo, and only to a time that's open.
    async move(id: string, start: Date): Promise<BookedTime> {
      const settings = await demoSettings(db)
      return takeTime(async (turn, busy) => {
        const demo = busy.find(({ _id }) => _id === id)
        if (!demo || demo.start <= now()) throw gone()
        if (demo.start.getTime() === start.getTime()) return demo
        if (!isOpen(settings, busy.filter(other => other !== demo), start, now())) throw timeTaken()
        return await change(demo, { ...timed(start, settings.lengthMinutes), ...next(demo), turn }) as BookedTime
      })
    },
    // For the owner: any later time that doesn't overlap another demo, whatever the hours say.
    // Also gives a time to someone who asked for one.
    async setTime(id: string, start: Date): Promise<BookedTime> {
      const settings = await demoSettings(db)
      if (start <= now()) throw new WorkspaceValidationError(['Choose a time that hasn’t passed.'])
      return takeTime(async (turn, busy) => {
        const demo = await demos.findOne({ _id: id })
        if (demo?.status !== 'booked' && demo?.status !== 'requested') throw gone()
        const time = timed(start, settings.lengthMinutes)
        if (overlaps(time.start.getTime(), time.end.getTime(), busy.filter(({ _id }) => _id !== id))) {
          throw new WorkspaceValidationError(['That overlaps another demo. Nothing was changed.'])
        }
        // Someone who asked before the settings were filled in gets the current link.
        const how = demo.status === 'requested' ? howNow(settings) : {}
        return await change(demo, { ...time, ...how, ...next(demo), turn, status: 'booked' }) as BookedTime
      })
    },

    async cancel(id: string, by: 'visitor' | 'owner'): Promise<Demo> {
      const demo = await demos.findOne({ _id: id })
      const upcomingDemo = demo?.status === 'booked' && !!demo.start && demo.start > now()
      if (!demo || !(upcomingDemo || (by === 'owner' && demo.status === 'requested'))) throw gone()
      return change(demo, { status: 'cancelled', ...next(demo) })
    },
    async finish(id: string, status: 'done' | 'no-show'): Promise<void> {
      const demo = await demos.findOne({ _id: id })
      if (!demo?.start || demo.start > now() || demo.status === 'cancelled') throw gone()
      await change(demo, { status })
    },
    async setNote(id: string, note: string): Promise<void> {
      if (!(await demos.updateOne({ _id: id }, { $set: { note } })).matchedCount) throw gone()
    },
    async saveEmails({ _id, revision }: Demo, emails: Pick<Demo, 'visitorEmail' | 'ownerEmail'>): Promise<void> {
      await demos.updateOne({ _id, revision }, { $set: emails })
    },

    async list(): Promise<Demo[]> {
      return demos.find({ expiresAt: { $gt: now() }, email: { $ne: '' } }).sort({ createdAt: -1 }).toArray()
    },
    // For when someone is removed from the list. A demo still to come has to be cancelled first,
    // so they're told about it.
    async forget(email: string): Promise<void> {
      const person = requestKey(email)
      if ((await upcoming()).some(demo => demo.person === person)) {
        throw new WorkspaceValidationError(['This person has a demo coming up. Cancel it under Demos first, so they’re told. Nothing was deleted.'])
      }
      // The demo with the latest turn is emptied instead, so turns never go backwards.
      const last = await latestTurn()
      if (last?.person === person) {
        await demos.updateOne({ _id: last._id }, { $set: { person: '', email: '', name: '', bakeryName: '', phone: '', note: '', videoLink: '' } })
      }
      await demos.deleteMany({ person })
    },
  }
}
