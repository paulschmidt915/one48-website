import type { L, Lang } from '@/lib/survey/definition'

/** The few UI strings definition.ts does not carry. */
export const UI = {
  saved: { en: 'Saved', de: 'Gespeichert' },
  visited: { en: 'Visited', de: 'Besucht' },
  language: { en: 'Language', de: 'Sprache' },
  sending: { en: 'Sending…', de: 'Wird gesendet…' },
  emailInvalid: { en: 'Please enter a valid e-mail address.', de: 'Bitte gib eine gültige E-Mail-Adresse ein.' },
  progress: { en: 'Progress', de: 'Fortschritt' },
  tryAgain: { en: 'Try again', de: 'Nochmal versuchen' },
} satisfies Record<string, L>

export const tr = (x: L, lang: Lang) => x[lang]
