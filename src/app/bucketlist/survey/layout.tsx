import type { Viewport } from 'next'
import { Kalnia } from 'next/font/google'
import './survey.css'

// Manrope comes from the parent bucketlist layout; the survey adds Kalnia for headlines and big numbers.
const kalnia = Kalnia({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-kalnia', display: 'swap' })

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FAF7F0',
  interactiveWidget: 'resizes-content',
}

export default function SurveyLayout({ children }: { children: React.ReactNode }) {
  return <div className={kalnia.variable}>{children}</div>
}
