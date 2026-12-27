// A short, speakable name for an order. It is not a secret and grants no access.
export function orderReference(id: string): string {
  return normalizeReference(id).slice(0, 8)
}

function normalizeReference(value: string): string {
  return value.replace(/[^a-z0-9]/gi, '').toUpperCase()
}

// Accepts the reference or any longer or shorter start of it. An exact reference wins over a longer one.
export function ordersByReference<T extends { id: string }>(orders: T[], reference: string): T[] {
  const wanted = normalizeReference(reference)
  if (wanted.length < 4) return []
  const exact = orders.filter(order => [orderReference(order.id), normalizeReference(order.id)].includes(wanted))
  return exact.length ? exact : orders.filter(order => normalizeReference(order.id).startsWith(wanted))
}
