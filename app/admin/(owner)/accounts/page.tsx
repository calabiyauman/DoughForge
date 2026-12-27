import { ConfirmAction } from '@/components/admin/ConfirmAction'
import { pageNumber, Pager, Search, searchText, showDate, showNumber, Tag } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { listAccounts, PAGE_SIZE } from '@/lib/admin/accounts'
import { adminDb } from '@/lib/admin/database'
import { getAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Accounts')

export default async function AccountsPage({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  const owner = await requireSiteOwner()
  const search = searchText(searchParams.q)
  const page = pageNumber(searchParams.page)
  const { rows, total } = await listAccounts(await getAuth(), await adminDb(), search, page)
  return (
    <>
      <h1>Accounts</h1>
      <p>Everyone who has signed up, newest first. Email addresses aren’t verified.</p>
      <Search label="Name or email" value={search} />
      <p>{showNumber(total)} {total === 1 ? 'account' : 'accounts'}{search ? ` matching “${search}”` : ''}</p>
      {rows.length === 0 ? <p className="card">{search ? 'No accounts match. Try part of a name or email.' : 'Nobody has signed up yet.'}</p> : (
        <ul className={styles.list}>
          {rows.map(({ id, name, email, joined, lastActive, suspended, siteOwner, bakeries }) => (
            <li key={id} className="card">
              <h2>{name || 'No name'} {suspended ? <Tag stopped>Suspended</Tag> : null} {siteOwner ? <Tag>Site owner</Tag> : null}</h2>
              <p>{email}</p>
              <dl className={styles.facts}>
                <div><dt>Joined</dt><dd>{showDate(joined)}</dd></div>
                <div><dt>Last active, to about a day</dt><dd>{lastActive ? showDate(lastActive) : 'Not known'}</dd></div>
                <div>
                  <dt>Bakeries</dt>
                  <dd>{bakeries.length ? bakeries.map(bakery => (
                    <span key={bakery.id} style={{ display: 'block' }}><a href={`/admin/bakeries/${encodeURIComponent(bakery.id)}`}>{bakery.name}</a> ({bakery.role})</span>
                  )) : 'None yet'}</dd>
                </div>
              </dl>
              <div className={styles.buttons}>
                {suspended
                  ? <ConfirmAction action="reactivate-account" target={id} label="Reactivate" warning={`${email} will be able to sign in again.`} />
                  : siteOwner ? null
                    : <ConfirmAction action="suspend-account" target={id} label="Suspend" warning={`${email} will be signed out everywhere and won’t be able to sign back in. Their bakery stays open for everyone else.`} />}
                {suspended ? null : (
                  <ConfirmAction action="sign-out-account" target={id} label="Sign out everywhere"
                    warning={id === owner.userId ? 'This signs you out too, on every device.' : `${email} will be signed out on every device. They can sign back in.`} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} size={PAGE_SIZE} total={total} search={search} />
    </>
  )
}
