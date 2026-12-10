// The Bucketlist survey: ONE definition for the screens, the copy (English and German), the answer
// rules and the data keys. The UI renders it, the API validates against it, the export and the
// analysis script (survey/) read the same keys. Change a question here and nowhere else.
//
// Concept and reasoning: the "Survey concept" and "Survey questions" tabs of the Marketing &
// Innovation doc. Budget: about 160 seconds, hard cap 3 minutes at the median.

export const SURVEY_VERSION = 1

export type Lang = 'en' | 'de'
export type L = Record<Lang, string>

export type Opt = {
  id: string
  label: L
  /** In a multi-choice list: picking this clears the others (and vice versa). */
  exclusive?: boolean
  /** Picking this ends the survey politely (under 18). */
  endsSurvey?: boolean
}

/** Five labels, index 0 = value 1 … index 4 = value 5, and the two end captions shown under the buttons. */
export type Scale = { labels: [L, L, L, L, L]; ends: [L, L] }

export type Row = { key: string; text: L }

export type Screen =
  | { id: 'welcome'; kind: 'welcome' }
  | { id: string; kind: 'single'; key: string; q: L; options: Opt[]; shuffle?: boolean; optional?: boolean }
  | { id: string; kind: 'multi'; key: string; q: L; options: Opt[]; shuffle?: boolean; hint?: L }
  | { id: string; kind: 'scale'; key: string; q: L; scale: Scale; optional?: boolean }
  | { id: string; kind: 'grid'; q: L; rows: Row[]; scale: Scale; shuffle: boolean }
  /** Two chip rows on one screen, skippable (the phone check). */
  | { id: string; kind: 'pair'; q: L; hint: L; parts: { key: string; q: L; options: Opt[] }[] }
  /** "How often does [the situation chosen on top1] happen?" Uses FREQUENCY. */
  | { id: 'f_top'; kind: 'freqTop'; key: 'f_top'; q: L }
  /** Which saved-tool do they rely on most (skipped when ≤ 1 ticked) and how well does it solve the top problem. */
  | { id: 'solve'; kind: 'solve'; keys: { tool: 'main_tool'; rating: 'solve_main' }; qTool: L; qRating: L; scale: Scale }
  | { id: 'concept'; kind: 'concept'; intro: L; cards: { title: L; text: L; icon: 'save' | 'map' | 'now' }[] }
  | { id: 'price'; kind: 'price'; key: 'keep_plus'; intro: L; q: L; options: Opt[] }
  | { id: 'beta'; kind: 'beta'; key: 'beta_click'; q: L; yes: L; no: L; emailLabel: L; emailNote: L; send: L }
  | { id: 'thanks'; kind: 'thanks' }
  | { id: string; kind: 'text'; key: string; q: L; placeholder: L; optional: true }

export const o = (id: string, en: string, de: string, more: Partial<Opt> = {}): Opt => ({ id, label: { en, de }, ...more })
export const l = (en: string, de: string): L => ({ en, de })

// ---- Scales (values 1 … 5; the analysis converts to 0–100, 5 = 100) ---------------------------------

export const DESCRIBES: Scale = {
  labels: [
    l('Does not describe me at all', 'Trifft gar nicht zu'),
    l('Describes me slightly', 'Trifft kaum zu'),
    l('Describes me somewhat', 'Trifft teilweise zu'),
    l('Describes me very well', 'Trifft sehr zu'),
    l('Describes me completely', 'Trifft voll und ganz zu'),
  ],
  ends: [l('Not at all', 'Gar nicht'), l('Completely', 'Voll und ganz')],
}

export const FREQUENCY: Scale = {
  labels: [
    l('Less than once a month', 'Seltener als einmal im Monat'),
    l('About once a month', 'Etwa einmal im Monat'),
    l('Two or three times a month', 'Zwei- bis dreimal im Monat'),
    l('About once a week', 'Etwa einmal pro Woche'),
    l('Several times a week', 'Mehrmals pro Woche'),
  ],
  ends: [l('Rarely', 'Selten'), l('Very often', 'Sehr oft')],
}

