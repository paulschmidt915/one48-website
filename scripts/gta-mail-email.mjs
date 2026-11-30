// A one-off e-mail to the people who played GTA WU: thanks, a few lines about me, my other
// projects and an invitation to the newsletter. Sent by scripts/gta-mail.mjs.

import { button, footerLink, h1, layout, newsletter } from '../src/lib/newsletter.ts'

const ink = '#10131a'
const muted = '#5f6573'
const soft = '#8a909c'

const projects = [
  { logo: 'emergence', name: 'Emergence', text: 'Mein Podcast auf Deutsch: was KI für Arbeit und Gesellschaft bedeutet.' },
  { logo: 'nextup', name: 'Nextup', text: 'To-dos, Kalender und Lernkarten fürs Studium in einer App.' },
  { logo: 'bunch', name: 'Bunch', text: 'Partyspiele fürs Handy: mit Code beitreten und live zusammen spielen.' },
  { logo: 'insel', name: 'Insel der Agenten', text: 'Sieben KI-Agenten auf einer Insel, keiner steuert sie. Was passiert?' },
]

/** The e-mail, with images and links on `site` (the live site, or a local dev server for a preview). */
export function gtaEmail(site = newsletter.siteUrl) {
  const subject = 'Cool, dass du GTA WU gespielt hast!'
  const previewText = 'Hat es dir gefallen? Ein paar Zeilen von dem, der es gebaut hat.'
  const all = `${site}/#projects`
  const signUp = `${site}/blog#subscribe`
  const game = `${site}/campus/`

  const p = (inner, style = '') => `<p style="margin:0 0 16px;${style}">${inner}</p>`
  const h2 = (inner) =>
    `<h2 style="margin:0 0 10px;font-size:24px;line-height:1.15;font-weight:500;letter-spacing:-0.03em;color:${ink};">${inner}</h2>`
  const rule = `<div style="height:1px;line-height:1px;font-size:1px;background-color:rgba(16,19,26,0.1);margin:30px 0;">&nbsp;</div>`

  const rows = projects
    .map(
      (x) => `<tr>
        <td width="56" valign="top" style="padding:0 14px 16px 0;">
          <a href="${all}"><img src="${site}/email/${x.logo}.jpg" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border-radius:14px;"></a>
        </td>
        <td valign="top" style="padding:0 0 16px;">
          <a href="${all}" style="text-decoration:none;color:${ink};font-size:16px;font-weight:600;letter-spacing:-0.015em;line-height:1.3;">${x.name}</a>
          <div style="font-size:15px;line-height:1.45;color:${muted};padding-top:2px;">${x.text}</div>
        </td>
      </tr>`
    )
    .join('')

  const body = `
    <a href="${game}"><img src="${site}/email/gta-wu.jpg" width="88" height="88" alt="GTA WU" style="display:block;width:88px;height:88px;border-radius:22px;margin:0 0 26px;"></a>
    ${h1('Cool, dass du GTA WU gespielt hast!')}
    ${p('Hat es dir gefallen? Schreib mir gern zurück, was gut war und was dich genervt hat. Ich lese jede Antwort selbst.', `font-size:19px;line-height:1.5;color:${ink};`)}
    ${p(`Und falls da beim Leaderboard noch was geht: <a href="${game}" style="color:${ink};text-decoration:underline;text-underline-offset:3px;">noch eine Runde spielen</a>.`, 'margin:0;')}

    ${rule}

    ${h2('Kurz zu mir')}
    ${p('Ich bin Paul, 27, und studiere an der WU. Nebenbei bringe ich bei Bertelsmann KI in den Arbeitsalltag und baue in meiner Freizeit eigene Apps.')}
    ${p('GTA WU ist entstanden, weil ich wissen wollte, wie weit man mit KI kommt, wenn man einfach loslegt: ein ganzes Spiel über den Campus, den wir alle kennen, mit sieben Minispielen, ECTS und Leaderboard. Und ehrlich gesagt auch, weil die Prüfungszeit ein bisschen Ablenkung verträgt.', 'margin:0;')}

    ${rule}

    ${h2('Was ich sonst baue')}
    ${p('GTA WU ist nicht mein einziges Projekt. Alle findest du auf meiner Website, hier ein paar davon:', 'margin:0 0 22px;')}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
    <p style="margin:2px 0 0;font-size:16px;font-weight:500;"><a href="${all}" style="color:${ink};text-decoration:underline;text-underline-offset:3px;">Alle Projekte ansehen &rarr;</a></p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:34px 0 0;"><tr><td style="padding:24px 22px 26px;border-radius:20px;background-color:#eef1f5;background-color:rgba(16,19,26,0.045);">
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:${soft};">Newsletter</p>
      <p style="margin:0 0 8px;font-size:24px;line-height:1.15;font-weight:500;letter-spacing:-0.03em;color:${ink};">Klingt interessant?</p>
      <p style="margin:0 0 20px;font-size:16px;line-height:1.5;color:${muted};">Wenn ich etwas Neues baue oder schreibe, erfährst du es als Erstes. Ich würde mich wirklich freuen, wenn du dich anmeldest. Kein Spam, jederzeit abbestellbar.</p>
      ${button(signUp, 'Zum Newsletter anmelden', true)}
    </td></tr></table>

    <p style="margin:32px 0 0;color:${ink};">Danke fürs Spielen!<br>Paul</p>`

  const html = layout({
    lang: 'de',
    preview: previewText,
    body,
    footer: `Du bekommst diese E-Mail einmalig, weil du GTA WU gespielt hast. Ohne Anmeldung zum Newsletter schreibe ich dir nicht noch einmal.<br>
      Paul Schmidt · Wien · ${footerLink(`${site}/legal`, 'Impressum &amp; Datenschutz')}`,
  })

  const text = `Cool, dass du GTA WU gespielt hast!

Hat es dir gefallen? Schreib mir gern zurück, was gut war und was dich genervt hat. Ich lese jede Antwort selbst.
Noch eine Runde: ${game}

Kurz zu mir
Ich bin Paul, 27, und studiere an der WU. Nebenbei bringe ich bei Bertelsmann KI in den Arbeitsalltag und baue in meiner Freizeit eigene Apps.
GTA WU ist entstanden, weil ich wissen wollte, wie weit man mit KI kommt, wenn man einfach loslegt: ein ganzes Spiel über den Campus, den wir alle kennen, mit sieben Minispielen, ECTS und Leaderboard. Und ehrlich gesagt auch, weil die Prüfungszeit ein bisschen Ablenkung verträgt.

Was ich sonst baue
${projects.map((x) => `- ${x.name}: ${x.text}`).join('\n')}
Alle Projekte: ${all}

Newsletter
Wenn ich etwas Neues baue oder schreibe, erfährst du es als Erstes. Ich würde mich wirklich freuen, wenn du dich anmeldest: ${signUp}

Danke fürs Spielen!
Paul

Du bekommst diese E-Mail einmalig, weil du GTA WU gespielt hast. Ohne Anmeldung zum Newsletter schreibe ich dir nicht noch einmal.
Impressum & Datenschutz: ${site}/legal`

  return { subject, previewText, html, text }
}
