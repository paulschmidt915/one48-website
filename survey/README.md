# Bucketlist survey: data tools and runbook

Tools for the field period and the analysis of the Bucketlist student survey (WU Marketing & Innovation). The questions live in one place, `src/lib/survey/definition.ts`; the tools read it, so a changed question changes the export. The Firestore shape is in `CONTRACT.md`.

**`fake_data.py` produces SYNTHETIC TEST DATA. It is not data, it says nothing about students, places or prices, and its numbers must never appear in a report, a slide or a message as results. It exists only to test the pipeline.**

## What is here

| File | What it does |
| --- | --- |
| `export.mjs` | Reads the responses (Firestore, emulator or the dev JSONL file) and writes flat files to `survey/out/`. |
| `stats.mjs` | Live view for the team in the terminal; can write `survey_aggregate/live`. |
| `analyze.py` | All tables, figures and numbers for the report; also the inter-coder kappa. |
| `fake_data.py` | Synthetic file to test `analyze.py`. |
| `codebook.md` | Describes `out/codebook.csv`, which `export.mjs` generates. |
| `open-answers-coding.md` | How to code the open answers. |

## Set up (once)

1. Firebase project `one48-4b962`: enable Firestore (native mode, EU location). Nothing is deployed yet.
2. Deploy the rules (no reads except `survey_aggregate/live`, shape-checked writes):
   `firebase deploy --only firestore:rules --config survey/firebase.json --project one48-4b962`
3. Log in for the tools: `gcloud auth application-default login` (the export and stats read with your own account through Application Default Credentials; nothing is stored in the repo). The project is taken from `SURVEY_FIREBASE_PROJECT` (default `one48-4b962`).
4. Python for the analysis, in a virtual environment:
   `python3 -m venv survey/.venv && survey/.venv/bin/pip install -r survey/requirements.txt`
5. Node 24 (type stripping is built in; `firebase-admin` is already a dev dependency).

npm scripts (to be added to `package.json`): `survey:export`, `survey:stats`, `survey:analyze`, `survey:fake`; the plain commands below are equivalent.

## During the field period

```
node survey/stats.mjs                    # completions, channels, price arms, devices, time, drop-off, usable estimate
node survey/stats.mjs --write-aggregate  # also publishes survey_aggregate/live (only with at least 20 completed)
```

`--write-aggregate` writes the group means the thanks screen shows ("everyone so far"): tension means, top1 shares, friction means over completed responses. Run it now and then (for example when you share the link again). With `--from-jsonl` it writes a preview file instead and touches no database. Read the drop-off table for the screen that loses most people and the channel table to see which link works.

Local test without Firebase: the API writes `.survey-dev/responses.jsonl`; use `--from-jsonl .survey-dev/responses.jsonl` with any tool. With the emulator: `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node survey/stats.mjs`.

## Close and export

1. Stop sharing the link. Process deletion requests first (see Privacy).
2. `node survey/export.mjs` writes to `survey/out/`:

| File | Content |
| --- | --- |
| `responses_wide.csv` | One row per respondent. `id` is a sequential anonymous number in order of start time (not the token). Columns: lang, src, dev, arm, created (day only, Vienna time), consent, done, extra, last_screen, active_seconds (sum of screen times), wall_seconds (updatedAt minus createdAt), every answer key from `definition.ts`, list answers as `a\|b\|c` plus one 0/1 column per option (`save__maps`), open-answer lengths (`e_today_chars`), and `ms_<screen>` milliseconds per screen. Open texts are **not** in this file. |
| `responses_long.csv` | `id, key, value`; a list answer has one row per ticked option. |
| `open_answers.csv` | `id, key, lang, text, code` with an empty `code` column for the coders. A text that starts with `=`, `+`, `-` or `@` gets a leading `'` so spreadsheets do not run it as a formula. |
| `waitlist_count.txt` | The number of waitlist entries. E-mail addresses are never exported unless you pass `--with-emails`, which writes them to a separate `waitlist_emails.csv` (email, lang, src; keep it private, use it for the beta invitation only). |
| `codebook.csv` | Every column: variable, screen, English question, type, allowed values and labels, scale, which assumption or pass mark it tests. See `codebook.md`. |

3. `survey/out/` and `survey/.venv/` are git-ignored. Never commit exports.

JSONL merge rule (dev store): `.survey-dev/responses.jsonl` is an event log written by `src/lib/survey/server/store.ts`: `{at, op: 'create', token, doc}` and `{at, op: 'update', token, patch}`. The export replays it in file order the way the store does: create sets the document; update replaces `screen`, sets `updatedAt` to the line's `at`, merges `answers`, `ms` and `order` key by key, sets `done` and `doneAt` when the patch says so, and sets `extra` when present. Updates for unknown tokens are ignored; the store removes the lines of deleted responses itself. A line without `op` that has a `token` is treated as a full or partial document state (last line per token wins per field; `deleted: true` removes it). Unreadable lines are skipped with a warning. The waitlist is read from `waitlist.jsonl` in the same folder.

## Analyse

```
survey/.venv/bin/python survey/analyze.py        # reads survey/out/responses_wide.csv, writes survey/out/analysis/
```

Output in `survey/out/analysis/`: `report-numbers.md` (every number the report needs, each with its n, the definitions printed at the top), `tables/*.csv`, `figures/*.png` (300 dpi, Bucketlist palette). The script runs on any sample size: an estimate resting on fewer than 10 observations is printed as "n too small", a missing column or empty group produces a message instead of an error. The bootstrap uses a fixed seed (4814), so the numbers are reproducible.

