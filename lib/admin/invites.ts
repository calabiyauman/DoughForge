import { createHash, randomBytes } from 'node:crypto'
import type { Db } from 'mongodb'
import { RETENTION_MONTHS } from '@/lib/earlyAccess/types'
import { normalizeEmail } from '@/lib/earlyAccess/validation'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { isInviteToken } from './inviteLink'

type Env = Record<string, string | undefined>

export const INVITE_DAYS = 14
export const ROLLOUT_STATUSES = ['new', 'invited', 'joined', 'declined'] as const
export type RolloutStatus = (typeof ROLLOUT_STATUSES)[number]

// Off unless it says exactly true, so sign-up stays as it is today.
export function isInviteOnly(env: Env = process.env): boolean {
  return env.SIGNUP_INVITE_ONLY?.trim().toLowerCase() === 'true'
}

// Stands in for the email address, so rollout records hold no contact details.
export function requestKey(email: string): string {
  return createHash('sha256').update(`early-access:${normalizeEmail(email)}`).digest('hex')
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export type Invitee = { name: string; email: string; bakeryName: string }
// Someone the owner invited who hadn't asked for early access. Kept as long as a request would be.
type InvitedPerson = Invitee & { _id: string; createdAt: Date; expiresAt: Date }

// A missing row means "new". Expires with the request or invited person it describes.
type RolloutRow = { _id: string; status: Exclude<RolloutStatus, 'new'>; updatedAt: Date; expiresAt: Date }
type Invite = {
  // SHA-256 of the token in the link. The token itself is never stored.
  _id: string
  requestKey: string
  createdAt: Date
  expiresAt: Date
  // The one email allowed to finish signing up with it, once someone has tried.
  claimedBy: string | null
  userId: string | null
  deleteAt: Date
}

export interface RolloutState {
  status: RolloutStatus
  updatedAt: Date | null
  linkExpiresAt: Date | null
}

export type InviteStore = ReturnType<typeof inviteStore>

export function inviteStore(db: Db, now = () => new Date()) {
  const rollout = db.collection<RolloutRow>('earlyAccessRollout')
  const invites = db.collection<Invite>('signupInvites')
  const people = db.collection<InvitedPerson>('invitedPeople')
  // Early-access requests, keyed by email. Only newer ones carry their request key.
  const requests = db.collection<{ _id: string; name?: string; bakeryName?: string; person?: string; expiresAt: Date }>('earlyAccessRequests')

  // What this person told us before they were invited.
  async function invitee(key: string): Promise<Invitee | null> {
    const live = { expiresAt: { $gt: now() } }
    let asked = await requests.findOne({ person: key, ...live })
    if (!asked) {
      const older = await requests.find({ person: { $exists: false }, ...live }).toArray()
      asked = older.find(({ _id }) => requestKey(_id) === key) ?? null
    }
    if (asked) return { name: asked.name ?? '', email: asked._id, bakeryName: asked.bakeryName ?? '' }
    const invited = await people.findOne({ _id: key, ...live })
    return invited && { name: invited.name ?? '', email: invited.email, bakeryName: invited.bakeryName ?? '' }
  }

  const revokeUnused = (key: string) => invites.deleteMany({ requestKey: key, userId: null })
  const setStatus = (key: string, status: RolloutRow['status'], expiresAt: Date) =>
    rollout.updateOne({ _id: key }, { $set: { status, updatedAt: now(), expiresAt } }, { upsert: true })
  async function refuseIfJoined(key: string) {
    if ((await rollout.findOne({ _id: key }))?.status === 'joined') throw new WorkspaceValidationError(['This person has already joined.'])
  }

  // Returns the token once. A new link replaces any earlier one that wasn't used.
  async function create(key: string, keepUntil: Date): Promise<{ token: string; expiresAt: Date }> {
    await refuseIfJoined(key)
    const token = randomBytes(32).toString('base64url')
    const createdAt = now()
    const expiresAt = new Date(createdAt.getTime() + INVITE_DAYS * 86_400_000)
    const deleteAt = new Date(Math.max(expiresAt.getTime(), keepUntil.getTime()))
    await revokeUnused(key)
    await invites.insertOne({ _id: tokenHash(token), requestKey: key, createdAt, expiresAt, claimedBy: null, userId: null, deleteAt })
    await setStatus(key, 'invited', deleteAt)
    return { token, expiresAt }
  }
  // For when a request or invited person is deleted. Their unused link stops working too.
  async function forget(keys: string[]) {
    if (!keys.length) return
    await invites.deleteMany({ requestKey: { $in: keys } })
    await rollout.deleteMany({ _id: { $in: keys } })
  }

  return {
    create,
    forget,
    async people(): Promise<(Invitee & { key: string; createdAt: Date; expiresAt: Date })[]> {
      return (await people.find({ expiresAt: { $gt: now() } }).toArray()).map(({ _id, ...person }) => ({ key: _id, ...person }))
    },
    // The person is saved before the link, so the link is never mistaken for a leftover.
    async invite(person: Invitee) {
      const key = requestKey(person.email)
      await refuseIfJoined(key)
      const createdAt = now()
      const expiresAt = new Date(createdAt)
      expiresAt.setUTCMonth(expiresAt.getUTCMonth() + RETENTION_MONTHS)
      await people.updateOne({ _id: key }, { $set: { ...person, createdAt, expiresAt } }, { upsert: true })
      return create(key, expiresAt)
    },
    // For people who have since asked for early access. Their request takes over, link and all.
    async dropPeople(keys: string[]) {
      if (keys.length) await people.deleteMany({ _id: { $in: keys } })
    },
    async remove(key: string) {
      await forget([key])
      await people.deleteOne({ _id: key })
    },
    async states(keys: string[]): Promise<Map<string, RolloutState>> {
      if (!keys.length) return new Map()
      const [rows, links] = await Promise.all([
        rollout.find({ _id: { $in: keys } }).toArray(),
        invites.find({ requestKey: { $in: keys }, userId: null }).toArray(),
      ])
      return new Map(rows.map(({ _id, status, updatedAt }) => [_id, {
        status, updatedAt, linkExpiresAt: links.find(link => link.requestKey === _id)?.expiresAt ?? null,
      }]))
    },

    async decline(key: string, keepUntil: Date) {
      await refuseIfJoined(key)
      await revokeUnused(key)
      await setStatus(key, 'declined', keepUntil)
    },
    async reopen(key: string) {
      await refuseIfJoined(key)
      await revokeUnused(key)
      await rollout.deleteOne({ _id: key })
    },
    async knownKeys(): Promise<string[]> {
      return (await rollout.find({}).toArray()).map(({ _id }) => _id)
    },

    // Looks without using the link up, so someone whose email turns out to be registered can
    // still use it for another one.
    async isUsable(token: unknown, email: string): Promise<boolean> {
      if (!isInviteToken(token)) return false
      return await invites.findOne({ _id: tokenHash(token), userId: null, expiresAt: { $gt: now() }, claimedBy: { $in: [null, requestKey(email)] } }) !== null
    },

    // For filling in the sign-up form. Holding a working link is what allows this.
    async inviteeFor(token: unknown): Promise<Invitee | null> {
      if (!isInviteToken(token)) return null
      const invite = await invites.findOne({ _id: tokenHash(token), userId: null, expiresAt: { $gt: now() } })
      return invite && invitee(invite.requestKey)
    },
    // The details of the invite this account was created with.
    async joinedAs(userId: string): Promise<Invitee | null> {
      if (!userId) return null
      const invite = await invites.findOne({ userId })
      return invite && invitee(invite.requestKey)
    },

    // One step in the database, so two people can't both use a link. If creating the
    // account then fails, the same email can try the link again.
    async claim(token: unknown, email: string): Promise<boolean> {
      if (!isInviteToken(token)) return false
      const by = requestKey(email)
      const claimed = await invites.findOneAndUpdate(
        { _id: tokenHash(token), userId: null, expiresAt: { $gt: now() }, claimedBy: { $in: [null, by] } },
        { $set: { claimedBy: by } },
        { returnDocument: 'after' }
      )
      return claimed !== null
    },
    async join(token: unknown, email: string, userId: string): Promise<void> {
      if (!isInviteToken(token)) return
      const used = await invites.findOneAndUpdate(
        { _id: tokenHash(token), userId: null, claimedBy: requestKey(email) }, { $set: { userId } }, { returnDocument: 'after' }
      )
      if (used) await rollout.updateOne({ _id: used.requestKey }, { $set: { status: 'joined', updatedAt: now() } })
    },
  }
}
