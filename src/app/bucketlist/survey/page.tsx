import type { Metadata } from 'next'
import Survey from './Survey'

const url = 'https://www.one48.de/bucketlist/survey'
const title = 'Quick chat about how you spend your free time'
const description = 'Just 3 minutes, anonymous. A WU Vienna course project. Auch auf Deutsch.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  robots: { index: false },
  openGraph: { title, description, url, siteName: 'Bucketlist', type: 'website' },
  twitter: { card: 'summary_large_image', title, description },
}

export default function SurveyPage() {
  return <Survey />
}