To test the pipeline only:
```
survey/.venv/bin/python survey/fake_data.py                 # writes a SYNTHETIC survey/out/responses_wide.csv (refuses to overwrite a real export)
survey/.venv/bin/python survey/analyze.py --allow-synthetic # every table, figure and the report carry "SYNTHETIC TEST DATA"
```
`analyze.py` refuses a file whose first data row has `synthetic = 1` unless `--allow-synthetic` is given. A real export overwrites the fake file.

## Code the open answers

Procedure in `open-answers-coding.md`: read the first 30 answers, define about eight categories, two coders code all answers into the `code` column, then
`survey/.venv/bin/python survey/analyze.py --kappa coded_a.csv coded_b.csv` computes Cohen's kappa (overall and per question), the confusion matrix and the list of disagreements.

## Privacy

- Responses are anonymous: the Firestore document id is a random token that only the respondent's browser knows. The export replaces it by a sequential number and keeps only the day of the response. There is no IP address, name or e-mail in the response data.
- "Delete my answers" deletes the document by token **at the source**, in Firestore. Because the export ids are sequential and re-assigned at every export, a deletion request cannot be matched to an exported row afterwards. So: process deletions before you export, and export again (do not keep old exports around) if a deletion arrives later.
- The waitlist is a separate collection, never linked to a response; its addresses leave Firestore only with `--with-emails`.
- Open answers can contain personal details despite the instructions. Coders read them, nobody quotes them with identifying details; remove such details when quoting, and translate German quotes.
- Keep exports only as long as the privacy text promises; delete `survey/out/` (and the Firestore collections) when that period ends.

## Definitions (fixed before any data; the same text is printed at the top of `report-numbers.md`)

```
DEFINITIONS (fixed BEFORE any data was collected; do not change them after looking at results)

Value scores
  score(v) = (v - 1) * 25 for every 1-5 scale (1 -> 0, 3 -> 50, 5 -> 100).

Usable respondent (all must hold)
  done = 1; consent present; age_band, city, status, out_freq, save, t_a, t_b, t_c, t_d, top1, f_top, solve_main
  and pay_open all answered; age_band is not u18; NOT straight-lining (the four tension rows t_a..t_d are all
  identical AND the five friction rows fr_find..fr_after are all identical); and active_seconds >= one third of the
  median active_seconds of all completers (done = 1).

in_target
  age_band in 20_24, 25_29, 30_35; out_freq in 3_4, 5_8, 9p; save contains at least one option other than none.

Insight Score (on usable respondents; reported for in_target and for all usable)
  C1 = score of the tension statement the respondent chose as top1 (top1 a -> t_a, b -> t_b, c -> t_c, d -> t_d)
  C2 = score(f_top)
  C3 = share of respondents who chose the most frequently chosen top1 statement, times 100 (group level)
  C4 = 100 - score(solve_main)   (a weak current solution means an unresolved tension)
  C5 = score(pay_open)
  Insight Score = mean of C1..C5 (C1, C2, C4, C5 are respondent means; C3 is the group value).
  95% CI: percentile bootstrap over respondents, 5000 resamples, C3 recomputed in every resample, fixed seed.
  Test against 70: p = share of bootstrap draws below 70 (also reported for 80). Cohen's d is computed on the
  respondent-level mean of C1, C2, C4, C5 against 70 (the score itself has no respondent-level value because of C3).
  Pass marks: score >= 70 continue, >= 80 build (judged on the point estimate; the CI is reported next to it).

Other pass marks
  (2) saved places not visited: visited_share maps none 0, few 0.15, half 0.5, most 0.8, nearly_all 0.95;
      unvisited = 1 - that. Mean over usable respondents who answered visited_share and did not say saved_n = 0.
      Pass if the mean >= 0.5. The distribution is shown as well.
  (3) share of usable respondents who are in_target. Pass if > 50%.
  (4) share answering keep_plus = yes in the 299 arm (usable respondents who answered), Wilson 95% CI. Pass if >= 15%.
      yes and yes+maybe are also shown per arm.
  (5) share of completers (done = 1) with beta_click = yes, Wilson 95% CI. Pass if >= 15%.

Comparisons (pre-named; Holm-corrected over the six pre-named tests (a)-(d), Spearman, price experiment)
  (a) heavy savers (saved_n in 11_30, 31_60, 60p) vs light (0, 1_10) on C1
  (b) in_target vs not on the respondent mean of C1, C2, C4, C5
  (c) Austrian vs international (origin at vs eu/non_eu) on the same respondent mean; only with >= 10 per group
  (d) Vienna vs elsewhere on C1
  Welch t-test and Mann-Whitney U are both reported; Cohen's d (pooled SD) with bootstrap CI; rank-biserial r with
  bootstrap CI. Spearman: saved_n (ordinal 0..4) vs C1. Price experiment: yes vs not yes across the three arms
  (chi-square if all expected counts >= 5, else a Monte Carlo exact test), Cramer's V, pairwise odds ratios.
  The price result is exploratory (small n per arm). All tests use usable respondents.
```

Notes on the definitions: "straight-lining" means both blocks are constant (all four tension rows identical and all five friction rows identical; the two blocks may differ from each other). The usable rule is implemented twice (`analyze.py` and `export.mjs`/`stats.mjs`) and the two must stay in step; both report the same count on the same data. The Insight Score has no respondent-level value because C3 is a group value; the respondent-level mean of C1, C2, C4, C5 is used wherever a per-person number is needed (Cohen's d, group comparisons). Outcome of comparison (c) is the same respondent-level mean (the brief did not name one). Holm family: six tests (a)-(d), Spearman, price experiment.
