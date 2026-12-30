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

export function facebookLoginOptions(env: Env = process.env) {
  const config = metaConfig('facebook', env)
  if (!config) return null
  return {
    clientId: config.appId,
    clientSecret: config.secret,
    scope: [...FACEBOOK_SCOPES, ...MESSAGING_SCOPES],
    ...(config.configId && { configId: config.configId }),
  }
}

export function facebookGraphVersion(): string {
  return GRAPH_VERSION
}
