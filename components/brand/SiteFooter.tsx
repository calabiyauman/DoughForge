export function SiteFooter({
  note = 'DoughForge for independent bakeries',
}: {
  note?: string
}) {
  return (
    <footer className="df-footer">
      <small>{note}</small>
      <div className="df-links">
        <a href="/demo#popular">Explore bakery trends</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </div>
    </footer>
  )
}
