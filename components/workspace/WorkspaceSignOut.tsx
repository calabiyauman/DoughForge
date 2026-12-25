'use client'

import { authClient } from '@/lib/auth-client'

export function WorkspaceSignOut() {
  return (
    <button
      type="button"
      className="secondary"
      onClick={async () => {
        await authClient.signOut()
        window.location.href = '/sign-in'
      }}
    >
      Sign out
    </button>
  )
}
