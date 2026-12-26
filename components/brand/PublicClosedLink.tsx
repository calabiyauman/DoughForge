import { AppChrome } from '@/components/brand/AppChrome'

export function PublicClosedLink({
  surface,
  message,
  className,
  styles,
}: {
  surface: 'shop' | 'site'
  message: string
  className: 'shop' | 'site'
  styles: string
}) {
  const sampleHref = surface === 'shop' ? '/shop' : '/site'
  const sampleLabel = surface === 'shop' ? 'Open the sample shop' : 'Open the sample site'
  const heading = surface === 'shop' ? 'Shop closed' : 'Site closed'
  const footerNote = surface === 'shop'
    ? 'Closed bakery shop links stay local and do not take payment.'
    : 'Closed bakery site links stay local and do not take payment.'

  return (
    <AppChrome className={className} styles={styles} footerNote={footerNote}>
      <main id="main-content">
        <h1>{heading}</h1>
        <p>{message}</p>
        <p>No payment is taken on this page.</p>
        <p><a href={sampleHref}>{sampleLabel}</a></p>
      </main>
    </AppChrome>
  )
}
