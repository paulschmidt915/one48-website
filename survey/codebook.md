# Codebook

The codebook is generated, not written by hand: `node survey/export.mjs` (or `node survey/export.mjs --codebook-only`, which needs no data) writes `survey/out/codebook.csv` from `src/lib/survey/definition.ts`. One row per column of `responses_wide.csv`, in the same order, so it cannot drift from the data.

| Column | Meaning |
| --- | --- |
| `variable` | Column name in `responses_wide.csv`. Dummy columns are `<key>__<option>`, milliseconds are `ms_<screen>`, open-answer lengths are `<key>_chars`. |
| `screen` | Screen id the variable belongs to (`(meta)` for fields of the response itself). |
| `screen_order` | Position in the survey (meta fields first, `ms_` columns last). |
| `question_en` | Question text in English (grid rows: screen question plus the row text). The German text is in `definition.ts`. |
| `type` | `meta`, `single` (one option id), `multi` (`a\|b\|c`), `dummy` (0/1 per option of a multi question), `scale` (integer 1-5), `text_len`, `ms`. |
| `allowed_values` | Allowed option ids or values, separated by `\|`. |
| `allowed_labels_en` | English labels in the same order. |
| `scale` | For 1-5 scales: the five labels and the two end captions. The analysis converts to 0-100 with score = (v - 1) * 25. |
| `tests_assumption` | The pass mark, Insight Score component or comparison the variable feeds; "Context (unscored)" otherwise. |
| `note` | Skippable or optional questions, conditions (`e_nopay` only when `pay_open` = 1; `main_tool` only when two or more tools were ticked). |

Conventions: empty cell = not answered or not reached. `arm` is the price in cents (199, 299, 499). `done` = the thanks screen was reached. `extra` = took the optional block (`top2`, `disc`, `origin`, `new_in_city`, `trips`, `spend`, `e_*`). `active_seconds` is the sum of all `ms_` columns divided by 1000.
