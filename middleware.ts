import { NextRequest, NextResponse } from 'next/server'
import { getSessionCookie } from 'better-auth/cookies'

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  if (!pathname.startsWith('/workspace')) {
    return NextResponse.next()
  }

  const secret = process.env.BETTER_AUTH_SECRET?.trim() ?? ''
  const configured = Boolean(
    process.env.MONGODB_URI?.trim() &&
    process.env.MONGODB_DB?.trim() &&
    secret.length >= 32
  )
  if (!configured) {
    return NextResponse.next()
  }

  if (!getSessionCookie(request)) {
    const signIn = new URL('/sign-in', request.url)
    signIn.searchParams.set('next', pathname)
    return NextResponse.redirect(signIn)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/workspace/:path*'],
}
