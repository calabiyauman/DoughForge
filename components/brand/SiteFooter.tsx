export function SiteFooter({
  note = 'DoughForge for independent bakeries',
  earlyAccessHref,
}: {
  note?: string
  earlyAccessHref?: string
}) {
  return (
    <footer className="df-footer">
      <small>{note}</small>
      <div className="df-links">
        {earlyAccessHref ? <a href={earlyAccessHref}>Get early access</a> : null}
        <a href="/demo#popular">Explore bakery trends</a>
        <a href="/about">Our story</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
      </div>
    </footer>
  )
}
