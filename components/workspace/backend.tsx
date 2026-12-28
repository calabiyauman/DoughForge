'use client'

import { createContext, useContext } from 'react'

export interface WorkspaceBackend {
  request: (url: string, init?: RequestInit) => Promise<Response>
  // Where a workspace page is. The public demo shows the same pages as sections of one page.
  link: (path: string) => string
  photoSrc: (photoId: string) => string
  // Set by the public demo, which has no server page to reload.
  refresh?: () => void
}

// The signed-in workspace uses this default. The public demo replaces it with one that
// answers in the browser, so workspace components never call fetch themselves.
const Backend = createContext<WorkspaceBackend>({
  request: (url, init) => fetch(url, init),
  link: (path) => path,
  photoSrc: (photoId) => `/api/workspace/photos/${photoId}`,
})

export const WorkspaceBackendProvider = Backend.Provider

export function useWorkspaceBackend(): WorkspaceBackend {
  return useContext(Backend)
}
