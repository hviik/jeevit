# Jeevit Creator Inbox

[Live demo](https://jeevit.vercel.app) · [Daily brief](output/today.md) · [Assignment](TASK.md)

Jeevit groups brand emails into deals, flags risky terms and drafts replies for review. It never sends email.

## Run locally

Use Node.js 22.14 or newer.

```sh
npm ci
npm run dev
```

Open the [inbox](http://127.0.0.1:5173) and select **Run triage**. To demo a fresh run, select **Reset**, confirm, then run triage again. Reset deletes results, corrections and saved evaluations from local SQLite or, in the hosted demo, this browser. Emails and drafts stay intact.

Local rules work without a key. For Groq, copy `.env.example` to `.env`, set `GROQ_API_KEY` and `GROQ_MODEL`, then restart. Groq receives each uncached sender, subject and body to classify the email and extract quotes. Code verifies quotes and applies pricing and safety rules so untrusted email text cannot set policy.

## Results and limits

Run `npm run eval` to score the inbox or `npm run triage` to export deals and the daily brief.

| Recorded run | Time per email | API usage for 15 emails |
| --- | ---: | --- |
| [Local](output/evaluation.before-groq.json) | 11 ms | Free |
| [Groq](output/evaluation.json) | 2.76 s | 7,737 input and 8,103 output tokens. Billing unavailable. |

Both matched 15/15 categories, 73/73 fields and 20/20 expected risks on the [development set](eval/expected.json). Risk recall missed an earlier false alarm when the extractor counted the same reel twice. With another week, I’d test false positives and deal grouping on independently labeled emails.

At 1,000 emails per day, budget up to 2,000 requests including retries and use a persistent queue with shared rate limits.

OpenAI Codex helped implement and test the app, draft labels, investigate failures and write documentation.
