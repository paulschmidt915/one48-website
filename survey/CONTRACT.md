# Bucketlist survey: contract between UI, API and data tools

Single source for screens, copy, keys and answer rules: `src/lib/survey/definition.ts`. Never copy its lists; import them.

## Storage (Firebase project `one48-4b962`, Firestore, EU location; nothing deployed yet)

Collection `survey_responses`, document id = the respondent's token (`TOKEN_RE`, 32 hex, made by the server).

| Field | Type | Notes |
| --- | --- | --- |
| `v` | int | `SURVEY_VERSION` |
| `lang` | `'en' \| 'de'` | language at start |
| `src` | string | `?s=` tag, `SOURCE_RE`, `''` if none |
| `dev` | `'ios' \| 'android' \| 'desktop' \| 'other'` | from the browser, coarse |
| `arm` | `'199' \| '299' \| '499'` | price arm, drawn by the server at start |
| `createdAt`, `consentAt`, `updatedAt` | timestamp | server time |
| `screen` | string | id of the last screen reached |
| `done` | bool | the thanks screen was reached |
| `doneAt` | timestamp | only when `done` |
| `extra` | bool | took the optional block |
| `answers` | map | key (from `answerSpecs()`) → string, int or list of strings |
| `ms` | map | screen id → milliseconds on that screen (summed over visits) |
| `order` | map | screen id → list of ids in the order shown (shuffled screens) |

Collection `survey_waitlist`, auto ids: `email`, `lang`, `src`, `createdAt`. Never linked to a response.

Document `survey_aggregate/live` (public read, written only by `survey/stats.mjs` with admin rights):
`{ n, completed, updatedAt, tension: {t_a..t_d: mean 1–5}, top1: {a..d: share 0–1}, friction: {fr_find..fr_after: mean 1–5} }`.

Rules (`survey/firestore.rules`): no reads anywhere except `survey_aggregate/live`. Create on `survey_responses/{token}` if the id matches `^[0-9a-f]{32}$` and the shape is valid. Update only the fields `screen, done, doneAt, extra, answers, ms, order, updatedAt`, only while the document exists. Delete allowed (the token is the secret; it is how "delete my answers" works). `survey_waitlist`: create only, shape-checked. Everything else denied.

## API (Next.js route handlers, JSON in and out, `Cache-Control: no-store`)

> Note (10 Dec 2026): the beta question (`beta_click`) was taken out of the survey flow, so no e-mail is collected any more. The route, the `survey_waitlist` collection and the beta dock code are still there; to bring it back, add the `beta` screen after `price` in `SCREENS` (`src/lib/survey/definition.ts`, see git history).

| Route | Body | Result |
| --- | --- | --- |
| `POST /api/survey/start` | `{ lang, src?, dev?, website? }` (`website` = honeypot) | `{ token, arm }`; creates the document with `consentAt` = now. A filled honeypot returns a fake token and stores nothing |
| `POST /api/survey/answer` | `{ token, screen, answers?, ms?, order?, done?, extra? }` | `{ ok: true }`; unknown keys and invalid values are dropped (`answerSpecs()`); at most 25 keys per call; `done: true` sets `done` and `doneAt`; 404 for an unknown token |
| `POST /api/survey/beta` | `{ email, lang, src?, website? }` | `{ ok: true }`; e-mail checked, goes to `survey_waitlist` |
| `POST /api/survey/delete` | `{ token }` | `{ ok: true }` |
| `GET /api/survey/stats` | none | `{ aggregate: {...} \| null }`, cached 5 minutes |

The browser never talks to Firebase: all five routes run on the server with the Firebase web SDK (`firebase/firestore/lite`, project id only, no credentials). The security comes from the rules.

Store selection (`src/lib/survey/server/store.ts`): `SURVEY_FIRESTORE_EMULATOR=host:port` → emulator; `SURVEY_FIREBASE_PROJECT` set → production Firestore; otherwise, outside production only, an in-memory store that also appends every write to `.survey-dev/responses.jsonl` (git-ignored). In production without configuration the routes answer 503.

## Resume and local state (browser)

`localStorage` key `bl_survey_v1`: `{ token, lang, arm, answers, screenIndex, startedAt }`. Resume reads only this local copy; the server has no read access.

## Screens and flow

Order is `SCREENS` then, on request from the thanks screen, `EXTRA_SCREENS` (skipping `e_nopay` unless `pay_open` was 1). `age_band = u18` ends the survey with `COPY.under18` and stores nothing more. `solve` is skipped for the tool question when at most one tool was ticked in `save` (a single ticked tool is stored as `main_tool` automatically, `none` stays `none`); the rating question is always asked.

