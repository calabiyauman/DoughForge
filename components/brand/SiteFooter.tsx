export function SiteFooter({
  note = 'DoughForge bakery marketing studio',
}: {
  note?: string
}) {
  return (
    <footer className="df-footer">
      <small>{note}</small>
      <div className="df-links">
        <a href="/studio.html#trends">Explore bakery trends</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </div>
    </footer>
  )
}
