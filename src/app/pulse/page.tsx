import type { Metadata } from 'next'
import Backdrop from '@/components/Backdrop'
import Board from '@/pulse/Board'
import { getPulse } from '@/pulse/data'
import { site } from '@/site'
import './pulse.css'

// The page is rebuilt in the background at most every 30 minutes; visitors always get a ready page.
export const revalidate = 1800

const description = 'What the AI labs published, in a few sentences each. With the leaderboard and the papers of the day.'

export const metadata: Metadata = {
  title: `AI Pulse – ${site.name}`,
  description,
  alternates: { canonical: `${site.url}/pulse` },
  openGraph: { title: 'AI Pulse', description, url: `${site.url}/pulse`, siteName: 'one48', type: 'website' },
}

export default async function PulsePage() {
  const data = await getPulse()
  return (
    <>
      <Backdrop />
      <Board data={data} />
    </>
  )
}
