# Jeevit · Creator Inbox

Riya has 15 messages and 13 distinct conversations. At the profile date, Dew Lab is first in the queue. Its revised ₹1,00,000 offer is ₹10,000 short of the rate for two reels and three stories. Verify the agency before sharing GST details.

[Read the generated brief](output/today.md) · [Review the evaluation](output/evaluation.json) · [Browse screenshots](output/playwright)

![Inbox with the Dew Lab agency email selected](output/playwright/inbox-1440-light.png)

## Run locally

Use Node 22.14+ with npm. This project uses the built-in SQLite driver, which prints an experimental warning on Node 22.14.

```sh
npm ci
npm run dev
```

Open [the inbox](http://127.0.0.1:5173). Vite proxies requests to the Node server on 127.0.0.1:8787. Both ports should be free. The dev command serves the entire application. The build command checks types and bundles the client.

- The original messages load from the supplied JSON immediately. The API supplies an unsaved local preview for uncached emails. **Run triage** writes versioned decisions. Refreshing only reads data and checks progress.
- For optional Groq processing, copy `.env.example` to `.env`, set `GROQ_API_KEY` and restart. The default model is `llama-3.3-70b-versatile`. A manual triage run with credentials submits each uncached email, including sender, subject and body, to Groq. No keys are needed for local rules or the tests.
- Click the header date to switch between **12 November 2026** and the current date in India. Evaluation always uses the profile date. The theme, date choice and edited drafts stay in this browser. Nothing sends replies, reports messages, fetches links or downloads attachments.
- Select a field to inspect its source. Earlier terms link to the original email. **Edit** applies a correction immediately and restores previous values on a failed save. Clear a field to remove it, or reset corrections to start over. Enter currency and amount together. Safety checks still apply.
- Use **Ctrl/Cmd K** for commands, **?** for shortcuts, **1–3** for views, **J/K** or the arrow keys to move, **/** to search, **T** for theme, **L** for date, **E** to edit, **D** for draft review, **R** for triage and **Shift R** to force the selected message. Escape dismisses a dialog or exits editing.

### CLI and checks

```sh
npm run triage
npm run eval
npm test
npm run build
```

Triage prints the short list, writes `output/today.md` with deal history and replies, and writes `output/deals.json` with per-message structured decisions. Add `-- --live` to triage for the current date. Add `-- --force` to either CLI command to bypass the cache. Evaluation saves a SQLite run and replaces `output/evaluation.json`. Check the model and counts in the output before interpreting a score.

With the dev server running, install the test browser once with `npx playwright install chromium`, then run `npm run test:browser`. Use the supplied inbox without edits and the local model for these UI fixtures. The script captures 1440×900 and 1024×768 views, checks keyboard focus, reduced motion, evidence links, console errors, horizontal overflow and the layout at the CSS viewport equivalent of 200% zoom. It simulates a rejected save and an invalid model result. The automated axe WCAG A/AA checks found no violations on the six desktop view/theme combinations. This is partial coverage. Native screen readers, physical touch targets and browser-specific zoom behavior remain untested.

## Design

- **Extraction.** [The Groq adapter](server/groq.ts) asks for one category, a coarse priority and exact source snippets. It uses native fetch, temperature zero, JSON mode and strict Zod validation. Random delimiters mark untrusted input. Invalid output or unmatched quotes get one retry, then review with no draft. A shared delay honors Retry-After and exhausted request/token windows from [Groq’s rate-limit headers](https://console.groq.com/docs/rate-limits). Two workers run per process. The [offline extractor](server/local.ts) uses domain/name matching, regular expressions and English/Hinglish cues. Neither extractor reads evaluation labels.
- **Evidence and safety.** [Normalization](shared/terms.ts) searches subject, newline and body for each exact span and stores UTF-16 offsets and the source ID. Unmatched model fields never contribute to totals. Explicit creator corrections can supply new values and are marked edited. React renders email text as text. Independent rules quarantine suspected instructions to the assistant, upfront payments, personal-data requests, suspicious verification and lookalike senders, including when the model proposes an offer. Dangerous messages have no draft or cash score.
- **Deal history.** [Shared decisions](shared/deals.ts) process messages chronologically. A sender plus normalized reply subject links follow-ups. Cross-sender matching requires a matching brand, deadline, priced scope and reel/story counts. Later stated fields replace earlier values. E-01 offers ₹1,20,000, E-02 revises the fee, and E-11 confirms it via Brightside. The newest message drives Today. A match establishes context, never sender authenticity.
- **Profile checks.** Sum listed deliverable rates and convert USD at ₹84. Exclude gifts from cash. Assume INR for 25k and flag the assumption. Treat “before 10 December” as 9 December at the latest. Relative windows remain unanchored until delivery. Flag competing smartphones during the Nova lock, prohibited content, expired dates, missing attachments, unusual rights and whitelisting. Paid usage beyond three months needs its own price. Shoutouts lack a quoted base rate. Templates express the action without inserting sender instructions or private details.
- **Ranking.** Start with 10 for low priority, 30 for actionable business or 50 for a time-sensitive offer. Add 30, 20 or 10 for a future posting start or deadline within 3, 7 or 14 days respectively, including today. Add one point per complete ₹10,000 of verified cash up to 20, and 10 once for a shortfall, gift-only offer, extended usage or whitelisting. Cap at 100. Spam and suspected attacks score zero. Sort by score descending, then newest receipt, then ascending email ID. Scores below 30 can wait unless overdue or pending review. Dangerous messages always go to **Do not engage**. Both CLI and UI use the same grouping function.
- **Storage.** [SQLite](server/store.ts) stores emails, append-only extraction decisions and usage statistics, corrections keyed by email content, and evaluation snapshots. SHA-256 covers message content, versioned prompt, model and rules version. Profile checks run again when reading. Failed extractions are retried on the next explicit run. The single-user application has no authentication. Keep it on loopback and keep the database, local drafts and exported reports private when working with real mail.

### API

All routes are under `/api`. POST requests use JSON. Send an empty object for actions without arguments.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | /inbox | Raw messages, extraction versions, overrides and model |
| POST | /triage or /triage?force | Start batch, optionally bypass cache |
| POST | /triage/E-11 | Force one message |
| GET | /progress | Counts, cache hits, calls, tokens, elapsed time and errors |
| POST | /override/E-11 | Replace corrections, for example `{"amount":"INR 115000"}`. An empty object resets |
| GET | /today or /today?live | Ranked groups |
| GET / POST | /eval | Read current scores or save a snapshot |

## Evaluation and failures

[Expected answers](eval/expected.json) were written from the assignment before inference. They need independent human review. Reasonable disagreements include treating expired SnapMeal as a genuine offer with a timing risk, Chai & Co as an offer with inferred currency, and the injection attempt as malicious. The same 15 examples informed development and scoring. These numbers describe regression coverage on this inbox.

| Run | Category | Annotated fields | Expected risks found |
| --- | ---: | ---: | ---: |
| [First local pass](eval/first-local.json) | 15/15 | 72/73 | 20/20 |
| [Revised local pass](output/evaluation.before-groq.json) | 15/15 | 73/73 | 20/20 |
| [Live Groq · openai/gpt-oss-120b](output/evaluation.json) | 15/15 | 73/73 | 20/20 |

All 15 final categories and complete risk flag sets matched across runs. Six emails changed priority, and Groq identified Riya as the contact on four emails addressed to her. The configured Llama model was absent from the model list for the supplied key, so this run used GPT-OSS 120B. [Per-email comparison](eval/consistency.md)

The first pass counted “1 Instagram reel” and “The reel” in E-12 as two deliverables. That inflated the base from ₹40,000 to ₹80,000 and produced a false low-fee warning. The local extractor now skips references beginning with the, this or that. A regression test checks both count and risk. The first run’s perfect recall illustrates that recall misses false alarms.

[Scoring](server/evaluate.ts) uses one category per message, with review as an extra prediction column. Fields are evaluated on each individual email before inheritance. Strings ignore case and selected spacing and punctuation after normalization. Risk recall uses the deal context available at receipt and counts only listed risks. User corrections are excluded. Unannotated extras, draft quality, grouping and risk precision are outside those three percentages. Tests check grouping and specific unwanted flags separately.

Known limitations include ambiguous subjects, unrelated same-brand work with identical terms, unsupported date and number formats, and domain heuristics that can miss spoofing or flag legitimate senders. An exact quote proves presence, not meaning. The model may quote an old price or omit a field. Local sender names and requested actions can be incomplete. The profile’s prose policies are encoded as rules for this creator. Updating policy wording requires reviewing the code.

## Cost, latency and scale

On Node 22.14, the recorded forced offline batch took **157.8 ms for 15 messages** (about **10.5 ms per email**, including SQLite decision writes). A repeat took about 3 ms with 15 cache hits. Both had zero provider calls and zero API spend. The live Groq run took **41.34 seconds of active processing across two passes** (about **2.76 seconds per email**), including rate-limit waits within each pass. It used 23 completion requests and reported 7,737 input tokens and 8,103 output tokens. Actual billed cost was unavailable. Mocked HTTP tests verify caching, concurrency, retries and invalid responses.

For a live estimate run a forced evaluation and use the reported prompt and completion tokens. Multiply each total by its respective per-million price, sum, then divide by one million and by emails processed. Check the selected model’s current rates and account limits. At 1,000 new emails per day, plan for about 42 per hour on average, up to 2,000 requests with retries and additional burst capacity. The local measurement extrapolates to about 11 seconds for extraction alone. Pairwise grouping and whole-inbox reads become expensive as history grows. A durable queue, account-wide throttling, indexed campaign candidates and incremental recalculation would be the first scaling changes.

## Another week

Collect a held-out multilingual set with a second reviewer and score risk precision, missed replies and false merges. Add creator controls to split or merge threads, verify contacts and price rights separately. Add authenticated, isolated storage with retention settings before connecting real mail. Test with screen readers and creators on small screens.

## AI-tool disclosure

OpenAI Codex read the task and supplied data, authored the reference labels and implementation, ran the CLI, browser and automated checks, investigated failures and wrote this documentation. The labels are AI-assisted and have no independent human sign-off. The live evaluation used Groq outputs and the same reference labels as the local evaluation.
