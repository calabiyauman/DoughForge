import { createServer } from 'node:http'

const port = Number(process.env.FACEBOOK_MOCK_PORT || 4010)
const pages = [{ id: '900', name: 'Flour House', access_token: 'page-token', tasks: ['CREATE_CONTENT', 'MODERATE'] }]
const subscribed = new Map()
const pageScopes = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts',
  'pages_messaging', 'pages_manage_metadata', 'instagram_basic', 'instagram_manage_messages', 'business_management',
]

function json(res, body, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

function html(res, body) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(body)
}

function paramsOf(req, url) {
  return req.method === 'POST' ? null : url.searchParams
}

async function readBody(req) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

function tokenKind(token) {
  if (token === 'fb-login' || token === 'fb-login-long') return 'login'
  return 'pages'
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
  const path = url.pathname.replace(/\/v\d+\.\d+/, '')
  console.log(`${req.method} ${path}`)
  if (path === '/dialog/oauth' || path.endsWith('/dialog/oauth')) {
    const redirect = url.searchParams.get('redirect_uri') ?? ''
    const state = url.searchParams.get('state') ?? ''
    html(res, `<!doctype html><html><body>
      <h1>Invented Facebook</h1>
      <p>This local mock stands in for Meta. No real Facebook account is used.</p>
      <p><a href="${redirect}?code=pages&state=${encodeURIComponent(state)}">Allow Page permissions</a></p>
      <p><a href="${redirect}?code=login&state=${encodeURIComponent(state)}">Continue without Page permissions</a></p>
      <p><a href="${redirect}?error=access_denied&state=${encodeURIComponent(state)}">Cancel</a></p>
    </body></html>`)
    return
  }

  const raw = req.method === 'POST' ? await readBody(req) : ''
  const params = req.method === 'POST' ? new URLSearchParams(raw) : url.searchParams
  const token = params.get('input_token') || params.get('fb_exchange_token') || params.get('access_token') || ''
  const kind = tokenKind(token) === 'login' || params.get('code') === 'login' ? 'login' : 'pages'

  if (path === '/oauth/access_token') {
    if (params.get('grant_type') === 'fb_exchange_token') {
      json(res, { access_token: kind === 'login' ? 'fb-login-long' : 'fb-long', expires_in: 60 * 86400 })
      return
    }
    json(res, { access_token: params.get('code') === 'login' ? 'fb-login' : 'fb-short' })
    return
  }
  if (path === '/debug_token') {
    json(res, { data: { is_valid: true, app_id: '1111', user_id: '500', expires_at: Math.floor(Date.now() / 1000) + 50 * 86400 } })
    return
  }
  if (path === '/me') {
    json(res, {
      id: '500', name: 'Pat Baker', email: 'pat.facebook@example.test',
      picture: { data: { url: 'https://platform-lookaside.fbsbx.com/platform/profilepic/', height: 50, width: 50, is_silhouette: false } },
    })
    return
  }
  if (path === '/me/permissions') {
    const granted = kind === 'login' ? ['public_profile', 'email'] : ['public_profile', 'email', ...pageScopes]
    json(res, { data: granted.map(permission => ({ permission, status: 'granted' })) })
    return
  }
  if (path === '/me/accounts') {
    json(res, { data: kind === 'login' ? [] : pages })
    return
  }
  if (path === '/900') {
    if ((params.get('fields') ?? '').startsWith('instagram')) {
      json(res, { instagram_business_account: { id: '7', username: 'flourhouse' } })
      return
    }
    json(res, { id: '900', name: 'Flour House', about: 'Small-batch bread', link: 'https://www.facebook.com/flourhouse', access_token: 'page-token' })
    return
  }
  if (path === '/900/conversations') {
    json(res, { data: [] })
    return
  }
  if (path === '/900/subscribed_apps') {
    if (req.method === 'POST') {
      subscribed.set('900', params.get('subscribed_fields') ?? '')
      json(res, { success: true })
      return
    }
    if (req.method === 'DELETE') {
      subscribed.delete('900')
      json(res, { success: true })
      return
    }
    const fields = subscribed.get('900')
    json(res, { data: fields ? [{ id: '1111', subscribed_fields: fields.split(',') }] : [] })
    return
  }
  if (path === '/500/permissions' && req.method === 'DELETE') {
    json(res, { success: true })
    return
  }
  json(res, { error: { code: 100 } }, 400)
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Invented Facebook mock on http://127.0.0.1:${port}`)
})
