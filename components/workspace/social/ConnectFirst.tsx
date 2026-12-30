export function ConnectFirst({ owner, children }: { owner: boolean; children: React.ReactNode }) {
  return (
    <section className="card">
      {owner ? (
        <>
          <p>{children}</p>
          <p><a className="btn" href="/workspace/connections#facebook">Go to Connected Accounts</a></p>
        </>
      ) : <p>Only the bakery owner can post to Facebook or reply to customer messages.</p>}
    </section>
  )
}