export const SOLVES: Scale = {
  labels: [
    l('No, not at all', 'Nein, gar nicht'),
    l('A little', 'Ein wenig'),
    l('Somewhat', 'Teilweise'),
    l('Mostly', 'Größtenteils'),
    l('Yes, completely', 'Ja, vollständig'),
  ],
  ends: [l('Not at all', 'Gar nicht'), l('Completely', 'Vollständig')],
}

export const OPENNESS: Scale = {
  labels: [
    l('Not at all open', 'Gar nicht offen'),
    l('Slightly open', 'Kaum offen'),
    l('Somewhat open', 'Etwas offen'),
    l('Very open', 'Ziemlich offen'),
    l('Completely open', 'Völlig offen'),
  ],
  ends: [l('Not at all', 'Gar nicht'), l('Completely', 'Völlig')],
}

export const ANNOYANCE: Scale = {
  labels: [
    l('Not at all', 'Gar nicht'),
    l('A little', 'Ein bisschen'),
    l('Somewhat', 'Etwas'),
    l('Quite', 'Ziemlich'),
    l('Very', 'Sehr'),
  ],
  ends: [l('Not at all', 'Gar nicht'), l('Very much', 'Sehr')],
}

export const AGREE: Scale = {
  labels: [
    l('Disagree strongly', 'Stimme gar nicht zu'),
    l('Disagree', 'Stimme eher nicht zu'),
    l('Neutral', 'Neutral'),
    l('Agree', 'Stimme eher zu'),
    l('Agree strongly', 'Stimme voll zu'),
  ],
  ends: [l('Disagree', 'Nein'), l('Agree', 'Ja')],
}

// ---- Shared pieces -----------------------------------------------------------------------------------

/** The four tension statements of the Insight Score (A–C are quoted from the paper, D is a draft). */
export const TENSIONS: Row[] = [
  {
    key: 't_a',
    text: l(
      'I want to spend my limited free time at places that are truly worth it, but with endless options I end up scrolling and searching instead of enjoying.',
      'Ich möchte meine knappe Freizeit an Orten verbringen, die sich wirklich lohnen, aber bei den vielen Optionen suche und scrolle ich nur, statt etwas zu genießen.',
    ),
  },
  {
    key: 't_b',
    text: l(
      "I save places I want to try as screenshots, saved posts or lists, but when I have free time I can't find them.",
      'Ich speichere Orte, die ich ausprobieren will, als Screenshots, gespeicherte Posts oder Listen, aber wenn ich Zeit habe, finde ich sie nicht wieder.',
    ),
  },
  {
    key: 't_c',
    text: l(
      'I want recommendations that match my taste, but review platforms and AI assistants keep giving me the same tourist spots.',
      'Ich möchte Empfehlungen, die zu meinem Geschmack passen, aber Bewertungsportale und KI-Assistenten schlagen mir immer dieselben Touristenorte vor.',
    ),
  },
  {
    key: 't_d',
    text: l(
      "When I have an hour to spare, I can't find a good place that is nearby and open now, so I end up wherever is closest.",
      'Wenn ich eine Stunde Zeit habe, finde ich keinen guten Ort, der in der Nähe und jetzt geöffnet ist, und lande dort, wo es gerade am nächsten ist.',
    ),
  },
]

/**
 * Key phrases printed bold in the four statements on the "which would you most like solved" screen, so the
 * options can be told apart at a glance. Each phrase must appear verbatim in the statement.
 */
export const TENSION_BOLD: Record<string, L> = {
  t_a: { en: 'limited free time|truly worth it|scrolling and searching', de: 'knappe Freizeit|wirklich lohnen|suche und scrolle ich nur' },
  t_b: { en: 'save places|can\'t find them', de: 'speichere Orte|finde ich sie nicht wieder' },
  t_c: { en: 'match my taste|same tourist spots', de: 'zu meinem Geschmack passen|immer dieselben Touristenorte' },
  t_d: { en: 'hour to spare|nearby and open now|wherever is closest', de: 'eine Stunde Zeit|in der Nähe und jetzt geöffnet|wo es gerade am nächsten ist' },
}

/** Letters used by `top1`: a → t_a … d → t_d. */
export const TOP_IDS = ['a', 'b', 'c', 'd'] as const

