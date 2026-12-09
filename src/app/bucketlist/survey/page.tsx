import type { Metadata } from 'next'
import Survey from './Survey'

const url = 'https://www.one48.de/bucketlist/survey'
const title = 'Where do you go when you have a free hour? | Bucketlist survey'
const description =
  'A quick, anonymous survey for a WU Vienna course project. Takes under 3 minutes. Unter 3 Minuten, anonym.'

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
