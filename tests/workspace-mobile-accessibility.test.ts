import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.join(__dirname, '..')

function read(relativePath: string) {
  return readFileSync(path.join(root, relativePath), 'utf8')
}

test('public DoughForge pages expose skip link, main landmark, and labeled controls', () => {
  const layout = read('app/layout.tsx')
  const skip = read('components/brand/SkipLink.tsx')
  const home = read('app/page.tsx')
  const shop = read('components/shop/ShopClient.tsx')
  const site = read('components/site/SiteClient.tsx')
  const signIn = read('app/sign-in/SignInForm.tsx')
  const signUp = read('app/sign-up/page.tsx') + read('app/sign-up/SignUpForm.tsx')
  const consent = read('components/analytics/MarketingConsentBanner.tsx')
  const globals = read('app/globals.css')
  const brand = read('app/brand.css')
  const shopCss = read('components/shop/shop.css.ts')
  const workspaceLayout = read('app/workspace/layout.tsx')

  assert.match(layout, /SkipLink/)
  assert.match(skip, /Skip to main content/)
  assert.match(skip, /#main-content/)
  assert.match(home, /id="main-content"/)
  assert.match(shop, /id="main-content"/)
  assert.match(site, /id="main-content"/)
  assert.match(signIn, /id="main-content"/)
  assert.match(signUp, /id="main-content"/)
  assert.match(workspaceLayout, /id="main-content"/)

  assert.match(signIn, /htmlFor="sign-in-email"/)
  assert.match(signIn, /htmlFor="sign-in-password"/)
  assert.match(signUp, /htmlFor="sign-up-email"/)
  assert.match(shop, /htmlFor="shop-customer-name"/)
  assert.match(shop, /htmlFor="shop-request-fulfillment"/)
  assert.match(shop, /aria-label=\{`\$\{item\.ctaLabel\}: \$\{item\.name\}`\}/)
  assert.match(shop, /Remove \$\{line\.item\.name\} from cart/)
  assert.match(consent, /No thanks/)
  assert.match(consent, /Allow ad measurement/)
  assert.match(consent, /Privacy settings/)
  assert.match(consent, /role="dialog"/)

  assert.match(globals, /\.df-skip/)
  assert.match(globals, /a:focus-visible/)
  assert.match(globals, /overflow-x: clip/)
  assert.match(globals, /min-height: 44px/)
  assert.match(brand, /min-height: 44px/)
  assert.match(shopCss, /min-height:44px/)
  assert.match(home, /min-height:44px/)
})
