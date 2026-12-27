import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { ConnectionRecord } from './types'

type Env = Record<string, string | undefined>
type TokenOwner = Pick<ConnectionRecord, 'bakeryId' | 'provider' | 'environment' | 'connectionId'>

export interface Tokens {
  accessToken: string
  refreshToken: string
}

export interface SealedTokens {
  keyVersion: string
  nonce: string
  tag: string
  data: string
}

export interface TokenVault {
  seal(owner: TokenOwner, tokens: Tokens): SealedTokens
  // Null when the key is gone, the data was changed or it belongs to another connection.
  open(owner: TokenOwner, sealed: SealedTokens): Tokens | null
}

// CONNECTIONS_ENCRYPTION_KEY is "v1:<32 random bytes in base64>". To change keys, put
// the new one first and keep the old one after a comma until every token is renewed.
function readKeys(env: Env): Map<string, Buffer> | null {
  const value = env.CONNECTIONS_ENCRYPTION_KEY?.trim()
  if (!value) return null
  const keys = new Map<string, Buffer>()
  for (const entry of value.split(',')) {
    const [, version, text] = /^(v\d{1,4}):([A-Za-z0-9+/]{43}=)$/.exec(entry.trim()) ?? []
    const key = Buffer.from(text ?? '', 'base64')
    if (!version || keys.has(version) || key.length !== 32 || key.toString('base64') !== text || text === env.BETTER_AUTH_SECRET?.trim()) return null
    keys.set(version, key)
  }
  return keys
}

// Additional authenticated data: tokens copied to another bakery or connection do not open.
function boundTo({ bakeryId, provider, environment, connectionId }: TokenOwner): Buffer {
  return Buffer.from(JSON.stringify([bakeryId, provider, environment, connectionId]))
}

export function tokenVault(env: Env = process.env): TokenVault | null {
  const keys = readKeys(env)
  if (!keys) return null
  const [[current, currentKey]] = keys
  return {
    seal(owner, { accessToken, refreshToken }) {
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', currentKey, nonce).setAAD(boundTo(owner))
      const data = Buffer.concat([cipher.update(JSON.stringify([accessToken, refreshToken]), 'utf8'), cipher.final()])
      return { keyVersion: current, nonce: nonce.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }
    },
    open(owner, sealed) {
      const key = keys.get(sealed.keyVersion)
      if (!key) return null
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(sealed.nonce, 'base64'), { authTagLength: 16 })
          .setAAD(boundTo(owner)).setAuthTag(Buffer.from(sealed.tag, 'base64'))
        const text = Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf8')
        const [accessToken, refreshToken] = JSON.parse(text) as [string, string]
        return { accessToken, refreshToken }
      } catch {
        return null
      }
    },
  }
}