export const SAVE_OPTIONS: Opt[] = [
  o('screenshots', 'Screenshots', 'Screenshots'),
  o('saved_posts', 'Saved posts (Instagram, TikTok)', 'Gespeicherte Posts (Instagram, TikTok)'),
  o('maps', 'Google Maps lists or stars', 'Google-Maps-Listen oder Sterne'),
  o('notes', 'Notes app', 'Notizen-App'),
  o('friends', 'I ask friends again', 'Ich frage Freund:innen nochmal'),
  o('none', "I don't save places", 'Ich speichere keine Orte', { exclusive: true }),
]

/** Prices of the experiment, in whole cents. Each respondent gets one at random (server side, at start). */
export const PRICE_ARMS = ['199', '299', '499'] as const
export type PriceArm = (typeof PRICE_ARMS)[number]

export const priceText = (arm: PriceArm | string, lang: Lang) => {
  const n = (Number(arm) / 100).toFixed(2)
  return lang === 'de' ? `${n.replace('.', ',')} €` : `€${n}`
}

// ---- The screens, in order ---------------------------------------------------------------------------

export const SCREENS: Screen[] = [
  { id: 'welcome', kind: 'welcome' },
  {
    id: 'age',
    kind: 'single',
    key: 'age_band',
    q: l('How old are you?', 'Wie alt bist du?'),
    options: [
      o('u18', 'Under 18', 'Unter 18', { endsSurvey: true }),
      o('18_19', '18–19', '18–19'),
      o('20_24', '20–24', '20–24'),
      o('25_29', '25–29', '25–29'),
      o('30_35', '30–35', '30–35'),
      o('36p', '36 or older', '36 oder älter'),
    ],
  },
  {
    id: 'city',
    kind: 'single',
    key: 'city',
    q: l('Where do you live most of the year?', 'Wo wohnst du die meiste Zeit des Jahres?'),
    options: [
      o('vienna', 'Vienna', 'Wien'),
      o('austria', 'Elsewhere in Austria', 'Anderswo in Österreich'),
      o('other', 'Elsewhere', 'Woanders'),
    ],
  },
  {
    id: 'status',
    kind: 'single',
    key: 'status',
    q: l('What are you doing right now?', 'Was machst du gerade?'),
    options: [
      o('student', 'Studying', 'Ich studiere'),
      o('working', 'Working', 'Ich arbeite'),
      o('both', 'Both', 'Beides'),
      o('other', 'Something else', 'Etwas anderes'),
    ],
  },
  {
    id: 'out_freq',
    kind: 'single',
    key: 'out_freq',
    q: l('How often do you go out to a café, restaurant, bar or event?', 'Wie oft gehst du in ein Café, Restaurant, eine Bar oder auf ein Event?'),
    options: [
      o('never', 'Never', 'Nie'),
      o('1_2', '1–2 times a month', '1–2 Mal im Monat'),
      o('3_4', '3–4 times a month', '3–4 Mal im Monat'),
      o('5_8', '5–8 times a month', '5–8 Mal im Monat'),
      o('9p', '9 times a month or more', '9 Mal im Monat oder öfter'),
    ],
  },
  {
    id: 'save',
    kind: 'multi',
    key: 'save',
    q: l('How do you keep places you want to try?', 'Wie merkst du dir Orte, die du ausprobieren willst?'),
    hint: l('Tick all that apply', 'Alles Zutreffende antippen'),
    shuffle: true,
    options: SAVE_OPTIONS,
  },
  {
    id: 'last_decision',
    kind: 'single',
    key: 'last_decision',
    q: l(
      'Think of the last time you had a free hour and wanted to go somewhere. What did you do?',
      'Denk an das letzte Mal, als du eine freie Stunde hattest und irgendwohin wolltest. Was hast du gemacht?',
    ),
    shuffle: true,
    options: [
      o('saved_tip', 'Went to a place I had saved', 'Bin zu einem gespeicherten Ort gegangen'),
      o('asked', 'Asked someone', 'Habe jemanden gefragt'),
      o('searched', 'Searched on Maps or social media', 'Habe auf Maps oder Social Media gesucht'),
      o('nearby', 'Went somewhere nearby', 'Bin irgendwo in der Nähe hingegangen'),
      o('asked_ai', 'Asked AI where to go', 'Habe eine KI gefragt, wohin ich gehen soll'),
      o('stayed', 'Stayed in', 'Bin zu Hause geblieben'),
    ],
  },
  {
    id: 'phone',
    kind: 'pair',
    q: l('Quick phone check', 'Kurzer Handy-Check'),
    hint: l(
      'Look at your photos, notes or saved posts. A rough guess is fine.',
      'Schau in deine Fotos, Notizen oder gespeicherten Posts. Eine grobe Schätzung reicht.',
    ),
    parts: [
      {
        key: 'saved_n',
        q: l('How many places have you saved?', 'Wie viele Orte hast du gespeichert?'),
        options: [
          o('0', 'None', 'Keine'),
          o('1_10', '1–10', '1–10'),
          o('11_30', '11–30', '11–30'),
          o('31_60', '31–60', '31–60'),
          o('60p', 'More than 60', 'Mehr als 60'),
        ],
      },
      {
        key: 'visited_share',
        q: l('How many of them have you visited?', 'Wie viele davon hast du besucht?'),
        options: [
          o('none', 'None', 'Keinen'),
          o('few', 'A few', 'Ein paar'),
          o('half', 'About half', 'Etwa die Hälfte'),
          o('most', 'Most', 'Die meisten'),
          o('nearly_all', 'Nearly all', 'Fast alle'),
        ],
      },
    ],
  },
  {
    id: 'tension',
    kind: 'grid',
    q: l('How well does each of these describe you?', 'Wie gut passt jede Aussage zu dir?'),
    rows: TENSIONS,
    scale: DESCRIBES,
    shuffle: true,
  },
  {
    id: 'top1',
    kind: 'single',
    key: 'top1',
    q: l('Which of these would you most like to see solved?', 'Welches davon würdest du am liebsten gelöst haben?'),
    shuffle: true,
    options: TENSIONS.map((t, i) => ({ id: TOP_IDS[i], label: t.text })),
  },
  { id: 'f_top', kind: 'freqTop', key: 'f_top', q: l('How often does this happen to you?', 'Wie oft passiert dir das?') },
  {
    id: 'solve',
    kind: 'solve',
    keys: { tool: 'main_tool', rating: 'solve_main' },
    qTool: l('Which of these do you rely on most?', 'Worauf verlässt du dich am meisten?'),
    qRating: l(
      'Do you feel you already do something that solves the problem you just picked?',
      'Hast du das Gefühl, schon etwas zu tun, das das Problem löst, das du gerade gewählt hast?',
    ),
    scale: SOLVES,
  },
  {
    id: 'pay',
    kind: 'scale',
    key: 'pay_open',
    q: l(
      'How open would you be to paying for something that solves this?',
      'Wie offen wärst du dafür, für eine Lösung dieses Problems zu bezahlen?',
    ),
    scale: OPENNESS,
  },
  {
    id: 'friction',
    kind: 'grid',
    q: l('How much does each step annoy you?', 'Wie sehr nervt dich jeder dieser Schritte?'),
    rows: [
      { key: 'fr_find', text: l('Finding new tips', 'Neue Tipps finden') },
      { key: 'fr_save', text: l('Saving them', 'Sie speichern') },
      { key: 'fr_decide', text: l("Finding the right one when I'm free", 'Den richtigen finden, wenn ich Zeit habe') },
      { key: 'fr_go', text: l('Getting there and finding it open', 'Hinkommen und feststellen, dass es offen ist') },
      { key: 'fr_after', text: l('Remembering whether it was good', 'Mich erinnern, ob es gut war') },
    ],
    scale: ANNOYANCE,
    shuffle: false,
  },
  {
    id: 'concept',
    kind: 'concept',
    intro: l("Here's the idea we're testing", 'Das ist die Idee, die wir testen'),
    cards: [
      {
        icon: 'save',
        title: l('Save a tip in seconds', 'Tipp in Sekunden speichern'),
        text: l(
          'Share a reel or a screenshot. Bucketlist recognises the place and remembers who recommended it.',
          'Teile ein Reel oder einen Screenshot. Bucketlist erkennt den Ort und merkt sich, wer ihn empfohlen hat.',
        ),
      },
      {
        icon: 'map',
        title: l('Everything on one map', 'Alles auf einer Karte'),
        text: l(
          'Every saved place on your map, with the friend or creator behind the tip.',
          'Jeder gespeicherte Ort auf deiner Karte, mit der Freundin oder dem Creator hinter dem Tipp.',
        ),
      },
      {
        icon: 'now',
        title: l('Now: 2–3 places that fit', 'Jetzt: 2–3 Orte, die passen'),
        text: l(
          'Free for an hour? Tap Now and get places from your tips that are close and open.',
          'Eine Stunde frei? Tippe auf Jetzt und bekomme Orte aus deinen Tipps, die nah und geöffnet sind.',
        ),
      },
    ],
  },
  {
    id: 'c_weekly',
    kind: 'scale',
    key: 'c_weekly',
    q: l('I would use this at least once a week.', 'Ich würde das mindestens einmal pro Woche nutzen.'),
    scale: AGREE,
  },
  {
    id: 'stop',
    kind: 'multi',
    key: 'stop',
    q: l('What would stop you from using it?', 'Was würde dich davon abhalten?'),
    hint: l('Tick all that apply', 'Alles Zutreffende antippen'),
    shuffle: true,
    options: [
      o('effort', 'Saving takes too much effort', 'Speichern wäre mir zu aufwendig'),
      o('privacy', 'Privacy or location', 'Datenschutz oder Standort'),
      o('maps', 'I already use Google Maps', 'Ich nutze schon Google Maps'),
      o('forget', "I'd forget to open it", 'Ich würde vergessen, die App zu öffnen'),
      o('tips', 'Not enough tips from people I trust', 'Zu wenige Tipps von Leuten, denen ich vertraue'),
      o('price', 'The price', 'Der Preis'),
      o('other', 'Something else', 'Etwas anderes'),
      o('nothing', 'Nothing', 'Nichts', { exclusive: true }),
    ],
  },
  {
    id: 'price',
    kind: 'price',
    key: 'keep_plus',
    intro: l(
      'Free for 14 days. Then: free with limits, or Plus with unlimited places and lists.',
      '14 Tage kostenlos. Danach: gratis mit Limits, oder Plus mit unbegrenzten Orten und Listen.',
    ),
    q: l('Plus costs {price} a month. Would you keep it?', 'Plus kostet {price} im Monat. Würdest du es behalten?'),
    options: [o('yes', 'Yes', 'Ja'), o('maybe', 'Maybe', 'Vielleicht'), o('no', 'No', 'Nein')],
  },
  {
    id: 'beta',
    kind: 'beta',
    key: 'beta_click',
    q: l('Want a spot in the Vienna beta this spring?', 'Lust auf einen Platz in der Wiener Beta im Frühling?'),
    yes: l('Count me in', 'Bin dabei'),
    no: l('No thanks', 'Nein danke'),
    emailLabel: l('Your e-mail', 'Deine E-Mail'),
    emailNote: l('Stored separately from your answers.', 'Wird getrennt von deinen Antworten gespeichert.'),
    send: l('Send', 'Senden'),
  },
  { id: 'thanks', kind: 'thanks' },
]

