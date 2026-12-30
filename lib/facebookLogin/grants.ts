import { randomUUID } from 'node:crypto'
import type { Db } from 'mongodb'
import type { PageChoice } from '@/lib/connections/types'
import type { SealedTokens, TokenVault, Tokens } from '@/lib/connections/vault'

const HOLD = 2 * 24 * 60 * 60 * 1000

export interface FacebookLoginGrant {
  _id: string
  grantId: string
  accountId: string
  accountName: string
  scopes: string[]
  pages: PageChoice[]
  tokens: SealedTokens
  expiresAt: Date
  createdAt: Date
  purgeAt: Date
}

const ownerOf = (userId: string, grantId: string) => ({
  bakeryId: `login:${userId}`, provider: 'facebook' as const, environment: 'production' as const, connectionId: grantId,
})

export async function ensureFacebookLoginIndexes(db: Db) {
  await db.collection('facebookLoginGrants').createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 })
}

export function facebookLoginGrants(db: Db) {
  const grants = db.collection<FacebookLoginGrant>('facebookLoginGrants')
  return {
    get: (userId: string) => grants.findOne({ _id: userId }),
    async save(userId: string, vault: TokenVault, input: {
      accountId: string; accountName: string; scopes: string[]; pages: PageChoice[]; tokens: Tokens; expiresAt: Date
    }) {
      const grantId = randomUUID()
      const now = new Date()
      const record: FacebookLoginGrant = {
        _id: userId, grantId, accountId: input.accountId, accountName: input.accountName, scopes: input.scopes,
        pages: input.pages, tokens: vault.seal(ownerOf(userId, grantId), input.tokens), expiresAt: input.expiresAt,
        createdAt: now, purgeAt: new Date(now.getTime() + HOLD),
      }
      await grants.replaceOne({ _id: userId }, record, { upsert: true })
      return record
    },
    owner: (userId: string, grantId: string) => ownerOf(userId, grantId),
    remove: (userId: string) => grants.deleteOne({ _id: userId }),
  }
}
