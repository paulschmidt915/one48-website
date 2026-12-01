# AI Pulse (one48.de/pulse)

Stand: 30.11.2026. Aus der Murmel-Notiz „Dashboard für KI-News“.

## Wofür die Seite da ist

Man schaut auf die Seite, wenn man entscheiden will,

1. **welches Modell man für welche Aufgabe nimmt**,
2. **bei welchem Anbieter man ein Abo nimmt**, und
3. **welche Modelle gerade wie gut sind** und was sich daran geändert hat (z. B. wenn ein Lab mit einem
   neuen Modell Platz 1 übernimmt).

Eine Seite für alle, ohne Einstellungen, nach **Show, don't tell**: kein Einleitungstext, keine Hilfetexte.

## Die Bereiche

| Bereich | Was er zeigt | Quelle |
|---|---|---|
| **Who leads** | Welches Lab gerade vorn liegt, und als Treppenlinie die beste Punktzahl jedes Labs im letzten Jahr (Anthropic, Google, OpenAI, Meta und das beste Open-Weights-Modell). Jede Stufe ist ein neues Rekordmodell; Hover zeigt, wer an dem Tag wo stand. | Epoch Capabilities Index |
| **Changes** | Was sich an den Modellen geändert hat, neueste zuerst: neue Modelle, die in die Top 5 kamen oder in einem Use Case Platz 1 übernommen haben; die großen Nachrichten (neues Frontier-Modell, Lab hält Modelle zurück, Preis- oder Abo-Änderung) mit einer Schlagzeile der KI; darunter Modelle, die in den nächsten 60 Tagen abgeschaltet werden. | Epoch, Lab news, OpenRouter (`expiration_date`) |
| **Best for** | Pro Use Case das beste Modell, das günstigste innerhalb von 10 % des besten, und das beste Open-Weights-Modell. Aufklappen zeigt die Top 8. | Epoch-Benchmarks, OpenRouter-Preise |
| **Models by lab** | Pro Lab die aktuelle Modellreihe, vom stärksten zum günstigsten, mit Preis, Kontextlänge und den Use Cases, in denen ein Modell in den Top 3 ist. Dazu der Link zur Chat-App des Labs (für die Abo-Frage). | Epoch, OpenRouter |
| **Lab news** | Beiträge der Labs und die Essays ihrer CEOs (Dario Amodei, Sam Altman), neueste zuerst; zu jedem 2–3 Sätze von einem KI-Modell. Nur was die Modelle betrifft. | Feeds und News-Seiten |
| **Leaderboard** | Top 10 nach dem Epoch Capabilities Index, umschaltbar auf Open Weights. | Epoch |

Die Papers sind rausgeflogen: Sie helfen bei keiner der drei Entscheidungen.

## Wie die Empfehlungen entstehen (`src/pulse/models.ts`)

**Use Cases und Benchmarks** (alle aus Epochs `benchmark_data.zip`):

| Use Case | Benchmarks |
|---|---|
| Coding | CursorBench, FrontierSWE, FrontierCode |
| Agents & office work | APEX-Agents, Remote Labor Index, Vending-Bench 2 |
| Documents & PDFs | GDP.pdf |
| Reasoning | ARC-AGI-2, SimpleBench |
| Science & research | CritPt, SciCode, Humanity’s Last Exam |
| Math | FrontierMath Tiers 1–3 und Tier 4 |
| Facts, not made up | SimpleQA Verified |

Ausgewählt nach zwei Regeln: Die aktuellen Frontier-Modelle sind darin gemessen, und der Benchmark ist
nicht ausgereizt. GPQA zum Beispiel fehlt, weil dort alle Top-Modelle bei etwa 97 % liegen.

**Rechnung:** Pro Benchmark zählt jedes Modell mit seinem besten Lauf (über alle Reasoning-Stufen) und
wird durch das beste Modell geteilt. Der Use-Case-Wert ist der Mittelwert über die Benchmarks; ein Modell
braucht Werte in mindestens der Hälfte davon. „Aktuell“ heißt: höchstens 8 Monate alt und nicht abgeschaltet.

