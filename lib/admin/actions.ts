import type { Db } from 'mongodb'
import { demoAdminAction } from '@/lib/demoBooking/admin'
import { demoStore } from '@/lib/demoBooking/store'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'
import type { EarlyAccessStore } from '@/lib/earlyAccess/types'
import { normalizeEmail } from '@/lib/earlyAccess/validation'
import { sendWelcome } from '@/lib/earlyAccess/welcome'
import { isEmailAddress } from '@/lib/orderEmail/config'
import type { SiteSender } from '@/lib/siteEmail'
import { WorkspaceError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { siteOwner } from './access'
import { refuseOwnerSuspension, requireAccount, signOutEverywhere, suspendAccount } from './accounts'
import { ADMIN_ACTIONS, audited, type AdminActionName, type TargetType } from './audit'
import { addNote, deleteNote, requireBakery } from './bakeries'
import { MAX_BUDGET_USD, setBakeryBudget } from './budget'
import { inviteLink } from './inviteLink'
import { inviteStore, requestKey, type Invitee } from './invites'
import { confirmPassword, type Auth } from './password'
import { ADMIN_HEADERS, isSameOrigin, plainNotFound, readSmallJson } from './request'
import { rolloutPeople } from './rollout'
import { setAccountSuspended, setBakerySuspended } from './suspension'

export { plainNotFound } from './request'

type Env = Record<string, string | undefined>
export type AdminResult = { message: string; link?: string; signedOut?: boolean }

function text(body: Record<string, unknown>, field: string, label: string, min: number, max: number): string {
  const value = typeof body[field] === 'string' ? body[field].trim() : ''
  if (value.length < min) throw new WorkspaceValidationError([`${label} is needed.`])
  if (value.length > max) throw new WorkspaceValidationError([`${label} must be ${max} characters or fewer.`])
  return value
}

function parseInvitee(body: Record<string, unknown>): Invitee {
  const name = text(body, 'name', 'Their name', 1, 80)
  const bakeryName = text(body, 'bakeryName', 'A bakery name', 1, 120)
  const email = normalizeEmail(body.email)
  if (!isEmailAddress(email)) throw new WorkspaceValidationError(['Enter an email address, such as name@example.com.'])
  return { name, bakeryName, email }
}

function parseBudget(value: unknown): number | null {
  if (value === null) return null
  if (typeof value === 'number' && value >= 0 && value <= MAX_BUDGET_USD && Number.isInteger(Math.round(value * 1e6) / 1e4)) return value
  throw new WorkspaceValidationError([`Enter a monthly budget from $0 to $${MAX_BUDGET_USD.toLocaleString('en-US')}, or leave it blank for the standard one.`])
}

function targetTypeOf(action: AdminActionName): TargetType {
  switch (action) {
    case 'suspend-account': case 'reactivate-account': case 'sign-out-account': return 'account'
    case 'suspend-bakery': case 'reactivate-bakery': case 'set-bakery-budget': case 'add-bakery-note': case 'delete-bakery-note': return 'bakery'
    case 'invite-person': case 'remove-invite': case 'create-invite': case 'decline-request': case 'reopen-request':
    case 'delete-request': case 'stop-marketing': case 'send-welcome': return 'request'
    case 'export-marketing-list': return 'list'
    case 'save-demo-settings': case 'set-demo-time': case 'cancel-demo': case 'finish-demo': case 'note-demo': return 'demo'
    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}

export function adminActions({ actor, auth, db, earlyAccess, env = process.env, emails }: {
  actor: () => Promise<WorkspaceActor | null>
  auth: () => Promise<Auth>
  db: () => Promise<Db>
  earlyAccess: () => Promise<EarlyAccessStore>
  env?: Env
  emails?: SiteSender
}) {
  async function run(request: Request, owner: WorkspaceActor): Promise<AdminResult> {
    const input = await readSmallJson(request, 16_384)
    const body = input && typeof input === 'object' ? input as Record<string, unknown> : {}
    const action = ADMIN_ACTIONS.find(name => name === body.action)
    if (!action) throw new WorkspaceValidationError(['Choose something to do.'])
    // The log holds IDs only, so someone being invited is recorded by a hash of their email.
    const invitee = action === 'invite-person' ? parseInvitee(body) : null
    const targetId = invitee ? requestKey(invitee.email) : text(body, 'target', 'A target', 1, 100)
    const [store, signIn] = await Promise.all([db(), auth()])

    const record = <T>(change: () => Promise<T>, reason = '', detail = '') =>
      audited(store, { actorId: owner.userId, action, targetType: targetTypeOf(action), targetId, reason, detail }, change)
    const askReason = () => text(body, 'reason', 'A reason', 3, 500)
    // Changes to who can get in need a reason and the owner's password again.
    const confirmed = async <T>(change: () => Promise<T>) => {
      const reason = askReason()
      const password = typeof body.password === 'string' ? body.password : ''
      if (!password || password.length > 128) throw new WorkspaceValidationError(['Enter your password.'])
      await confirmPassword(signIn, store, owner.userId, request.headers, password)
      return record(change, reason)
    }

    switch (action) {
      case 'suspend-account': {
        refuseOwnerSuspension(owner.userId, targetId, env)
        await requireAccount(signIn, targetId)
        await confirmed(() => suspendAccount(signIn, store, targetId))
        return { message: 'Suspended. They’re signed out everywhere and can’t sign back in.' }
      }
      case 'reactivate-account': {
        await requireAccount(signIn, targetId)
        await confirmed(() => setAccountSuspended(store, targetId, false))
        return { message: 'Reactivated. They can sign in again.' }
      }
      case 'sign-out-account': {
        await requireAccount(signIn, targetId)
        await confirmed(() => signOutEverywhere(signIn, targetId))
        return { message: 'Signed out everywhere. They can sign back in with their password.', signedOut: targetId === owner.userId }
      }
      case 'suspend-bakery': {
        await requireBakery(store, targetId)
        await confirmed(() => setBakerySuspended(store, targetId, true))
        return { message: 'Suspended. Its workspace, shop and website are closed. Nothing was deleted.' }
      }
      case 'reactivate-bakery': {
        await requireBakery(store, targetId)
        await confirmed(() => setBakerySuspended(store, targetId, false))
        return { message: 'Reactivated. Its shop and website are back to the bakery’s own settings.' }
      }
      case 'set-bakery-budget': {
        await requireBakery(store, targetId)
        const budget = parseBudget(body.budgetUsd)
        await record(() => setBakeryBudget(store, targetId, budget), askReason(), budget === null ? 'Standard budget' : `$${budget} a month`)
        return { message: 'Budget saved.' }
      }
      case 'add-bakery-note': {
        await requireBakery(store, targetId)
        const note = text(body, 'note', 'A note', 1, 2_000)
        await record(() => addNote(store, targetId, note))
        return { message: 'Note saved.' }
      }
      case 'delete-bakery-note': {
        const noteId = text(body, 'noteId', 'A note', 1, 100)
        await record(() => deleteNote(store, targetId, noteId))
        return { message: 'Note deleted.' }
      }
      case 'invite-person': case 'remove-invite': case 'create-invite': case 'decline-request': case 'reopen-request': case 'delete-request': case 'stop-marketing': case 'send-welcome': {
        const invites = inviteStore(store)
        const list = await earlyAccess()
        const found = (await rolloutPeople(list, invites)).find(({ key }) => key === targetId)
        const showLink = ({ token }: { token: string }): AdminResult => {
          const origin = new URL(env.BETTER_AUTH_URL?.trim() || request.headers.get('origin') || request.url).origin
          return { message: 'Copy this link now. It won’t be shown again.', link: inviteLink(origin, token) }
        }
        const refuseIfRegistered = async (email: string) => {
          if (await (await signIn.$context).internalAdapter.findUserByEmail(email)) {
            throw new WorkspaceValidationError(['That email already has an account, so they can sign in without an invite.'])
          }
        }
        if (invitee) {
          await refuseIfRegistered(invitee.email)
          // Someone who asked for early access keeps their request, and the link goes with it.
          return showLink(await record(() => found && !found.direct ? invites.create(targetId, found.expiresAt) : invites.invite(invitee)))
        }
        if (!found) throw new WorkspaceNotFoundError('That request or invite no longer exists.')
        switch (action) {
          case 'invite-person': throw new WorkspaceValidationError(['Enter who to invite.'])
          case 'create-invite':
            await refuseIfRegistered(found.email)
            return showLink(await record(() => invites.create(targetId, found.expiresAt)))
          case 'remove-invite':
            if (!found.direct) throw new WorkspaceValidationError(['This person asked for early access. Delete their request on the early-access page.'])
            await record(() => invites.remove(targetId))
            return { message: 'Removed. Any unused invite link has stopped working.' }
          case 'decline-request':
            await record(() => invites.decline(targetId, found.expiresAt))
            return { message: 'Declined. Any unused invite link has stopped working. No email was sent.' }
          case 'reopen-request':
            await record(() => invites.reopen(targetId))
            return { message: 'Set back to new. Any unused invite link has stopped working.' }
          case 'delete-request':
            if (found.direct) throw new WorkspaceValidationError(['This person was invited by you. Remove the invite under Rollout & invites.'])
            await record(async () => {
              await demoStore(store).forget(found.email)
              await invites.forget([targetId])
              await list.remove(found.email)
            })
            return { message: `Deleted ${found.email}.` }
          case 'stop-marketing':
            await record(() => list.unsubscribe(targetId))
            return { message: `${found.email} won’t be in the marketing download.` }
          case 'send-welcome': {
            if (found.direct) throw new WorkspaceValidationError(['This person was invited by you and isn’t on the early access list.'])
            const state = await record(async () => {
              const result = await sendWelcome(found.email, { env, contact: EARLY_ACCESS_CONTACT, store: list, visitor: null, sender: emails })
              // Thrown inside the record, so the log says it failed.
              if (result === 'off') throw new WorkspaceError(503, 'email_off', 'Not sent. Email isn’t set up or is switched off.')
              if (result === 'failed') throw new WorkspaceError(502, 'not_sent', 'Not sent. The email service refused it.')
              if (result === null) throw new WorkspaceNotFoundError('That request no longer exists.')
              return result
            })
            return { message: state === 'sent' ? `Sent to ${found.email}.` : 'We couldn’t confirm that it was sent. It may still arrive.' }
          }
          default: {
            const exhaustive: never = action
            return exhaustive
          }
        }
      }
      case 'export-marketing-list': throw new WorkspaceValidationError(['Download the list from the early-access page.'])
      case 'save-demo-settings': case 'set-demo-time': case 'cancel-demo': case 'finish-demo': case 'note-demo':
        return demoAdminAction(action, targetId, body, { db: store, env, record, sender: emails })
      default: {
        const exhaustive: never = action
        return exhaustive
      }
    }
  }

  return async (request: Request): Promise<Response> => {
    try {
      // Checked first, so nobody else learns that this address does anything.
      const owner = await siteOwner(actor, env)
      if (!owner) return plainNotFound()
      if (!isSameOrigin(request)) throw new WorkspaceForbiddenError('Use the DoughForge admin pages for this.')
      return Response.json(await run(request, owner), { headers: ADMIN_HEADERS })
    } catch (error) {
      const response = workspaceErrorResponse(error)
      for (const [name, value] of Object.entries(ADMIN_HEADERS)) response.headers.set(name, value)
      return response
    }
  }
}
