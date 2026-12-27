import { pageNumber, Pager, showTime, Tag } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { bakeryNames, people } from '@/lib/admin/accounts'
import { actionLabel, AUDIT_MONTHS, AUDIT_PAGE, auditLog, type AuditRow } from '@/lib/admin/audit'
import { adminDb } from '@/lib/admin/database'
import { inviteStore } from '@/lib/admin/invites'
import { rolloutPeople } from '@/lib/admin/rollout'
import { getAuth } from '@/lib/auth'
import { demoStore } from '@/lib/demoBooking/store'
import { earlyAccessStore } from '@/lib/earlyAccess/store'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Admin log')

function outcomeTag(outcome: AuditRow['outcome']) {
  switch (outcome) {
    case 'done': return null
    case 'failed': return <Tag stopped>Didn’t finish</Tag>
    case 'unknown': return <Tag stopped>Not confirmed</Tag>
    default: {
      const exhaustive: never = outcome
      return exhaustive
    }
  }
}

export default async function AuditPage({ searchParams }: { searchParams: { page?: string } }) {
  await requireSiteOwner()
  const page = pageNumber(searchParams.page)
  const [db, auth] = await Promise.all([adminDb(), getAuth()])
  const { rows, total } = await auditLog(db, page)
  const ids = (type: AuditRow['targetType']) => rows.filter(({ targetType }) => targetType === type).map(({ targetId }) => targetId)
  const [accounts, bakeries, requests, demos] = await Promise.all([
    people(auth, [...rows.map(({ actorId }) => actorId), ...ids('account')]),
    bakeryNames(db, ids('bakery')),
    ids('request').length ? earlyAccessStore().then(store => rolloutPeople(store, inviteStore(db))) : [],
    ids('demo').length ? demoStore(db).list() : [],
  ])
  const requestNames = new Map(requests.map(({ key, name, bakeryName, email }) => [key, bakeryName || name || email]))
  const demoNames = new Map(demos.map(({ _id, name, bakeryName, email }) => [_id, bakeryName || name || email]))

  function targetName({ targetType, targetId }: AuditRow): string {
    switch (targetType) {
      case 'account': return accounts.get(targetId)?.email ?? `Deleted account ${targetId}`
      case 'bakery': return bakeries.get(targetId) ?? `Deleted bakery ${targetId}`
      case 'request': return requestNames.get(targetId) ?? 'Deleted request or invite'
      case 'list': return 'Early-access list'
      case 'demo': return targetId === 'settings' ? 'Demo hours and settings' : demoNames.get(targetId) ?? 'Deleted demo'
      default: {
        const exhaustive: never = targetType
        return exhaustive
      }
    }
  }

  return (
    <>
      <h1>Admin log</h1>
      <p>Every change made from these pages, newest first. It can’t be edited here. Entries are kept for {AUDIT_MONTHS} months.</p>
      {rows.length === 0 ? <p className="card">No changes yet.</p> : (
        <ul className={styles.list}>
          {rows.map(row => (
            <li key={row.id} className="card">
              <h2>{actionLabel(row.action)} {outcomeTag(row.outcome)}</h2>
              <p><strong>{targetName(row)}</strong>{row.detail ? ` · ${row.detail}` : ''}</p>
              {row.reason ? <p>Reason: {row.reason}</p> : null}
              <p><small>{showTime(row.at)} · {accounts.get(row.actorId)?.email ?? `Deleted account ${row.actorId}`}</small></p>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} size={AUDIT_PAGE} total={total} />
    </>
  )
}