/** Optional block, offered on the thanks screen ("2 more minutes"). Unscored context. */
export const EXTRA_SCREENS: Screen[] = [
  {
    id: 'e_top2',
    kind: 'single',
    key: 'top2',
    q: l('And which one comes second?', 'Und welches kommt an zweiter Stelle?'),
    shuffle: true,
    options: TENSIONS.map((t, i) => ({ id: TOP_IDS[i], label: t.text })),
  },
  {
    id: 'e_disc',
    kind: 'multi',
    key: 'disc',
    q: l('Where do you find new places?', 'Wo findest du neue Orte?'),
    hint: l('Tick all that apply', 'Alles Zutreffende antippen'),
    shuffle: true,
    options: [
      o('instagram', 'Instagram', 'Instagram'),
      o('tiktok', 'TikTok', 'TikTok'),
      o('friends', 'Friends', 'Freund:innen'),
      o('maps', 'Google Maps', 'Google Maps'),
      o('reviews', 'Review sites', 'Bewertungsportale'),
      o('ai', 'AI assistants', 'KI-Assistenten'),
      o('walking', 'Walking by', 'Beim Vorbeigehen'),
      o('other', 'Somewhere else', 'Anderswo'),
    ],
  },
  {
    id: 'e_origin',
    kind: 'single',
    key: 'origin',
    q: l('Where are you from?', 'Woher kommst du?'),
    options: [o('at', 'Austria', 'Österreich'), o('eu', 'Another EU country', 'Anderes EU-Land'), o('non_eu', 'Outside the EU', 'Außerhalb der EU')],
  },
  {
    id: 'e_new',
    kind: 'single',
    key: 'new_in_city',
    q: l('Is your city new to you (less than a year)?', 'Ist deine Stadt neu für dich (weniger als ein Jahr)?'),
    options: [o('yes', 'Yes', 'Ja'), o('no', 'No', 'Nein')],
  },
  {
    id: 'e_trips',
    kind: 'single',
    key: 'trips',
    q: l('How many city trips do you take a year?', 'Wie viele Städtetrips machst du pro Jahr?'),
    options: [o('0', 'None', 'Keine'), o('1', 'One', 'Einen'), o('2_3', '2–3', '2–3'), o('4_6', '4–6', '4–6'), o('7p', '7 or more', '7 oder mehr')],
  },
  {
    id: 'e_spend',
    kind: 'single',
    key: 'spend',
    q: l('Roughly how much do you spend per month on going out?', 'Wie viel gibst du ungefähr pro Monat fürs Ausgehen aus?'),
    options: [
      o('u50', 'Under €50', 'Unter 50 €'),
      o('50_100', '€50–100', '50–100 €'),
      o('100_200', '€100–200', '100–200 €'),
      o('200_300', '€200–300', '200–300 €'),
      o('300p', 'Over €300', 'Über 300 €'),
    ],
  },
  {
    id: 'e_today',
    kind: 'text',
    key: 'e_today',
    q: l('What do you do today when you have a free hour and no plan?', 'Was machst du heute, wenn du eine freie Stunde und keinen Plan hast?'),
    placeholder: l('A sentence is enough', 'Ein Satz reicht'),
    optional: true,
  },
  {
    id: 'e_nopay',
    kind: 'text',
    key: 'e_nopay',
    q: l('Why would you not pay anything to solve this?', 'Warum würdest du gar nichts dafür bezahlen?'),
    placeholder: l('A sentence is enough', 'Ein Satz reicht'),
    optional: true,
  },
  {
    id: 'e_must',
    kind: 'text',
    key: 'e_must',
    q: l(
      'What is the one thing such an app would have to do for you to use it every week?',
      'Was müsste so eine App unbedingt können, damit du sie jede Woche nutzt?',
    ),
    placeholder: l('A sentence is enough', 'Ein Satz reicht'),
    optional: true,
  },
]

