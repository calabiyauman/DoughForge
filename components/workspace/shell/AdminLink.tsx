import { ShieldCheck } from 'lucide-react'

// Kept out of the client components on purpose. Only a site owner's page contains it, so
// nobody else's browser downloads any sign of the admin area.
export function AdminLink() {
  return <a href="/admin"><ShieldCheck size={18} aria-hidden="true" />DoughForge admin</a>
}
