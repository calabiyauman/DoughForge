// A manual way to do each job until a connection exists. Names only: no logos, and no
// suggestion that any of these companies works with DoughForge.
const OTHERS = [
  {
    name: 'Toast', status: 'File upload',
    text: 'Toast has no Connect button here. Restaurants add approved partners from Integrations inside Toast Web, and DoughForge isn’t one. You can download Product mix from Toast and upload it instead.',
    page: 'sales', link: 'Upload a Toast Product mix file',
  },
  {
    name: 'Google Business Profile', status: 'Not available yet',
    text: 'For now, keep your listing details in Business details and copy changes to Google yourself.',
    page: 'settings', link: 'Open business details',
  },
  {
    name: 'Facebook', status: 'Not available yet',
    text: 'For now, write a draft here, then copy it and post it on Facebook yourself.',
    page: 'campaigns', link: 'Write a draft',
  },
  {
    name: 'Instagram', status: 'Not available yet',
    text: 'For now, write a draft here, then copy it and post it on Instagram yourself.',
    page: 'campaigns', link: 'Write a draft',
  },
] as const

type Page = (typeof OTHERS)[number]['page']

// links: where each page is. Leave one out to hide its link.
// hidden: names that have a real connection card on this page.
export function OtherConnections({ links, hidden = [] }: { links: Partial<Record<Page, string>>; hidden?: readonly string[] }) {
  return (
    <>
      {OTHERS.filter(({ name }) => !hidden.includes(name)).map(({ name, status, text, page, link }) => (
        <section className="card" key={name} aria-label={name}>
          <h2>{name}</h2>
          <p><strong>{status}</strong></p>
          <p>{text}</p>
          {links[page] ? <p><a href={links[page]}>{link}</a></p> : null}
        </section>
      ))}
      <p className="muted">DoughForge is independent and isn’t endorsed by these companies. See the <a href="/privacy">privacy page</a> for what we store.</p>
    </>
  )
}