/** `e_nopay` is only shown when pay_open was 1 ("Not at all open"). */
export const EXTRA_CONDITIONS: Record<string, { key: string; equals: number }> = {
  e_nopay: { key: 'pay_open', equals: 1 },
}

// ---- Copy of the fixed screens -----------------------------------------------------------------------

export const COPY = {
  welcome: {
    title: l('Where do you go when you have a free hour?', 'Wohin gehst du, wenn du eine freie Stunde hast?'),
    lead: l(
      'Under 3 minutes. Anonymous. A course project at WU Vienna (Marketing & Innovation).',
      'Unter 3 Minuten. Anonym. Ein Kursprojekt an der WU Wien (Marketing & Innovation).',
    ),
    start: l('Start', "Los geht's"),
  },
  under18: l(
    'Thanks for your interest! This survey is for people aged 18 and over.',
    'Danke für dein Interesse! Diese Umfrage ist für Personen ab 18 Jahren.',
  ),
  next: l('Next', 'Weiter'),
  skip: l('Skip', 'Überspringen'),
  back: l('Back', 'Zurück'),
  minLeft: l('about {n} min left', 'noch etwa {n} Min.'),
  lessThanMin: l('under a minute left', 'noch unter einer Minute'),
  thanks: {
    title: l('Thank you!', 'Danke dir!'),
    lead: l('Your answers are in. Here is what they say about you.', 'Deine Antworten sind angekommen. Das sagen sie über dich.'),
    group: l('Everyone so far', 'Alle bisher'),
    you: l('You', 'Du'),
    share: l('Share with a friend', 'Mit Freund:innen teilen'),
    shareText: l(
      'A 3-minute survey about finding places when you are free:',
      'Eine 3-Minuten-Umfrage darüber, wie man Orte findet, wenn man Zeit hat:',
    ),
    copied: l('Link copied', 'Link kopiert'),
    more: l('2 more minutes?', 'Noch 2 Minuten?'),
    moreLead: l('A few extra questions make the results sharper.', 'Ein paar Zusatzfragen machen die Ergebnisse genauer.'),
    moreYes: l('Yes, gladly', 'Ja, gern'),
    moreNo: l("No, I'm done", 'Nein, fertig'),
    done: l('All done, thank you!', 'Alles erledigt, danke!'),
  },
  /** Result lines on the thanks screen. {x} placeholders are filled by the UI. */
  result: {
    saved: l('Saved vs. visited', 'Gespeichert vs. besucht'),
    topProblem: l('The situation you want solved most', 'Das Problem, das du am liebsten gelöst hättest'),
    tension: l('How much it describes you', 'Wie sehr es auf dich zutrifft'),
  },
  resume: {
    title: l('Welcome back', 'Willkommen zurück'),
    text: l('You started this survey before. Continue where you stopped?', 'Du hast diese Umfrage schon begonnen. Dort weitermachen, wo du aufgehört hast?'),
    yes: l('Continue', 'Weiter'),
    no: l('Start again', 'Neu starten'),
  },
  error: l('Something went wrong. Your answers are kept; we try again.', 'Etwas ist schiefgelaufen. Deine Antworten bleiben erhalten, wir versuchen es erneut.'),
}

