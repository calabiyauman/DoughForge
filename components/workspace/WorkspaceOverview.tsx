import { AreaTag } from '@/components/workspace/Area'
import type { TodayItem } from '@/lib/workspace/dailyWork'
import { formatCents } from '@/lib/workspace/sales'
import type { LocalBakeryReport, LocalRecommendations, LocalReportContributionStatus } from '@/lib/workspace/types'

// Read-only parts of the workspace, shared by the signed-in pages and the public demo.

// Only what needs someone's attention. Each one opens the page where it's handled.
export function Today({ items }: { items: TodayItem[] }) {
  return (
    <section className="today" aria-labelledby="today-title">
      <h2 id="today-title">Today</h2>
      {items.length ? (
        <ul>
          {items.map(({ id, area, text, href }) => <li key={id}><a href={href}><AreaTag area={area} /><span>{text}</span></a></li>)}
        </ul>
      ) : <p>Nothing needs you right now.</p>}
    </section>
  )
}

export function Recommendations({ recommendations }: { recommendations: LocalRecommendations }) {
  return (
    <>
      <p>{recommendations.goalNote}</p>
      {recommendations.unavailable.map((note) => <p key={note} className="muted">{note}</p>)}
      {recommendations.items.length ? (
        <>
          <ul className="rows">
            {recommendations.items.map((item) => (
              <li key={`${item.catalogItemId ?? 'sales'}-${item.name}`}>
                <strong>{item.name}</strong> · {item.salesQuantity} sold · {formatCents(item.salesRevenueCents)}
                {' · '}
                {item.marginStatus === 'ok' && item.unitMarginCents != null ? `$${(item.unitMarginCents / 100).toFixed(2)} profit each` : item.marginNote}
              </li>
            ))}
          </ul>
          <details className="quiet">
            <summary>When to post</summary>
            <ul>
              {recommendations.items.map((item) => (
                <li key={`${item.catalogItemId ?? 'sales'}-${item.name}`}><strong>{item.name}</strong>: {item.postingWindow} {item.sampleNote}</li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </>
  )
}

function contributionLabel(status: LocalReportContributionStatus, contributionCents: number | null, knownContributionCents: number | null): string {
  switch (status) {
    case 'ok':
      return `${formatCents(contributionCents ?? 0)} is left after what your products cost to make.`
    case 'partial':
      return `${formatCents(knownContributionCents ?? 0)} is left after costs, counting only products with a cost saved.`
    case 'unavailable':
      return 'Add what each product costs to make, and you’ll see what’s left after costs.'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export function BakeryReport({ report }: { report: LocalBakeryReport }) {
  return (
    <div className="card">
      <h2>How your bakery is doing</h2>
      <dl className="numbers">
        <div><dt>Sales</dt><dd>{formatCents(report.profit.itemRevenueCents)}</dd></div>
        <div><dt>Repeat customers</dt><dd>{report.repeatSales.repeatCustomerCount}</dd></div>
        <div><dt>Orders you missed</dt><dd>{report.lostOrders.lostOrderCount}</dd></div>
        <div><dt>Ad spend</dt><dd>${((report.adSpend.cents ?? 0) / 100).toFixed(2)}</dd></div>
      </dl>
      <p>{contributionLabel(report.profit.contributionStatus, report.profit.contributionCents, report.profit.knownContributionCents)}</p>
      <details className="quiet">
      <summary>Repeat customers and how these are worked out</summary>
      <p className="muted">These are estimates from the products, sales, orders and drafts saved here.</p>
      <p className="muted">{report.profit.contributionNote} {report.adSpend.note}</p>
      <p>
        Repeat orders {report.repeatSales.repeatOrderCount}
        {' · '}
        Declined {report.lostOrders.declinedCount}
        {' · '}
        Waitlisted and never confirmed {report.lostOrders.waitlistedNeverConfirmedCount}
      </p>
      <p className="muted">{report.lostOrders.note} {report.repeatSales.importedSalesNote}</p>
      {report.repeatSales.customers.length > 0 ? (
        <ul>
          {report.repeatSales.customers.map((customer) => (
            <li key={customer.email}>
              {customer.customerNames.join(', ') || 'Repeat customer'} · {customer.email} · {customer.orderCount} confirmed or completed orders
            </li>
          ))}
        </ul>
      ) : <p className="muted">No repeat customers on confirmed or completed requests yet.</p>}
      <p>
        Estimated hours saved {report.hoursSaved.estimatedHoursSaved}
        {' · '}
        Drafts {report.hoursSaved.campaignDraftsSaved}
        {' · '}
        Production-list dates {report.hoursSaved.productionListDates}
        {' · '}
        Completed orders {report.hoursSaved.completedOrders}
      </p>
      <p className="muted">{report.hoursSaved.formula} {report.hoursSaved.note}</p>
      {report.unavailable.map((note) => <p key={note} className="muted">{note}</p>)}
      </details>
    </div>
  )
}
