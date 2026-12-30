// Supply only from the authenticated buyer's server-confirmed activation.
// eventId is a stable random UUID per activation, never a payment reference.
export function subscriptionEvent(receipt: {
  eventId: string
  amountCents: number
  currency: string
  live: boolean
  firstPayment: boolean
  status: string
}, consent: boolean) {
  if (consent !== true || receipt.live !== true || receipt.firstPayment !== true ||
      receipt.status !== 'paid' || receipt.currency !== 'USD' ||
      !Number.isSafeInteger(receipt.amountCents) || receipt.amountCents <= 0 ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(receipt.eventId)) return null
  return { value: receipt.amountCents / 100, currency: 'USD', eventID: receipt.eventId }
}
