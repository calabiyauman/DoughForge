import { createHmac, timingSafeEqual } from 'node:crypto'

const TOLERANCE_SECONDS = 300

function parseSignatureHeader(header: string): { timestamp: string; signatures: string[] } {
  const timestamp = header.split(',').map(part => part.trim()).find(part => part.startsWith('t='))?.slice(2) ?? ''
  const signatures = header.split(',').map(part => part.trim()).filter(part => part.startsWith('v1=')).map(part => part.slice(3))
  return { timestamp, signatures }
}

export function signStripePayload(secret: string, payload: string, timestamp: number): string {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${payload}`, 'utf8').digest('hex')
  return `t=${timestamp},v1=${digest}`
}

export function verifyStripeSignature(payload: string, header: string | null, secret: string, nowMs = Date.now()): boolean {
  if (!header || !secret) return false
  const { timestamp, signatures } = parseSignatureHeader(header)
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false
  const age = Math.abs(nowMs / 1000 - Number(timestamp))
  if (age > TOLERANCE_SECONDS) return false
  const expected = createHmac('sha256', secret).update(`${timestamp}.${payload}`, 'utf8').digest()
  return signatures.some(signature => {
    if (!/^[0-9a-f]+$/i.test(signature) || signature.length !== expected.length * 2) return false
    const actual = Buffer.from(signature, 'hex')
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  })
}