// ---- Answer rules (used by the API; derived from the screens) ---------------------------------------

export type AnswerSpec =
  | { type: 'option'; allowed: string[] }
  | { type: 'options'; allowed: string[]; max: number }
  | { type: 'int'; min: number; max: number }
  | { type: 'text'; max: number }

/** All keys a client may write into `answers`, with what each may hold. Anything else is dropped. */
export function answerSpecs(): Record<string, AnswerSpec> {
  const specs: Record<string, AnswerSpec> = {}
  const scale = (key: string) => (specs[key] = { type: 'int', min: 1, max: 5 })
  for (const s of [...SCREENS, ...EXTRA_SCREENS]) {
    if (s.kind === 'single') specs[s.key] = { type: 'option', allowed: s.options.map((x) => x.id) }
    else if (s.kind === 'multi') specs[s.key] = { type: 'options', allowed: s.options.map((x) => x.id), max: s.options.length }
    else if (s.kind === 'scale') scale(s.key)
    else if (s.kind === 'grid') s.rows.forEach((r) => scale(r.key))
    else if (s.kind === 'pair') s.parts.forEach((p) => (specs[p.key] = { type: 'option', allowed: p.options.map((x) => x.id) }))
    else if (s.kind === 'freqTop') scale(s.key)
    else if (s.kind === 'solve') {
      scale(s.keys.rating)
      specs[s.keys.tool] = { type: 'option', allowed: [...SAVE_OPTIONS.map((x) => x.id)] }
    } else if (s.kind === 'price') specs[s.key] = { type: 'option', allowed: s.options.map((x) => x.id) }
    else if (s.kind === 'beta') specs[s.key] = { type: 'option', allowed: ['yes', 'no'] }
    else if (s.kind === 'text') specs[s.key] = { type: 'text', max: 600 }
  }
  return specs
}

