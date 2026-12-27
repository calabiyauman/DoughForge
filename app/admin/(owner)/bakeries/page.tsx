import { pageNumber, Pager, Search, searchText, showDate, showNumber, Tag } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { PAGE_SIZE } from '@/lib/admin/accounts'
import { listBakeries } from '@/lib/admin/bakeries'
import { adminDb } from '@/lib/admin/database'
import { getAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Bakeries')

export default async function BakeriesPage({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  await requireSiteOwner()
  const search = searchText(searchParams.q)
  const page = pageNumber(searchParams.page)
  const { rows, total } = await listBakeries(await getAuth(), await adminDb(), search, page)
  return (
    <>
      <h1>Bakeries</h1>
      <p>Newest first. To find a bakery by its owner, search <a href="/admin/accounts">Accounts</a>.</p>
      <Search label="Bakery name or shop address" value={search} />
      <p>{showNumber(total)} {total === 1 ? 'bakery' : 'bakeries'}{search ? ` matching “${search}”` : ''}</p>
      {rows.length === 0 ? <p className="card">{search ? 'No bakeries match. Try part of the name.' : 'No bakeries yet.'}</p> : (
        <ul className={styles.list}>
          {rows.map(({ id, name, created, onboarded, suspended, owners }) => (
            <li key={id} className="card">
              <h2><a href={`/admin/bakeries/${encodeURIComponent(id)}`}>{name}</a> {suspended ? <Tag stopped>Suspended</Tag> : null} {onboarded ? null : <Tag>Still setting up</Tag>}</h2>
              <p>{owners.join(', ') || 'No owner'} · Created {showDate(created)}</p>
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} size={PAGE_SIZE} total={total} search={search} />
    </>
  )
}
