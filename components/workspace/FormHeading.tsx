import { useEffect, useRef, type ReactNode } from 'react'

// Heads a form that opens on demand. It takes focus, so keyboard and screen reader users land in the form.
export function FormHeading({ children }: { children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  return <h3 ref={heading} tabIndex={-1} className="form-title">{children}</h3>
}