export const SCREEN_IDS = [...SCREENS, ...EXTRA_SCREENS].map((s) => s.id)

/** `src` tags in links: ?s=m1 … Lower case letters, digits, dash, underscore, at most 24. */
export const SOURCE_RE = /^[a-z0-9_-]{1,24}$/

/** The token that names a response document: 32 hex characters (128 bits), made in the browser or on the server. */
export const TOKEN_RE = /^[0-9a-f]{32}$/

// ---- Chat mode ---------------------------------------------------------------------------------
// The survey reads like a chat: a short reply after each answer that fits what the person said and
// leads into the next question. After the screens in AI_AFTER the reply comes from the model
// (POST /api/survey/chat); when that is slow, off or refused, one of these static lines is used, so
// the flow never waits on it. No reply after the concept: the price test and the beta tap must not be
// primed (stop, price, beta, thanks and the optional block stay static, no model involved).

/** Screens after whose answer the model may reply. */
export const AI_AFTER = [
  'status',
  'out_freq',
  'save',
  'last_decision',
  'phone',
  'tension',
  'top1',
  'f_top',
  'solve',
  'pay',
  'friction',
] as const

/** Hard limits for one respondent and per reply. */
export const CHAT_LIMITS = { timeoutMs: 2800, maxReplies: AI_AFTER.length, maxChars: 140 } as const

