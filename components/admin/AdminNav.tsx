export function AdminNav() {
  return (
    <nav className="df-subnav" aria-label="Admin">
      <a href="/admin">Overview</a>
      <a href="/admin/accounts">Accounts</a>
      <a href="/admin/bakeries">Bakeries</a>
      <a href="/admin/rollout">Rollout &amp; invites</a>
      <a href="/admin/early-access">Early-access requests</a>
      <a href="/admin/demos">Demos</a>
      <a href="/admin/inbox">Email</a>
      <a href="/admin/analytics">Page views</a>
      <a href="/admin/audit">Admin log</a>
    </nav>
  )
}
