import './globals.css'
import './brand.css'
import type { Metadata } from 'next'
import { SkipLink } from '@/components/brand/SkipLink'

export const metadata: Metadata = {
  title: 'DoughForge',
  description: 'Plan weekly specials, turn bakery photos into posts and organize preorders.',
  icons: { icon: '/brand/doughforge-mark.png', shortcut: '/brand/doughforge-mark.png', apple: '/brand/doughforge-mark.png' },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head><link rel="stylesheet" href="/bakery.css" /></head>
      <body className="font-sans antialiased">
        <SkipLink />
        {children}
      </body>
    </html>
  )
}