**Modellreihe pro Lab:** alle aktuellen Modelle mit Preis, sortiert nach Stärke; ein Modell bleibt nur,
wenn es günstiger ist als jedes stärkere des Labs (sonst gibt es keinen Grund, es zu nehmen). Höchstens vier.

**Preise** sind US$ pro Million Tokens (Eingabe / Ausgabe) laut OpenRouter; für „günstigstes“ zählt
(3 × Eingabe + Ausgabe) / 4.

**Namen:** Epoch und OpenRouter schreiben dieselben Modelle fast gleich („Claude Fable 5.2“ vs.
„Anthropic: Claude Fable 5.2“); verglichen wird ohne Lab-Präfix, Leer- und Sonderzeichen. Modelle, die
OpenRouter nicht führt, haben keinen Preis und erscheinen nicht in den Modellreihen.

**Zwischenspeicher:** Das Ergebnis liegt 3 Stunden im Vercel Runtime Cache, damit das 3-MB-Archiv nicht
bei jedem Neuaufbau geladen wird.

## Die KI-Zusammenfassung der News (`src/pulse/summarize.ts`)

Ein OpenAI-Modell (`gpt-6-luna`, umstellbar mit `PULSE_MODEL`) liest jeden neuen Beitrag einmal und liefert:

- **summary:** 2–3 Sätze; bei Essays zuerst die Entscheidungen (was ein Lab freigibt, zurückhält oder verschiebt)
- **keep:** nur was die Modelle betrifft: neue Modelle, Fähigkeiten, Preise und Abos, zurückgehaltene oder
  abgeschaltete Modelle, Sicherheitsentscheidungen, Strategie (CEO-Essays), Forschung an Frontier-Modellen,
  große Firmennachrichten (Börsengang, Führung). Raus: Bugfixes, kleine Produkt-Features, Persönliches, Marketing.
- **major + headline:** die wenigen Geschichten, die jeder hören sollte, der ein Modell wählt; sie erscheinen
  mit einer Schlagzeile unter „Changes“
- **duplicate_of:** dieselbe Ankündigung bei einem anderen Lab wird zusammengelegt („+ Google“)

Lange Essays bekommt das Modell als Anfang plus die Absätze, in denen etwas entschieden wird (pausiert,
verschoben, zurückgehalten …); solche Entscheidungen stehen oft weit hinten.

Jeder Beitrag wird nur einmal gelesen; das Ergebnis liegt 45 Tage im Runtime Cache. Kosten: unter 1 $ im
Monat. Ohne `OPENAI_API_KEY` zeigt die Seite die Beiträge nur mit Titel.

**CEO-Quellen:** Dario Amodei (darioamodei.com, ohne Feed: die Liste wird ausgelesen, das Datum steht im
Essay selbst) und Sam Altman (blog.samaltman.com, Atom-Feed). Demis Hassabis, Mark Zuckerberg und Elon Musk
haben keinen eigenen Blog mit Feed.

## Technik

- `src/app/pulse/page.tsx`: statische Seite, die Vercel höchstens alle 30 Minuten im Hintergrund neu baut
- `src/pulse/models.ts`: Use Cases, Modellreihen, Verlauf und Änderungen; `makers.ts`: die Labs mit Farben und Apps
- `src/pulse/feeds.ts`, `sources.ts`, `summarize.ts`: Lab news
- `src/pulse/stats.ts`: Leaderboard; `http.ts`: Abruf und CSV
- `src/pulse/Board.tsx`, `Insights.tsx`, `ui.tsx`, `src/app/pulse/pulse.css`: Oberfläche

Fällt eine Quelle aus, fehlt nur ihr Teil: ohne OpenRouter keine Preise, ohne Benchmarks keine Use Cases.

## Offen

- **Abo-Preise:** Die Seite zeigt, welches Lab wofür vorn liegt, und verlinkt die Chat-App. Die Preise der
  Abos (ChatGPT Plus, Claude Pro, Gemini …) gibt es in keiner Datenquelle; sie müssten von Hand gepflegt werden.
- **Schreiben, lange Dokumente, Bild/Video:** Dafür hat Epoch keine Messungen der aktuellen Modelle.
- xAI und LMArena blocken automatische Abrufe.
