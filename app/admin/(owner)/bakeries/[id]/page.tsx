import { notFound } from 'next/navigation'
import { BudgetForm, DeleteNote, NoteForm } from '@/components/admin/BakeryForms'
import { ConfirmAction } from '@/components/admin/ConfirmAction'
import { showDate, showNumber, showTime, showUsd, Stat, Tag } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { bakeryDetail } from '@/lib/admin/bakeries'
import { AI_BUDGET_ENFORCED } from '@/lib/admin/budget'
import { adminDb } from '@/lib/admin/database'
import { getAuth } from '@/lib/auth'
import type { ConnectionStatus } from '@/lib/connections/types'
import { WorkspaceNotFoundError } from '@/lib/workspace/errors'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Bakery')

function connectionLabel(status: ConnectionStatus): string {
  switch (status) {
    case 'pending': return 'Not finished'
    case 'active': return 'Connected'
    case 'needs-reconnecting': return 'Needs reconnecting'
    case 'disconnecting': return 'Disconnecting'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export default async function BakeryPage({ params }: { params: { id: string } }) {
  await requireSiteOwner()
  const bakery = await bakeryDetail(await getAuth(), await adminDb(), params.id).catch(error => {
    if (error instanceof WorkspaceNotFoundError) notFound()
    throw error
  })
  const { ai } = bakery
  return (
    <>
      <p><a href="/admin/bakeries">← All bakeries</a></p>
      <h1>{bakery.name}</h1>
      <p>
        {bakery.suspended ? <Tag stopped>Suspended</Tag> : null} {bakery.onboarded ? 'Setup finished' : 'Still setting up'} · Created {showDate(bakery.created)}
        {bakery.shopPath ? <> · <a href={bakery.shopPath}>Shop</a></> : ' · Shop closed'}
        {bakery.sitePath ? <> · <a href={bakery.sitePath}>Website</a></> : ' · Website closed'}
      </p>
      <div className={styles.stats}>
        <Stat value={showNumber(bakery.products)} label="Products" />
        <Stat value={showNumber(bakery.orders)} label="Order requests" />
        <Stat value={showUsd(ai.spentUsd)} label="AI cost this month" note={`Estimate, of a ${showUsd(ai.budgetUsd)} ${ai.ownBudget ? 'budget set here' : 'standard budget'}`} />
        <Stat value={showNumber(ai.replies)} label="AI calls this month" />
      </div>

      <section className={`card ${styles.section}`}>
        <h2>People</h2>
        {bakery.members.length ? (
          <ul>{bakery.members.map(({ id, name, email, role }) => <li key={id}>{name} {email ? <>(<a href={`/admin/accounts?q=${encodeURIComponent(email)}`}>{email}</a>)</> : null} · {role}</li>)}</ul>
        ) : <p>Nobody belongs to this bakery.</p>}
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Connected services</h2>
        {bakery.connections.length
          ? <ul>{bakery.connections.map(({ name, status }) => <li key={`${name} ${status}`}>{name} · {connectionLabel(status)}</li>)}</ul>
          : <p>None connected.</p>}
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Access</h2>
        <p>{bakery.suspended
          ? 'Its workspace, assistant, shop and website are closed. Nothing has been deleted.'
          : 'Suspending closes the workspace, assistant, shop and website for everyone at this bakery. Nothing is deleted.'}</p>
        <div className={styles.buttons}>
          {bakery.suspended
            ? <ConfirmAction action="reactivate-bakery" target={bakery.id} label="Reactivate bakery" warning="The team gets back in, and the shop and website return to the bakery’s own settings." />
            : <ConfirmAction action="suspend-bakery" target={bakery.id} label="Suspend bakery" warning="Its team will be locked out, and its shop and website will show as not found. Customers with open orders aren’t told." />}
        </div>
      </section>

      <section className={`card ${styles.section}`}>
        <h2>AI budget</h2>
        {AI_BUDGET_ENFORCED ? null : <p><strong>Not enforced yet.</strong> You can save an amount here, but the assistant still uses the standard budget for every bakery.</p>}
        <BudgetForm bakeryId={bakery.id} budgetUsd={ai.ownBudget ? ai.budgetUsd : null} />
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Private notes</h2>
        {bakery.notes.length ? (
          <ul className={styles.list}>
            {bakery.notes.map(({ id, text, createdAt }) => (
              <li key={id}>
                <p style={{ whiteSpace: 'pre-wrap', color: '#202435' }}>{text}</p>
                <p><small>{showTime(createdAt)}</small></p>
                <DeleteNote bakeryId={bakery.id} noteId={id} />
              </li>
            ))}
          </ul>
        ) : <p>No notes yet.</p>}
        <NoteForm bakeryId={bakery.id} />
      </section>
    </>
  )
}
