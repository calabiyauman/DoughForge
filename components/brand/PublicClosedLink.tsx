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

  return (
    <AppChrome className={className} styles={styles}>
      <main id="main-content">
        <h1>{heading}</h1>
        <p>{message}</p>
        <p><a href={sampleHref}>{sampleLabel}</a></p>
      </main>
    </AppChrome>
  )
}
