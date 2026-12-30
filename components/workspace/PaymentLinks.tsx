'use client'

import { useState } from 'react'
import { dueLabel, paymentMoney, type StaffPayment } from '@/lib/payments/handles'

// Links staff can copy and send to a customer.
export function PaymentLinks({ payment, statusUrl }: StaffPayment) {
  const [copied, setCopied] = useState('')
  const [failed, setFailed] = useState('')
  const links = [
    ...(payment?.links.map(({ name, url }) => ({ label: `${name} link`, url })) ?? []),
    ...(statusUrl ? [{ label: 'order link', url: statusUrl }] : []),
  ]
  if (!links.length) return null

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      setFailed('')
    } catch {
      setCopied('')
      setFailed(url)
    }
  }

  return (
    <details className="payment-links">
      <summary>{payment ? `Payment links · ${dueLabel(payment.kind)} ${paymentMoney(payment.amountCents)}` : 'Customer order link'}</summary>
      <div className="buttons">
        {links.map(({ label, url }) => (
          <button key={label} type="button" className="secondary" onClick={() => void copy(url)}>{copied === url ? 'Copied' : `Copy ${label}`}</button>
        ))}
      </div>
      <p role="status" className="muted">{failed ? `Copy this link: ${failed}` : copied ? 'Copied. Paste it in a message to your customer.' : ''}</p>
    </details>
  )
}
