# AI Pulse (one48.de/pulse)

Stand: 30.11.2026. Aus der Murmel-Notiz „Dashboard für KI-News“.

## Was die Seite ist

Eine Seite für alle, ohne Einstellungen. Drei Bereiche:

| Bereich | Inhalt | Quelle |
|---|---|---|
| **Lab news** | Beiträge der KI-Labs, neueste zuerst, nach Tagen. Zu jedem Beitrag schreibt ein KI-Modell in 2–3 Sätzen, was drinsteht. | Feeds und News-Seiten der Labs |
| **Leaderboard** | Top 10 nach dem Epoch Capabilities Index, umschaltbar auf Open-Weights-Modelle. Punkt = Wert, Band = 90-%-Intervall. | `epoch.ai/data/eci_scores.csv` |
| **Papers** | Die meistgelikten Papers des Tages mit einer Ein-Satz-Zusammenfassung (die schreibt Hugging Face selbst). | Hugging Face Daily Papers |

Gestaltet nach **Show, don't tell**: kein Einleitungstext, keine Hilfetexte. Bei Lab news filtert eine
Pillenreihe nach Lab; neue Beiträge seit dem letzten Besuch haben einen gelben Punkt.

## Labs

Definiert in `src/pulse/sources.ts`: OpenAI, Anthropic*, Google DeepMind, Google, Meta*, Mistral, Qwen,
Microsoft (Research), NVIDIA, Hugging Face (nur eigene Beiträge, keine Partner-Posts). Gezeigt werden
Beiträge der letzten 45 Tage.

\* ohne Feed: die News-Seite wird ausgelesen. Ändert das Lab seine Seite, kann das brechen.

Nicht möglich: xAI und LMArena blocken Abrufe.

## Die KI-Zusammenfassung (`src/pulse/summarize.ts`)

Ein OpenAI-Modell (`gpt-6-luna`, umstellbar mit `PULSE_MODEL`, z. B. auf `gpt-6.1-terra` für
schöneres Englisch) bekommt für jeden neuen Beitrag den Text des Artikels: die Absätze der Seite,
oder den Feed-Text, wenn der lang genug ist. Es liefert pro Beitrag:

- **summary:** 2–3 Sätze, höchstens 50 Wörter, auf Englisch wie die Seite
- **keep:** `false` für Rauschen (reine Bugfix-Notizen, nicht KI-bezogen, Marketing ohne Neuigkeit)
- **duplicate_of:** dieselbe Ankündigung bei einem anderen Lab; sie wird beim Original zusammengelegt („+ Google“)

Jeder Beitrag wird nur **einmal** gelesen: das Ergebnis liegt 45 Tage im Vercel Runtime Cache. Pro
Neuaufbau der Seite gehen höchstens 90 neue Beiträge ans Modell, je 6 pro Aufruf, 3 Aufrufe parallel.

**Kosten (Schätzung):** etwa 30–60 neue Beiträge pro Tag mit je rund 1.500 Tokens. Mit `gpt-6-luna`
(0,10 $ / 0,50 $ pro Million Tokens) sind das unter 1 $ im Monat.

**Einrichtung:** Umgebungsvariable `OPENAI_API_KEY` in Vercel (und für lokale Tests in `.env.local`).
Ohne Key zeigt die Seite die Beiträge nur mit Titel.

## Technik

- `src/app/pulse/page.tsx`: statische Seite, die Vercel höchstens alle 30 Minuten im Hintergrund neu
  baut. Besucher bekommen immer eine fertige Seite.
- `src/pulse/feeds.ts`: RSS, Atom und News-Seiten ohne Feed; dazu der Artikeltext für die Zusammenfassung
- `src/pulse/stats.ts`: Leaderboard und Papers; fällt eine Quelle aus, zeigt der Bereich nur den Link
- `src/pulse/data.ts`: führt alles zusammen (Rauschen raus, Doppelungen zusammen, nach Datum sortiert)
- `src/pulse/Board.tsx`, `src/app/pulse/pulse.css`: Oberfläche

## Ideen für später

- Weitere Leaderboards aus Epochs Benchmark-Daten (GPQA, FrontierMath, ARC-AGI-2, SWE-bench) als Umschalter
- Wöchentlicher Pulse-Digest im Newsletter (Resend ist schon da)
- Zusammenfassungen auf Deutsch, falls die Seite auf Deutsch laufen soll
