import { ObjectId } from 'mongodb'
import { headers } from 'next/headers'
import { getAuth } from '@/lib/auth'
import { getMongoDb } from '@/lib/workspace/mongo'

function accountUserFilter(userId: string) {
  return ObjectId.isValid(userId) && String(new ObjectId(userId)) === userId
    ? { $or: [{ userId }, { userId: new ObjectId(userId) }] }
    : { userId }
}

export async function facebookAccessToken(): Promise<string | null> {
  try {
    const auth = await getAuth()
    const requestHeaders = await headers()
    const accounts = await auth.api.listUserAccounts({ headers: requestHeaders })
    const facebook = accounts.find(account => account.providerId === 'facebook')
    if (!facebook) return null
    const tokens = await auth.api.getAccessToken({
      body: { accountId: facebook.id },
      headers: requestHeaders,
    })
    return typeof tokens.accessToken === 'string' && tokens.accessToken ? tokens.accessToken : null
  } catch {
    return null
  }
}

// Login only needs the Facebook user ID after this. Page access lives in the connection vault.
export async function clearFacebookLoginTokens(userId: string) {
  await (await getMongoDb()).collection('account').updateMany(
    { ...accountUserFilter(userId), providerId: 'facebook' },
    { $unset: { accessToken: '', refreshToken: '', idToken: '' } },
  )
}

export async function facebookAccountState(userId: string) {
  const accounts = await (await getMongoDb()).collection<{ providerId: string; password?: string | null }>('account')
    .find(accountUserFilter(userId)).project({ providerId: 1, password: 1 }).toArray()
  return {
    facebook: accounts.some(account => account.providerId === 'facebook'),
    password: accounts.some(account => account.providerId === 'credential' && !!account.password),
  }
}
