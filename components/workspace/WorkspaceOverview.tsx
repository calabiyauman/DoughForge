import { AreaTag } from '@/components/workspace/Area'
import { SalesLines } from '@/components/workspace/SalesReport'
import type { TodayItem } from '@/lib/workspace/dailyWork'
import { PRODUCT_COST_NOTE } from '@/lib/workspace/productCost'
import { formatCents } from '@/lib/workspace/sales'
import { dateSpan } from '@/lib/workspace/salesReport'
import type { DateSpan, LocalBakeryReport, LocalRecommendations } from '@/lib/workspace/types'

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

export function Recommendations({ recommendations, reportsHref }: { recommendations: LocalRecommendations; reportsHref: string }) {
  const { sales } = recommendations
  const unsold = recommendations.items.filter(({ catalogItemId }) => !sales.lines.some((line) => line.catalogItemId === catalogItemId))
  return (
    <>
      <p><strong>Last 7 days, {dateSpan(sales.startDate, sales.endDate)}</strong></p>
      {recommendations.goalNotes.map((note) => <p key={note}>{note}</p>)}
      {recommendations.unavailable.map((note) => <p key={note} className="muted">{note}</p>)}
      {sales.rows ? (
        <>
          <SalesLines summary={sales} label="Imported sales in the last 7 days" />
          {sales.lines.some(({ costCents }) => costCents !== null) ? <p className="muted">{PRODUCT_COST_NOTE}</p> : null}
          {unsold.length ? <p className="muted">No sales in these dates: {unsold.map(({ name }) => name).join(', ')}.</p> : null}
        </>
      ) : <p>No imported sales in these dates.</p>}
      <p><a href={reportsHref}>See other dates in Reports</a></p>
      {recommendations.items.length ? (
        <details className="quiet">
          <summary>When to post</summary>
          <ul>
            {recommendations.items.map((item) => (
              <li key={`${item.catalogItemId ?? 'sales'}-${item.name}`}><strong>{item.name}</strong>: {item.postingWindow}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  )
}

const covering = (span: DateSpan | null) => span ? dateSpan(span.from, span.to) : 'none yet'
export function BakeryReport({ report }: { report: LocalBakeryReport }) {
  const { covers, profit, repeatSales, lostOrders, adSpend, hoursSaved } = report
  return (
    <div className="card">
      <h2>How your bakery is doing</h2>
      <p>These cover everything recorded here so far.</p>
      <dl className="numbers">
        <div><dt>Sales, all dates</dt><dd>{formatCents(profit.itemRevenueCents)}</dd></div>
        <div><dt>Repeat customers, all orders</dt><dd>{repeatSales.repeatCustomerCount}</dd></div>
        <div><dt>Orders you missed, all dates</dt><dd>{lostOrders.lostOrderCount}</dd></div>
        <div><dt>Ad spend, all dates</dt><dd>{formatCents(adSpend.cents ?? 0)}</dd></div>
      </dl>
      <ul>
        <li>Imported sales: {formatCents(profit.importedSalesRevenueCents)} ({covering(covers.importedSales)})</li>
        <li>Completed DoughForge orders: {formatCents(profit.completedRequestItemRevenueCents)} ({covering(covers.completedOrders)})</li>
      </ul>
      {covers.importedSales && covers.completedOrders ? <p>If you also ring up DoughForge orders on your register, they’re counted twice here.</p> : null}
      {profit.completedRequestDeliveryFeeCents ? <p>{formatCents(profit.completedRequestDeliveryFeeCents)} in delivery fees isn’t included.</p> : null}
      <p>{profit.contributionNote}</p>
      {profit.knownContributionCents === null ? null : <p className="muted">This uses what each sale brought in and the product cost saved now. {PRODUCT_COST_NOTE}</p>}
      <details className="quiet">
        <summary>Repeat customers and how these are worked out</summary>
        <p className="muted">{adSpend.note} Dates: {covering(covers.adSpend)}.</p>
        <p>
          Repeat orders {repeatSales.repeatOrderCount}
          {' · '}
          Declined {lostOrders.declinedCount}
          {' · '}
          Waitlisted and never confirmed {lostOrders.waitlistedNeverConfirmedCount}
        </p>
        <p className="muted">{lostOrders.note} {repeatSales.importedSalesNote}</p>
        {repeatSales.customers.length > 0 ? (
          <ul>
            {repeatSales.customers.map((customer) => (
              <li key={customer.email}>
                {customer.customerNames.join(', ') || 'Repeat customer'} · {customer.email} · {customer.orderCount} confirmed or completed orders
              </li>
            ))}
          </ul>
        ) : <p className="muted">No one has ordered twice yet.</p>}
        <p>
          Estimated hours saved {hoursSaved.estimatedHoursSaved}
          {' · '}
          Drafts {hoursSaved.campaignDraftsSaved}
          {' · '}
          Days with orders {hoursSaved.productionListDates}
          {' · '}
          Completed orders {hoursSaved.completedOrders}
        </p>
        <p className="muted">{hoursSaved.formula} {hoursSaved.note}</p>
        {report.unavailable.map((note) => <p key={note} className="muted">{note}</p>)}
      </details>
    </div>
  )
}