import assert from 'node:assert/strict'
import test from 'node:test'
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import React, { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SignInForm } from '../app/sign-in/SignInForm'
import { ByInvitation, SignUpForm } from '../app/sign-up/SignUpForm'
import { hasInviteHash, inviteFromHash } from '../lib/admin/inviteLink'

// The test runner compiles JSX to React.createElement; Next doesn't need this.
Object.assign(globalThis, { React })
const router = {} as AppRouterInstance
const html = (page: ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router }, page))
const form = /<a class="btn" href="\/#early-access">Request early access<\/a>/

test('without a working invite, people are pointed to early access only while it’s open', () => {
  for (const problem of ['', 'This invite link has expired or was already used.']) {
    const open = html(createElement(ByInvitation, { problem, earlyAccessOpen: true }))
    const closed = html(createElement(ByInvitation, { problem, earlyAccessOpen: false }))
    assert.match(open, form)
    assert.doesNotMatch(closed, /early-access|early access/)
    for (const page of [open, closed]) {
      assert.match(page, /Accounts are by invitation/)
      assert.match(page, /<a href="\/sign-in">Sign in<\/a>/)
      assert.doesNotMatch(page, /<form/)
      assert.equal(page.includes('role="alert"'), problem !== '')
    }
  }
})

test('the sign-up form waits for the invite link only while invite-only is on', () => {
  const on = html(createElement(SignUpForm, { inviteOnly: true, earlyAccessOpen: true }))
  assert.match(on, /Checking your invite link/)
  assert.doesNotMatch(on, /<form/)
  const off = html(createElement(SignUpForm, { inviteOnly: false, earlyAccessOpen: true }))
  assert.match(off, /<form/)
  assert.doesNotMatch(off, /invit/i)
})

test('the sign-in page never leads to a sign-up or request form that is closed', () => {
  const page = (inviteOnly: boolean, earlyAccessOpen: boolean) => html(createElement(SignInForm, { inviteOnly, earlyAccessOpen }))
  for (const earlyAccessOpen of [true, false]) assert.match(page(false, earlyAccessOpen), /Need an account\? <a href="\/sign-up">Create one<\/a>/)
  assert.match(page(true, true), /<a href="\/#early-access">Request early access<\/a>/)
  assert.doesNotMatch(page(true, true), /href="\/sign-up"/)
  assert.doesNotMatch(page(true, false), /href="\/sign-up"|early-access/)
  assert.match(page(true, false), /by invitation/)
})

test('a cut-short invite link is recognised as one', () => {
  const whole = `#invite=${'x'.repeat(43)}`
  assert.deepEqual([hasInviteHash(whole), inviteFromHash(whole)], [true, 'x'.repeat(43)])
  assert.deepEqual([hasInviteHash(whole.slice(0, -5)), inviteFromHash(whole.slice(0, -5))], [true, null])
  assert.equal(hasInviteHash('#early-access'), false)
})