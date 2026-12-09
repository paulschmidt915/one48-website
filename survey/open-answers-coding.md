# Coding the open answers

Three optional questions: `e_today` (what do you do today with a free hour and no plan), `e_nopay` (why not pay anything; only shown after "not at all open") and `e_must` (the one thing the app must do). They come from the optional block, so expect few answers (see `missing_data.csv`). The goal is a small, honest table of categories with counts and two or three illustrative quotes, not statistics.

Input: `survey/out/open_answers.csv` (`id, key, lang, text, code`). Answers are German or English; code them in the language they are written in, one set of categories per question.

## Procedure

1. **Read first.** Two people read the first 30 answers of a question (all of them if fewer) alone, without coding.
2. **Define about eight categories** for that question, together, from what you read (inductive), not from what you hoped to find. For each: a short name, a one-line rule, one example. Always include `other` and `unclear` (empty, joke, off topic). Merge categories that you cannot tell apart. The list below is only a start for the discussion, expect to change it.
   - `e_today`: asks friends or someone; searches Maps or social media; goes somewhere nearby or close; goes to a saved or known place; walks or wanders without a plan; stays in, phone, couch; does something that needs no place (sport, errands); other; unclear.
   - `e_nopay`: free alternatives are good enough (Google Maps, friends); does not value it or does not need it; cannot afford it (student); distrusts the app, privacy; does not pay for apps in general; would pay under conditions; other; unclear.
   - `e_must`: fast saving; finds places that are open and nearby now; good recommendations from trusted people; works offline or without internet; shares or syncs with friends; accurate and current information; simple, no effort; other; unclear.
3. **Write the codebook** in a file next to the exports (category, rule, example, border cases). Freeze it before step 4. Rule of thumb: one **primary** code per answer, the one that fits the main point; if an answer has two points, take the one named first.
4. **Two coders code all answers independently**, each in their own copy of `open_answers.csv` (fill the `code` column, lower-case category names, identical spelling; leave nothing half coded). Do not talk while coding.
5. **Agreement:** `survey/.venv/bin/python survey/analyze.py --kappa coded_a.csv coded_b.csv` prints Cohen's kappa with an interval, raw agreement, kappa per question, the confusion matrix and writes the disagreements to `survey/out/analysis/tables/kappa_disagreements.csv`. Aim for kappa of at least 0.60. Below that: sharpen the category rules (use the confusion matrix to see which categories are mixed up) and code again.
6. **Reconcile:** discuss every disagreement, agree one final code, and keep the final file as `open_answers_final.csv` (same layout). Report kappa from the independent round, before reconciling.
7. **Report:** per question, the number of answers coded (n), the counts and shares per category (with the small-n caution; with fewer than 10 answers say so instead of giving percentages), and two or three short quotes. Remove names and other identifying details from quotes; translate German quotes and say so.

## Notes

- Kappa can look low when one category is very frequent even if agreement is high; read raw agreement and the confusion matrix next to it.
- A text that starts with an apostrophe in `open_answers.csv` was protected against spreadsheet formulas: ignore the leading `'`.
- Answers are anonymous but may contain personal details. Do not copy them into chats or slides.
