export function SiteFooter({
  note = 'DoughForge bakery marketing studio',
}: {
  note?: string
}) {
  return (
    <footer className="df-footer">
      <small>{note}</small>
      <a href="/studio.html#trends">Explore bakery trends</a>
    </footer>
  )
}
