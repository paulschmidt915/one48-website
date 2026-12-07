// Small pieces shared by the buckets.

import { useEffect, useRef, useState } from 'react'
import { maker, openLine } from './makers'

export function Bucket({
  title,
  href,
  unit,
  children,
  className,
}: {
  title: string
  href?: string
  unit?: string
  children?: React.ReactNode
  className?: string
}) {
  return (
    <section className={`bucket ${className ?? ''}`}>
      <h2 className="bucket-head">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {title}
            <span className="bucket-arrow" aria-hidden>
              ↗
            </span>
          </a>
        ) : (
          title
        )}
        {unit && <span className="bucket-unit">{unit}</span>}
      </h2>
      {children}
    </section>
  )
}

const neutral = '#9aa3ae'
export const labColor = (lab: string | null) => (lab === 'open' ? openLine.color : (lab && maker[lab]?.color) || neutral)
export const labLabel = (lab: string | null, org = '') => (lab === 'open' ? openLine.name : (lab && maker[lab]?.name) || org)

/** The lab's colour; grey for labs without one. */
export function Dot({ lab }: { lab: string | null }) {
  return <span className="dot" style={{ background: labColor(lab) }} aria-hidden />
}

const usd = (n: number) => (n >= 10 ? String(Math.round(n)) : n >= 1 ? String(+n.toFixed(2)) : n.toFixed(2))

/** "$8 / $40": US$ per million tokens in and out. */
export const price = (p: { in: number; out: number } | null) => (p ? `$${usd(p.in)} / $${usd(p.out)}` : '')

/** "1M", "262K". */
export const tokens = (n: number | null) =>
  !n ? '' : n >= 1e6 ? `${Math.floor((n / 1e6) * 10) / 10}M`.replace('.0M', 'M') : `${Math.round(n / 1000)}K`

const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Vienna' })
export const shortDate = (iso: string) => short.format(new Date(iso))

/** An element's size, kept up to date: charts draw to the space they get. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

