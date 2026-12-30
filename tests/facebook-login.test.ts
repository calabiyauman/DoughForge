import assert from 'node:assert/strict'
import test from 'node:test'
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import React, { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SignInForm } from '../app/sign-in/SignInForm'
import { SignUpForm } from '../app/sign-up/SignUpForm'
import { AccountFacebook } from '../components/auth/AccountFacebook'
import { facebookAccountLinking, facebookLoginEnabled, facebookLoginOptions, facebookMockOrigin, facebookVerifiedEmail } from '../lib/facebookLogin/config'
import { rewriteFacebookAuthResponse, rewriteFacebookOAuthUrl } from '../lib/facebookLogin/fetch'
const META_ENV = {
  BETTER_AUTH_URL: 'https://bakery.example.test',
  FACEBOOK_APP_ID: '1111', FACEBOOK_APP_SECRET: 'fb-secret',
}

Object.assign(globalThis, { React })
const router = {} as AppRouterInstance
const html = (page: ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, page))

test('Facebook Login stays off until the Facebook app ID and secret are set', () => {
  assert.equal(facebookLoginEnabled({ ...META_ENV, FACEBOOK_APP_ID: '' }), false)
  assert.equal(facebookLoginEnabled({ ...META_ENV, FACEBOOK_APP_SECRET: '' }), false)
  assert.equal(facebookLoginEnabled({ BETTER_AUTH_URL: META_ENV.BETTER_AUTH_URL }), false)
  assert.equal(facebookLoginEnabled(META_ENV), true)
  assert.deepEqual(facebookLoginOptions(META_ENV)?.scope, [
    'pages_show_list', 'pages_read_engagement', 'pages_manage_posts',
    'pages_messaging', 'pages_manage_metadata', 'instagram_basic', 'instagram_manage_messages', 'business_management',
  ])
  assert.equal(facebookLoginOptions(META_ENV)?.mapProfileToUser, facebookVerifiedEmail)
  assert.deepEqual(facebookVerifiedEmail({ email: 'pat@example.test' }), { emailVerified: true })
  assert.deepEqual(facebookVerifiedEmail({ email: 'pat@example.test', email_verified: false }), { emailVerified: false })
  assert.deepEqual(facebookVerifiedEmail({ email: '' }), { emailVerified: false })
  assert.equal(facebookAccountLinking.requireLocalEmailVerified, false)
})

test('a Facebook mock origin is ignored unless the site itself is local', () => {
  assert.equal(facebookMockOrigin({ ...META_ENV, FACEBOOK_MOCK_ORIGIN: 'http://127.0.0.1:4010' }), null)
  assert.equal(facebookMockOrigin({
    BETTER_AUTH_URL: 'http://localhost:3000', FACEBOOK_MOCK_ORIGIN: 'http://127.0.0.1:4010',
  }), 'http://127.0.0.1:4010')
})

test('a local Facebook mock rewrites the browser OAuth address', async () => {
  const facebookUrl = 'https://www.facebook.com/v24.0/dialog/oauth?client_id=1111&state=abc'
  assert.equal(rewriteFacebookOAuthUrl(facebookUrl, META_ENV), facebookUrl)
  const local = { BETTER_AUTH_URL: 'http://localhost:3001', FACEBOOK_MOCK_ORIGIN: 'http://127.0.0.1:4010' }
  assert.equal(rewriteFacebookOAuthUrl(facebookUrl, local), 'http://127.0.0.1:4010/v24.0/dialog/oauth?client_id=1111&state=abc')
  const rewritten = await rewriteFacebookAuthResponse(Response.json({ url: facebookUrl, redirect: true }), local)
  assert.equal((await rewritten.json() as { url: string }).url, 'http://127.0.0.1:4010/v24.0/dialog/oauth?client_id=1111&state=abc')
})

test('sign-in keeps email and password, and shows Facebook only when it is on', () => {
  const off = html(createElement(SignInForm, { inviteOnly: true, earlyAccessOpen: false, facebookLogin: false }))
  const on = html(createElement(SignInForm, { inviteOnly: true, earlyAccessOpen: false, facebookLogin: true }))
  assert.match(off, /Sign in/)
  assert.doesNotMatch(off, /Continue with Facebook/)
  assert.match(on, /Continue with Facebook/)
  assert.match(on, /name="password"|type="password"/)
  assert.ok(on.indexOf('>Sign in</button>') < on.indexOf('Continue with Facebook'))
  assert.match(on, /\/facebook-login\/facebook-logo\.png/)
  assert.match(on, /class="facebook-login"/)
  assert.doesNotMatch(on, /Nothing is connected until you pick a Page/)
  assert.doesNotMatch(on, /Facebook Login shares/)
  assert.doesNotMatch(on, /connect Facebook from Your account/)
})

test('open sign-up can offer Facebook Login', () => {
  const page = html(createElement(SignUpForm, { inviteOnly: false, earlyAccessOpen: false, facebookLogin: true }))
  assert.match(page, /Continue with Facebook/)
  assert.match(page, /Create account/)
  assert.ok(page.indexOf('>Create account</button>') < page.indexOf('Continue with Facebook'))
  assert.match(page, /\/facebook-login\/facebook-logo\.png/)
  assert.match(page, /class="facebook-login"/)
  assert.doesNotMatch(page, /same invite rules/)
  assert.doesNotMatch(page, /Nothing is connected until you pick a Page/)
})

test('account Facebook settings stay to short labels', () => {
  const linked = html(createElement(AccountFacebook, { facebook: true, password: false, facebookLogin: true }))
  const unlinked = html(createElement(AccountFacebook, { facebook: false, password: true, facebookLogin: true }))
  assert.match(linked, /Facebook Login/)
  assert.match(linked, /Connected/)
  assert.doesNotMatch(linked, /Unlink Facebook Login/)
  assert.doesNotMatch(linked, /no password/)
  assert.doesNotMatch(linked, /Signing out is fine/)
  assert.match(unlinked, /Connect Facebook Login/)
  assert.doesNotMatch(unlinked, /only after you sign in/)
})
