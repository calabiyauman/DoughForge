import { redirect } from 'next/navigation'
import { facebookLoginEnabled } from '@/lib/facebookLogin/config'
import { installFacebookMockFetch } from '@/lib/facebookLogin/fetch'
import { continueFacebookLogin, facebookContinuePath } from '@/lib/facebookLogin/offer'
import { clearFacebookLoginTokens, facebookAccessToken } from '@/lib/facebookLogin/session'
import { safeNextPath } from '@/lib/safeNextPath'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { requireWorkspaceSession } from '@/lib/workspace/session'

export const dynamic = 'force-dynamic'

export default async function FacebookContinuePage({ searchParams }: { searchParams: { next?: string | string[] } }) {
  if (!isWorkspaceConfigured() || !facebookLoginEnabled()) redirect('/sign-in')
  installFacebookMockFetch()
  const signedIn = await requireWorkspaceSession().catch(() => null)
  if (!signedIn) redirect('/sign-in')
  const next = safeNextPath(searchParams.next)
  const token = await facebookAccessToken()
  const result = await continueFacebookLogin(signedIn, token)
  await clearFacebookLoginTokens(signedIn.actor.userId)
  redirect(facebookContinuePath(result, next))
}
