import { FACEBOOK_SCOPES, GRAPH_VERSION, MESSAGING_SCOPES, metaConfig } from '@/lib/connections/meta'

type Env = Record<string, string | undefined>

const localHosts = ['localhost', '127.0.0.1', '[::1]']

export const FACEBOOK_LOGIN_SCOPES = ['public_profile', 'email', ...FACEBOOK_SCOPES, ...MESSAGING_SCOPES] as const

export function facebookLoginEnabled(env: Env = process.env): boolean {
  return metaConfig('facebook', env) !== null
}

// Local verification only. Production addresses never send Facebook calls to a mock.
export function facebookMockOrigin(env: Env = process.env): string | null {
  const origin = env.FACEBOOK_MOCK_ORIGIN?.trim() ?? ''
  if (!origin) return null
  try {
    const site = new URL(env.BETTER_AUTH_URL?.trim() ?? '')
    const mock = new URL(origin)
    if (!localHosts.includes(site.hostname) || site.protocol !== 'http:') return null
    if (!localHosts.includes(mock.hostname) || mock.protocol !== 'http:') return null
    return mock.origin
  } catch {
    return null
  }
}

// Better Auth treats Facebook email as unverified because Graph /me omits
// email_verified, and a Limited Login token has no such claim. Facebook only
// returns an email the person has confirmed, unless email_verified is explicitly false.
export function facebookVerifiedEmail(profile: { email?: unknown; email_verified?: unknown }) {
  const email = typeof profile.email === 'string' ? profile.email.trim() : ''
  if (!email || profile.email_verified === false || profile.email_verified === 'false') {
    return { emailVerified: false as const }
  }
  return { emailVerified: true as const }
}

// DoughForge sign-up does not verify the local email, so a matching verified
// Facebook email can attach to the existing account instead of stopping.
export const facebookAccountLinking = {
  enabled: true,
  requireLocalEmailVerified: false,
} as const

export function facebookLoginOptions(env: Env = process.env) {
  const config = metaConfig('facebook', env)
  if (!config) return null
  return {
    clientId: config.appId,
    clientSecret: config.secret,
    scope: [...FACEBOOK_SCOPES, ...MESSAGING_SCOPES],
    mapProfileToUser: facebookVerifiedEmail,
    ...(config.configId && { configId: config.configId }),
  }
}

export function facebookGraphVersion(): string {
  return GRAPH_VERSION
}