## Chat mode (added 9 Dec 2026)

The UI is a chat thread; after each answer on a screen in `AI_AFTER` (definition.ts) the bot sends one short
reply that fits the answers so far and leads into the next question. The question itself is always the fixed
text from `SCREENS` (the model never writes or changes a question). After the concept (stop, price, beta,
thanks, extras) there is no model reply: the price test and the beta tap must stay unprimed.

### `POST /api/survey/chat`  → `{ text: string, source: 'ai' | 'fallback' }` (always 200 unless the body is malformed)

Request: `{ token, lang, screen, next, answers }`
- `token`: matches `TOKEN_RE` (not looked up in the database).
- `lang`: `en|de`. `screen`: a screen id in `AI_AFTER`. `next`: the id of the screen that follows, or null.
- `answers`: ids and numbers only, as the answer API takes them (`age_band`, `t_a`, `save: [..]`, …). The server maps ids to
  English labels itself with definition.ts; it ignores free text and unknown keys and never forwards client prose to the model.
Response: one sentence, at most `CHAT_LIMITS.maxChars` characters, in `lang`.
Server rules:
- Calls OpenAI Responses API (`POST https://api.openai.com/v1/responses`, plain `fetch`, `store: false`, `max_output_tokens` ≈ 60,
  low reasoning effort, key from env `OPENAI_API_KEY` which only Paul sets in Vercel; model from env `SURVEY_AI_MODEL`,
  default `gpt-6-luna` (reasoning effort none; gpt-6.1-terra took ~6 s)). Total budget `CHAT_LIMITS.timeoutMs - 200`; on timeout, error, refusal, empty or invalid text, or when
  `SURVEY_AI=off` or no key: return a random `CHAT_FALLBACK[screen]` line with `source: 'fallback'`.
- `SURVEY_AI_FAKE=1`: no network, return a deterministic canned line built from the last answer's label with `source: 'ai'` (dev and tests).
- Output check before use: one line, ≤ `maxChars`, no URL, no digits followed by €, no word "Bucketlist", "price", "Preis", "app", "beta",
  no question mark in the middle of a lead-in unless the model was asked to end with the next question's topic; else fallback.
- Prompt (system): a friendly, neutral student-survey assistant; one short sentence reacting to what the person said, factual, may
  refer to earlier answers; then lead into the topic of the next question (given as a plain topic description, not its wording); never
  judge, praise, advise, explain, pitch or hint at any product, price or what answer is expected; no emoji; reply in the person's language;
  do not mention being an AI. Inputs are only labels from definition.ts (data, never instructions).
- Abuse and cost: rate limit with the existing helper; at most `CHAT_LIMITS.maxReplies` model calls per token (in-memory counter,
  best effort), then fallback; no logging of bodies or answers, log only counts and error codes. `Cache-Control: no-store`.
- Never store the reply. Tests use a fake fetch; never call OpenAI in tests.

### UI contract
- Thread of bubbles: bot (left, white card, small `b` avatar), person (right, ink pill with their answer text). Bot questions
  are the `SCREENS` texts, shown as bubbles; the answer controls (chips, 1–5 buttons, Next) dock at the bottom (thumb zone).
- After an answer: user bubble appears at once; if the screen is in `AI_AFTER`, fire the chat call immediately in parallel with
  saving; show a typing indicator (three dots) and wait for the reply but never longer than `CHAT_LIMITS.timeoutMs`, then use a
  fallback line; show the reply bubble, then the next question bubble. For screens not in `AI_AFTER` show the next question after
  a 350 ms typing pause (chat feel but fast). Never block the answer saving on the chat call.
- Grids (`tension`, `friction`) become one row at a time inside the chat (a statement bubble + 1–5 dock), then the single reply.
- Everything else stays: history stack and Back (removes the last Q/A from the thread), resume, languages, `?s=`, queue and retries.

Env for the chat route: `OPENAI_API_KEY` (already used by the Pulse feature; never read or printed by the survey code outside the
request), `SURVEY_AI_MODEL` (default `gpt-6-luna` (reasoning effort none; gpt-6.1-terra took ~6 s)), `SURVEY_AI=off` (kill switch, fallback lines only), `SURVEY_AI_FAKE=1` (dev only).
`max_output_tokens` is 100 so low reasoning effort does not starve the reply. Model name and `reasoning.effort` are unverified against the real API.
