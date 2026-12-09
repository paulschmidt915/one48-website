'use client'

import { COPY, type Lang } from '@/lib/survey/definition'
import { Button, Screen, t, useHeadingFocus } from '../ui'

export function Resume({ lang, onChoose }: { lang: Lang; onChoose: (yes: boolean) => void }) {
  const ref = useHeadingFocus<HTMLHeadingElement>()
  return (
    <Screen
      centered
      footer={
        <>
          <Button onClick={() => onChoose(true)}>{t(COPY.resume.yes, lang)}</Button>
          <Button kind="ghost" onClick={() => onChoose(false)}>{t(COPY.resume.no, lang)}</Button>
        </>
      }
    >
      <div className="sv-hero">
        <div className="sv-blob sv-blob--brume">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/survey/location.svg" alt="" width={140} height={140} />
        </div>
        <h1 ref={ref} tabIndex={-1} className="sv-h sv-h--xl">{t(COPY.resume.title, lang)}</h1>
        <p className="sv-lead">{t(COPY.resume.text, lang)}</p>
      </div>
    </Screen>
  )
}
