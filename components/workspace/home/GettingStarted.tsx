import styles from './home.module.css'

// Shown until the bakery has its first product.
export function GettingStarted({ canAdd, canImport, canAsk }: { canAdd: boolean; canImport: boolean; canAsk: boolean }) {
  if (!canAdd) {
    return <p className={styles.waiting}>Your bakery is just getting set up. Products will show up here once an owner or manager adds them.</p>
  }
  return (
    <section className={styles.start} aria-labelledby="start-title">
      <h2 id="start-title">Let’s get your bakery ready</h2>
      <ol>
        <li><a href="/workspace/products#add"><strong>Add your first product</strong><span>A name and a price are enough.</span></a></li>
        {canImport ? <li><a href="/workspace/settings"><strong>Bring in your details</strong><span>From your website or Square.</span></a></li> : null}
        {canAsk ? <li><a href="#ask"><strong>Ask your first question</strong><span>The assistant is just below.</span></a></li> : null}
      </ol>
    </section>
  )
}
