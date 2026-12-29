'use client'

import { useEffect, useRef } from 'react'
import type { StreetAddress } from '@/lib/google-places/types'
import { addressSuggestions } from '@/public/google-places/address.js'
import '@/public/google-places/places.css'

export function AddressField({ label, value, onChange, onChoose, hint }: {
  label: string
  value: string
  onChange: (value: string) => void
  onChoose: (address: StreetAddress) => void
  hint?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const anchor = useRef<HTMLLabelElement>(null)
  const choose = useRef(onChoose)
  choose.current = onChoose

  useEffect(() => {
    if (!input.current || !anchor.current) return
    return addressSuggestions(input.current, anchor.current, address => choose.current(address))
  }, [])

  return (
    <div className="gp-field">
      <label ref={anchor}>{label}
        <input ref={input} value={value} maxLength={240} placeholder="Start typing your street address" onChange={event => onChange(event.target.value)} />
      </label>
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  )
}
