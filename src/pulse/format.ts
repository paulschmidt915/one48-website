// Dates for the news list.

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Vienna' })
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Vienna' })

/** "now", "12m", "5h", "3d", or "24 Nov" for anything older than a week. */
export function ago(iso: string | null, now: number): string {
  if (!iso) return ''
  const s = (now - Date.parse(iso)) / 1000
  if (s < 60 * 5) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return day.format(new Date(iso))
}

const ymd = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vienna' }).format(new Date(t))

/** Heading for a day in the timeline. */
export function dayLabel(iso: string, now: number): string {
  const d = ymd(Date.parse(iso))
  if (d === ymd(now)) return 'Today'
  if (d === ymd(now - 86400_000)) return 'Yesterday'
  return weekday.format(new Date(iso))
}
export const dayKey = (iso: string) => ymd(Date.parse(iso))
