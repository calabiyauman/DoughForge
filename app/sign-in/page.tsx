import { Suspense } from 'react'
import { SignInForm } from '@/app/sign-in/SignInForm'

export default function SignInPage() {
  return (
    <Suspense fallback={<main>Loading sign-in…</main>}>
      <SignInForm />
    </Suspense>
  )
}
