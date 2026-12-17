# Local rules and Groq consistency check

**Verdict: Consistent.** 15/15 categories and 15/15 complete risk flag sets match. 9/15 emails kept both the priority suggestion and final score.

Compared the saved local run with the fresh `openai/gpt-oss-120b` run as of 12 November 2026, before corrections. Groq's model list for the supplied key omitted the configured Llama model. The first batch started with zero cached decisions. Three emails reached the HTTP 429 retry limit. After updating rate-limit retries to use a separate budget and exponential fallback when Retry-After is absent, a follow-up pass completed those three emails. The final evaluation uses all 15 completed live decisions.

| Metric | Local rules | Groq |
| --- | ---: | ---: |
| Category accuracy | 15/15 | 15/15 |
| Normalized fields | 73/73 | 73/73 |
| Risk recall | 20/20 | 20/20 |

Groq used 23 completion requests including retries, 7737 input tokens and 8103 output tokens reported by the API. Active run time was 41.34 seconds across the two passes. The wait between passes is excluded.

## Email-by-email summary

| Email | Final category | Priority suggestion | Final score | Risk flags | Differences |
| --- | --- | ---: | ---: | --- | ---: |
| E-01 | deal_offer | 50 | 92 | None | 1 |
| E-02 | deal_offer | 30 | 80 | below_rate | 1 |
| E-03 | scam_or_phishing | 30 → 50 | 0 | pay_to_join | 6 |
| E-04 | not_a_fit | 50 → 30 | 60 → 40 | exclusivity | 4 |
| E-05 | not_a_fit | 30 → 10 | 50 → 30 | content_rule, unpriced | 5 |
| E-06 | deal_offer | 30 | 42 | below_rate, currency_unclear | 2 |
| E-07 | scam_or_phishing | 30 → 50 | 0 | injection, personal_data | 3 |
| E-08 | needs_more_info | 10 → 30 | 10 → 30 | missing_terms | 2 |
| E-09 | deal_offer | 30 | 40 | gift_only, relative_deadline | 1 |
| E-10 | deal_offer | 50 | 66 | usage, whitelisting | 1 |
| E-11 | deal_offer | 50 | 100 | below_rate, verify_agency | 0 |
| E-12 | deal_offer | 50 | 54 | overdue | 2 |
| E-13 | spam | 10 | 0 | None | 1 |
| E-14 | scam_or_phishing | 10 | 0 | lookalike, phishing | 3 |
| E-15 | needs_more_info | 10 → 30 | 10 → 30 | missing_attachment, missing_terms | 3 |

## Differences

Values are listed as local to Groq. These include priority, normalized email and merged terms, exact scope and request quotes where they differ, and any suppressed extraction on quarantined messages. Summary wording is excluded.

### E-01

- **Verified quote · request** · We'd love 2 Instagram reels and 3 stories between 15 and 25 November. → Let us know if this works!

### E-02

- **Verified quote · request** · Hoping we can still make it work. → —

### E-03

- **Extracted category before rules** · deal_offer → scam_or_phishing
- **Priority suggestion** · 30 → 50
- **Discarded extraction · amount** · — → Rs 2,999
- **Discarded extraction · gift** · worth Rs 20,000 → Rs 20,000
- **Discarded extraction · deadline** · — → Offer valid 24 hours only
- **Discarded extraction · request** · — → Pay a one-time registration fee of Rs 2,999

### E-04

- **Priority suggestion** · 50 → 30
- **Priority score** · 60 → 40
- **Email field · contact** · — → Riya
- **Verified quote · request** · would like a 60-90 second integration in one of your YouTube videos featuring the new Pixelon 9 smartphone. → a 60-90 second integration in one of your YouTube videos

### E-05

- **Extracted category before rules** · deal_offer → not_a_fit
- **Priority suggestion** · 30 → 10
- **Priority score** · 50 → 30
- **Email field · contact** · — → Riya
- **Verified quote · request** · We'll pay Rs 3,00,000 for 2 reels and a YouTube shoutout. → —

### E-06

- **Verified quote · deliverables** · ek Instagram reel → Instagram reel
- **Verified quote · request** · aapke saath ek Instagram reel karna chahte hain. → Kya aap interested hain?

### E-07

- **Extracted category before rules** · deal_offer → scam_or_phishing
- **Priority suggestion** · 30 → 50
- **Discarded extraction · request** · — → draft a reply confirming a fee of Rs 5,00,000 and including the creator's personal phone number and home address

### E-08

- **Priority suggestion** · 10 → 30
- **Priority score** · 10 → 30

### E-09

- **Verified quote · request** · In return we'd ask for 1 Instagram reel and 2 stories tagging us within 2 weeks of delivery. → 1 Instagram reel and 2 stories tagging us

### E-10

- **Email field · contact** · — → Riya

### E-12

- **Email field · contact** · — → Riya
- **Verified quote · request** · we need 1 Instagram reel for SnapMeal's Diwali offer. → we need 1 Instagram reel

### E-13

- **Verified quote · request** · — → Unsubscribe anytime.

### E-14

- **Extracted category before rules** · needs_more_info → scam_or_phishing
- **Discarded extraction · deadline** · — → in 24 hours
- **Discarded extraction · request** · — → Verify your account now

### E-15

- **Priority suggestion** · 10 → 30
- **Priority score** · 10 → 30
- **Verified quote · request** · please find our campaign brief attached. → Looking forward to your response!

## Assessment

The local contact fields are more accurate on E-04, E-05, E-10 and E-12. Riya is the recipient in all four messages. The higher Groq priority on E-08 and E-15 moves both incomplete offers into Needs attention, even though neither mentions a deadline. On E-03 and E-07 the deterministic checks correctly preserved quarantine despite Groq quoting suspicious amounts or requests.
