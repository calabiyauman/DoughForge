import { formatCents } from '@/lib/workspace/sales'
import { shopOrderSummary } from '@/lib/workspace/shopSummary'
import type { Invoice, ShopRequest } from '@/lib/workspace/types'

export function ShopOrderSummary({ requests, invoices }: { requests: ShopRequest[]; invoices: Invoice[] }) {
  const summary = shopOrderSummary(requests, invoices)
  return <section className="card">
    <h2>Shop order results</h2>
    <p>All-time confirmed, ready and completed orders. Waitlisted and declined requests are excluded.</p>
    <dl className="numbers">
      <div><dt>Orders confirmed</dt><dd>{summary.orderCount}</dd></div>
      <div><dt>Order value, estimated</dt><dd>{formatCents(summary.orderValueCents)}</dd></div>
      <div><dt>Payments recorded by staff</dt><dd>{formatCents(summary.recordedPaymentCents)}</dd></div>
    </dl>
    <p className="muted">Order value is not profit. Payments are amounts staff recorded on non-void invoices; unrecorded payments and refunds are not included.</p>
    {summary.rows.length ? <div className="table-scroll"><table>
      <caption>Confirmed products by pickup or delivery location</caption>
      <thead><tr><th>Location</th><th>Product</th><th>Orders</th><th>Units</th><th>Item subtotal</th></tr></thead>
      <tbody>{summary.rows.map(row => <tr key={JSON.stringify([row.location, row.productId, row.product])}>
        <td>{row.location}</td><td>{row.product}</td><td>{row.orders}</td><td>{row.units}</td><td>{formatCents(row.subtotalCents)}</td>
      </tr>)}</tbody>
    </table></div> : <p>No confirmed shop orders yet.</p>}
    {summary.rows.length ? <p className="muted">Item subtotals exclude delivery and later adjustments.</p> : null}
  </section>
}
