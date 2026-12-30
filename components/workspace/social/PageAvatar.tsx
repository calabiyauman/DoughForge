'use client'

import { useState } from 'react'
import styles from './social.module.css'

export function PageAvatar({ name, picture }: { name: string; picture: string }) {
  const [broken, setBroken] = useState(false)
  if (!picture || broken) return <span className={styles.avatar} aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>
  return <img className={styles.avatar} src={picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}
