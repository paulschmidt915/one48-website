'use client'

import { useId, useRef, useState } from 'react'
import { COPY, type Screen as Def } from '@/lib/survey/definition'
import { sendBeta } from '../api'
import { UI } from '../copy'
import { Button, Footer, t } from '../ui'
import { Frame, type DockProps } from './Frame'

type TextDef = Extract<Def, { kind: 'text' }>

/** Optional free text: the only textarea of the survey. */
export function TextDock({ screen, ctx }: { screen: TextDef; ctx: DockProps['ctx'] }) {
  const { lang, answers } = ctx
  const [text, setText] = useState(typeof answers[screen.key] === 'string' ? (answers[screen.key] as string) : '')
  const id = useId()
  const valid = text.trim().length > 0
  return (
    <Frame actions={<Footer lang={lang} nextDisabled={!valid} onNext={() => ctx.advance({ [screen.key]: text.trim() })} onSkip={() => ctx.advance()} />}>
      <label htmlFor={id} className="sv-sr">{t(screen.q, lang)}</label>
      <textarea
        id={id}
        className="sv-input sv-textarea sv-textarea--dock"
        value={text}
        maxLength={600}
        rows={3}
        placeholder={t(screen.placeholder, lang)}
        onChange={(e) => {
          setText(e.target.value)
          ctx.answer({ [screen.key]: e.target.value }, { queue: false })
        }}
      />
    </Frame>
  )
}

type BetaDef = Extract<Def, { kind: 'beta' }>
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The e-mail step after "yes": stored separately from the answers (POST /api/survey/beta). */
export function BetaEmailDock({ screen, ctx }: { screen: BetaDef; ctx: DockProps['ctx'] }) {
  const { lang } = ctx
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const trap = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const noteId = useId()
  const valid = EMAIL_RE.test(email.trim()) && email.trim().length <= 254

  const send = async () => {
    if (busy) return
    if (!valid) return setMsg(t(UI.emailInvalid, lang))
    setBusy(true)
    setMsg('')
    try {
      await sendBeta({ email: email.trim(), lang, src: ctx.src || undefined, website: trap.current?.value || undefined })
      ctx.advance({ [screen.key]: 'yes' })
    } catch {
      setBusy(false)
      setMsg(t(COPY.error, lang))
    }
  }
  return (
    <Frame
      actions={
        <>
          <Button busy={busy} disabled={!valid} onClick={() => void send()}>
            {busy ? t(UI.sending, lang) : t(screen.send, lang)}
          </Button>
          <Footer lang={lang} hideNext onSkip={() => ctx.advance({ [screen.key]: 'yes' })} />
        </>
      }
    >
      <label htmlFor={inputId} className="sv-sr">{t(screen.emailLabel, lang)}</label>
      <input
        id={inputId}
        className="sv-input"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        value={email}
        aria-describedby={noteId}
        onChange={(e) => setEmail(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void send()
          }
        }}
      />
      <p id={noteId} className="sv-note">{t(screen.emailNote, lang)}</p>
      <p className="sv-error" role="status" aria-live="polite">{msg}</p>
      <div className="sv-trap" aria-hidden="true">
        <input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
    </Frame>
  )
}
