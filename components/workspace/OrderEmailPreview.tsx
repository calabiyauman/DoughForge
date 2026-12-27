import type { EmailPreview } from '@/lib/orderEmail/types'

export function OrderEmailPreview({ email }: { email: EmailPreview }) {
  if (!email.available) return <p><strong>{email.message}</strong></p>
  return (
    <section className="order-email" aria-label="Email to the customer">
      <p><strong>Email to the customer</strong> · nothing is sent unless you choose to send it</p>
      <dl>
        <dt>To</dt><dd>{email.to}</dd>
        <dt>Replies go to</dt><dd>{email.replyTo ?? 'No business email saved. Add one in Business settings.'}</dd>
        <dt>Subject</dt><dd dir="auto">{email.subject}</dd>
      </dl>
      <p dir="auto" className="order-email-text">{email.text}</p>
    </section>
  )
}
