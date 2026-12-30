import { AppChrome } from '@/components/brand/AppChrome'
import { shopStyles } from '@/components/shop/shop.css'
import { PickupWindowEditor } from '@/components/shop/PickupWindowEditor'
import { dueLabel, paymentMoney } from '@/lib/payments/handles'
import { getPublicOrderStatus, orderLinkKeys, type PublicOrderStatus } from '@/lib/payments/orderStatus'
import { friendlyDate } from '@/lib/workspace/calendarDate'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceError } from '@/lib/workspace/errors'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { parseStorefrontSlug } from '@/lib/workspace/validation'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Order status | DoughForge',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

function stateLabel({ status, fulfillment }: PublicOrderStatus): string {
  switch (status) {
    case 'requested': return 'Waiting for confirmation'
    case 'waitlisted': return 'Waitlisted'
    case 'confirmed': return 'Confirmed'
    case 'ready': return fulfillment === 'pickup' ? 'Ready for pickup' : 'Ready for delivery'
    case 'completed': return 'Completed'
    case 'declined': return 'Declined'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

async function load(slug: string, token: string): Promise<PublicOrderStatus | string> {
  if (!isWorkspaceConfigured()) return 'Order status isn’t available right now.'
  try {
    return await getPublicOrderStatus(await getMongoWorkspaceStore(), parseStorefrontSlug(slug), token, orderLinkKeys().secret)
  } catch (error) {
    if (error instanceof WorkspaceError) return error.status === 503 ? error.message : 'This order link isn’t available.'
    throw error
  }
}

// No analytics or ad tags here: the address opens the order.
export default async function OrderStatusPage({ params }: { params: { slug: string; token: string } }) {
  const order = await load(params.slug, params.token)
  if (typeof order === 'string') {
    return (
      <AppChrome className="shop" styles={shopStyles}>
        <main id="main-content" className="order-status">
          <h1>Order unavailable</h1>
          <p>{order}</p>
        </main>
      </AppChrome>
    )
  }
  const { payment } = order
  return (
    <AppChrome className="shop" styles={shopStyles} footerNote={order.bakeryName}>
      <main id="main-content" className="order-status">
        <p className="shop-kicker">{order.bakeryName}</p>
        <h1>Order {order.reference}</h1>
        <div className="card">
          <p className="order-state">{stateLabel(order)}</p>
          <p>{order.fulfillment === 'pickup' ? 'Pickup' : 'Local delivery'} · {friendlyDate(order.date)}{order.locationName ? ` · ${order.locationName}` : ''}</p>
          {order.pickupWindow ? <p>Pickup window: {order.pickupWindow}</p> : null}
          <ul className="cart-lines">
            {order.items.map((item, index) => <li key={index}>{item.quantity} × {item.name}</li>)}
          </ul>
          {order.paid ? <p className="ok">Payment received</p> : null}
          {!order.paid && (order.status === 'confirmed' || order.status === 'ready') ? <p>Payment has not yet been marked received by the bakery.</p> : null}
          {order.status === 'requested' || order.status === 'waitlisted' ? (
            <a className="shop-action" href={`/shop/${params.slug}/order/${params.token}`}>Refresh</a>
          ) : null}
        </div>
        {payment ? (
          <section className="card" aria-labelledby="order-pay-heading">
            <h2 id="order-pay-heading">{dueLabel(payment.kind)}: {paymentMoney(payment.amountCents)}</h2>
            {payment.links.map(link => (
              <div className="order-pay" key={link.service}>
                <a className="shop-action" href={link.url} target="_blank" rel="noopener noreferrer">Pay with {link.name}</a>
                <small>{link.handle}</small>
              </div>
            ))}
          </section>
        ) : null}
        {order.pickupWindowOptions?.length ? <section className="card"><PickupWindowEditor slug={params.slug} token={params.token} current={order.pickupWindow || ''} options={order.pickupWindowOptions} /></section> : null}
        {order.shopHref ? <a className="order-back" href={order.shopHref}>Back to shop</a> : null}
      </main>
    </AppChrome>
  )
}
