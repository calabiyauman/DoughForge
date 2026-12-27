import { showDate, showNumber, Tag } from '@/components/admin/parts'
import { InviteForm, RolloutActions } from '@/components/admin/RolloutActions'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { adminDb } from '@/lib/admin/database'
import { INVITE_DAYS, inviteStore, isInviteOnly, type RolloutState } from '@/lib/admin/invites'
import { countByStatus, tidyRollout, rolloutRequests } from '@/lib/admin/rollout'
import { earlyAccessStore } from '@/lib/earlyAccess/store'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Rollout and invites')

function statusLabel({ status, linkExpiresAt }: RolloutState): string {
  switch (status) {
    case 'new': return 'New'
    case 'invited': return linkExpiresAt && linkExpiresAt > new Date() ? 'Invited' : 'Invite expired'
    case 'joined': return 'Joined'
    case 'declined': return 'Declined'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export default async function RolloutPage() {
  await requireSiteOwner()
  const earlyAccess = await earlyAccessStore()
  const invites = inviteStore(await adminDb())
  await tidyRollout(earlyAccess, invites)
  const requests = await rolloutRequests(earlyAccess, invites)
  const counts = countByStatus(requests)
  return (
    <>
      <h1>Rollout and invites</h1>
      <p>
        Create a link and send it yourself. DoughForge doesn’t email anyone. Each link makes one account and works for {INVITE_DAYS} days.
        It isn’t tied to an email address, so anyone who has the link can use it.
      </p>
      <p className="card">
        {isInviteOnly()
          ? 'Sign-up is invite-only. Nobody can create an account without one of these links.'
          : 'Sign-up is open to everyone, with or without a link. To require one, set SIGNUP_INVITE_ONLY to true and redeploy.'}
      </p>
      <InviteForm />
      <p>{showNumber(counts.new)} new · {showNumber(counts.invited)} invited · {showNumber(counts.joined)} joined · {showNumber(counts.declined)} declined</p>
      {requests.length === 0 ? <p className="card">Nobody yet. People appear here when you invite them or they ask for early access.</p> : (
        <ul className={styles.list}>
          {requests.map(({ key, name, email, bakeryName, createdAt, direct, ...state }) => (
            <li key={key} className="card">
              <h2>{bakeryName || name || email} <Tag stopped={state.status === 'declined'}>{statusLabel(state)}</Tag></h2>
              <p>
                {name ? `${name} · ` : ''}{email} · {direct ? 'Invited by you' : 'Asked'} {showDate(createdAt)}
                {state.status === 'invited' && state.linkExpiresAt ? ` · Link ${state.linkExpiresAt > new Date() ? 'works until' : 'expired'} ${showDate(state.linkExpiresAt)}` : ''}
                {state.status === 'joined' && state.updatedAt ? ` · Joined ${showDate(state.updatedAt)}` : ''}
              </p>
              <RolloutActions requestKey={key} bakeryName={bakeryName || name || email} status={state.status} direct={direct} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