/** Static replies, used when the model is unavailable. Neutral: they never judge an answer. */
export const CHAT_FALLBACK: Record<(typeof AI_AFTER)[number], L[]> = {
  status: [
    l('Thanks, that helps me picture your week.', 'Danke, so kann ich mir deine Woche besser vorstellen.'),
    l('Got it. Now a bit about going out.', 'Alles klar. Jetzt ein bisschen zum Ausgehen.'),
  ],
  out_freq: [
    l('Okay, noted. Next: how you keep track of places.', 'Okay, notiert. Als Nächstes: wie du dir Orte merkst.'),
    l('Thanks. Let’s look at how you save places.', 'Danke. Schauen wir, wie du Orte speicherst.'),
  ],
  save: [
    l('That’s a useful picture. Let’s go to a real example.', 'Das ist ein gutes Bild. Gehen wir zu einem echten Beispiel.'),
    l('Thanks. Now think of one concrete time.', 'Danke. Denk jetzt an ein konkretes Mal.'),
  ],
  last_decision: [
    l('Thanks. A quick look at your phone next.', 'Danke. Als Nächstes ein kurzer Blick aufs Handy.'),
    l('Got it. One quick check on your phone.', 'Alles klar. Ein kurzer Check auf deinem Handy.'),
  ],
  phone: [
    l('Thanks. Now a few statements to rate.', 'Danke. Jetzt ein paar Aussagen zum Bewerten.'),
    l('Good, that’s the factual part done.', 'Gut, der Faktenteil ist geschafft.'),
  ],
  tension: [
    l('Thanks. Which of these matters most to you?', 'Danke. Welche davon ist dir am wichtigsten?'),
    l('Okay. Let’s narrow it down to one.', 'Okay. Grenzen wir es auf eine ein.'),
  ],
  top1: [
    l('Noted. A question about that one.', 'Notiert. Eine Frage zu genau dieser.'),
    l('Okay, let’s stay with that one.', 'Okay, bleiben wir bei dieser.'),
  ],
  f_top: [
    l('Thanks. And how do you deal with it today?', 'Danke. Und wie gehst du heute damit um?'),
    l('Got it. Now to what you use today.', 'Alles klar. Jetzt zu dem, was du heute nutzt.'),
  ],
  solve: [
    l('Thanks. One question about paying for a fix.', 'Danke. Eine Frage dazu, ob du für eine Lösung zahlen würdest.'),
    l('Okay. Next, about solutions in general.', 'Okay. Als Nächstes zu Lösungen allgemein.'),
  ],
  pay: [
    l('Thanks. Last block before an idea: the steps in between.', 'Danke. Noch ein Block, dann kommt eine Idee: die Schritte dazwischen.'),
    l('Okay. Let’s look at the steps from idea to visit.', 'Okay. Schauen wir auf die Schritte von der Idee zum Besuch.'),
  ],
  friction: [
    l('Thanks, that was the main part. Now an idea to react to.', 'Danke, das war der Hauptteil. Jetzt eine Idee zum Reagieren.'),
    l('Got it. Now something to react to.', 'Alles klar. Jetzt etwas zum Reagieren.'),
  ],
}

export const CHAT_COPY = {
  intro: l(
    'Hi! A quick chat about how you find places. Just tap, it takes under 3 minutes.',
    'Hi! Ein kurzer Chat darüber, wie du Orte findest. Du musst nur tippen, dauert unter 3 Minuten.',
  ),
  typing: l('typing', 'schreibt'),
  you: l('You', 'Du'),
} as const
