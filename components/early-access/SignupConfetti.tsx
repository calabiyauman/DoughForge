'use client'

import { useEffect, useRef } from 'react'
import styles from './early-access.module.css'

const COLORS = ['#f0b429', '#e07a5f', '#344ddb', '#fff3cf', '#7dcea0', '#f4a7b9']
const COUNT = 72
const DURATION_MS = 2200

type Piece = {
  x: number
  y: number
  vx: number
  vy: number
  spin: number
  angle: number
  size: number
  color: string
}

// A short burst after someone joins. It stays out of the way of clicks and screen readers.
export function SignupConfetti({ active }: { active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!active) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const node = canvas.current
    const context = node?.getContext('2d')
    if (!node || !context) return

    const fit = () => {
      node.width = window.innerWidth
      node.height = window.innerHeight
    }
    fit()

    const pieces: Piece[] = Array.from({ length: COUNT }, () => ({
      x: Math.random() * node.width,
      y: -20 - Math.random() * node.height * 0.35,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 2.2 + Math.random() * 2.8,
      spin: (Math.random() - 0.5) * 0.25,
      angle: Math.random() * Math.PI,
      size: 6 + Math.random() * 6,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
    }))

    // Start the clock on the first frame, so a delayed paint still gets the full burst.
    let started = 0
    let frame = 0
    const draw = (now: number) => {
      if (!started) started = now
      const elapsed = now - started
      context.clearRect(0, 0, node.width, node.height)
      for (const piece of pieces) {
        piece.x += piece.vx
        piece.y += piece.vy
        piece.angle += piece.spin
        context.save()
        context.translate(piece.x, piece.y)
        context.rotate(piece.angle)
        context.globalAlpha = Math.max(0, 1 - elapsed / DURATION_MS)
        context.fillStyle = piece.color
        context.fillRect(-piece.size / 2, -piece.size / 3, piece.size, piece.size * 0.55)
        context.restore()
      }
      if (elapsed < DURATION_MS) frame = requestAnimationFrame(draw)
      else context.clearRect(0, 0, node.width, node.height)
    }
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', fit)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fit)
    }
  }, [active])

  if (!active) return null
  return <canvas ref={canvas} className={styles.confetti} aria-hidden="true" />
}
