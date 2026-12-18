# Jeevit Creator Inbox

[Live demo](https://jeevit.vercel.app) · [Evaluation report](https://jeevit.vercel.app/evals) · [Daily brief](output/today.md)

Jeevit turns Riya’s 15 emails into a list of deals to review. It groups follow-ups, flags risky terms and drafts replies. Nothing gets sent automatically.

## Run locally

From a fresh clone, use Node.js 22.14 or newer.

```sh
npm ci
npm run dev
```

Open the [inbox](http://127.0.0.1:5173) and click **Run triage**. No API key is required. The local app saves results in SQLite. The hosted demo runs the rules in your browser.

To try Groq, copy `.env.example` to `.env`, set `GROQ_API_KEY` and restart. Set `GROQ_MODEL=openai/gpt-oss-120b` to use the model in the recorded run. Groq receives the sender, subject and body of each uncached email.

## How it works

The model suggests a category and priority, then quotes the parts of the email that support each field. Without a key, local rules extract the same kinds of information.

Code checks that quotes appear in the email, normalizes amounts and dates, and groups related messages. For example, when Dew Lab cuts its offer from ₹120,000 to ₹100,000, the app keeps the original two reels and three stories. That makes the revised offer ₹10,000 below Riya’s rate.

Pricing, safety checks and reply templates stay in code so an email can’t override Riya’s rules.

## Evaluation

Run `npm run eval` to compare results before manual corrections with the [expected answers](eval/expected.json). This overwrites `output/evaluation.json`. The [plain-text report](public/evals.txt) records all 15 cases.

| Saved run | Categories | Key fields | Expected risks found |
| --- | ---: | ---: | ---: |
| [First local run](eval/first-local.json) | 15/15 | 72/73 | 20/20 |
| [Local after fix](output/evaluation.before-groq.json) | 15/15 | 73/73 | 20/20 |
| [Groq](output/evaluation.json) | 15/15 | 73/73 | 20/20 |

The first run counted SnapMeal’s reel twice and flagged a fair offer as underpaid. Risk recall missed that false alarm because it only counts expected flags.

[Comparing the runs](eval/consistency.md) also exposed errors outside the score. Groq mistook Riya’s greeting for the sender’s name in four emails and raised the priority of two incomplete offers with no deadline. These 15 emails were also used during development, so the scores say little about new mail.

## Time and cost

| Mode | Average per email | API cost per email | 1,000 emails per day, processed serially |
| --- | ---: | ---: | ---: |
| Local | 11 ms | $0 | ~11 seconds, $0 |
| Groq | 2.76 s | ~$0.00055 | ~46 minutes, $0.55 |

Groq used 7,737 input and 8,103 output tokens. Costs use [published rates](https://console.groq.com/docs/model/openai/gpt-oss-120b) and exclude hosting. Three emails hit rate limits and needed a second pass. Timing excludes the gap between passes. At that volume I’d queue uncached emails and limit retries across workers.

## With another week

I’d test on independently labeled emails, measure false alarms and incorrect deal merges, and check sender names against signatures before using them in drafts.

## AI coding tools

I used OpenAI Codex to implement and test the app, draft evaluation labels, investigate mismatches and write the documentation.
