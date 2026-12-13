# Vinoteca El Sarmiento · a small CRM

**Live CRM:** https://vinoteca-crm-ten.vercel.app · **Code:** https://github.com/inigobaldasano/vinoteca-crm
**Business:** an invented wine shop in Chamberí, Madrid. **All data is synthetic** (names are random combinations, emails use the reserved `example.com/.org/.net` domains, phone numbers are random digits).

## The problem

Vinoteca El Sarmiento sells wine through three channels: over the counter, via a small online shop, and at a monthly tasting. Each channel runs on its own disconnected system. The online store identifies customers by **email**, the point-of-sale system tracks them by **loyalty card and phone number**, and the tasting sign-up sheet often captures only **a name and a mobile number**. Combined, the three systems report **620 customers**; once duplicate records are merged, the actual total is **457 unique individuals**. Currently, the shop cannot see that the person ordering Albariño online every summer is the same customer buying Rioja at the counter on Fridays, cannot track which tasting guests return to make a purchase, and cannot verify who opted in to marketing communications. Without a unified record per customer, the shop cannot send targeted messages, spot lapsed buyers, or reliably exclude unsubscribed contacts from all mailing lists.

The CRM gives every person **one identifier minted by the CRM**, joins every order, ticket and tasting to it, and builds audiences as **rules** that only ever contain people who consented.

## The model in one picture

```mermaid
erDiagram
    contact ||--o{ contact_source_link : "is evidenced by"
    contact ||--o{ interaction : "did"
    contact ||--o{ consent_event : "gave / withdrew"
    contact ||--o| contact : "merged_into (dead ID → survivor)"
    contact_source_link }o--|| source_online_orders : "row"
    contact_source_link }o--|| source_store_tickets : "row"
    contact_source_link }o--|| source_tastings : "row"
    identity_review }o--|| contact : "pair to check"
    segment }o..o{ contact : "rule, evaluated live"
```

Raw sources are stored exactly as they arrived and never edited. The **link table** records which source row became which person and by which rule, so every merge can be explained and undone. Full detail: [docs/data-model.md](docs/data-model.md).

## The identity rule in five lines

1. **Same email** (trimmed, lower-case) → same person. Automatic.
2. **No email: same loyalty card, or same phone** (reduced to +34 and nine digits) → same person. Automatic.
3. **Two people share a phone but have different emails** → merge and flag; the older ID survives, the other points at it.
4. **Same name and same postcode, nothing else in common** → **never merged**; queued for a human (it can be father and son).
5. **Nothing matched** → a new person, and we count them.

**Result on the data:** of 1,738 source rows, 404 joined a person on email, 487 on loyalty card and 316 on phone; 474 founded a new person; 14 were exact duplicates; 17 contacts were merged on a shared phone; 35 pairs wait for review; 43 rows (40 anonymous till sales and 3 unusable rows) could not be attached to anyone. **457 people.**

Graded against the generator's ground truth (428 real people): all 17 automatic merges are correct; 5 contacts wrongly hold two people (shared family mailboxes) and all 5 are flagged; 34 people are still split, 32 of them sitting in the review queue; the queue also holds 3 pairs of namesakes that must not be merged.

## The six quality numbers (as of 1 Dec 2026)

| Number | Value | Share |
|---|---|---|
| Contacts with a usable email | 263 / 457 | 57.5% |
| Contacts with marketing consent (email or SMS) | 237 / 457 | 51.9% |
| Duplicate customer records found and merged | 163 / 620 | 26.3% |
| Source rows left unresolved | 43 / 1,738 | 2.5% |
| Contacts with no interaction in 24 months | 41 / 457 | 9.0% |
| Contacts reachable on no channel | 223 / 457 | 48.8% |

Every number is a live query; the SQL is shown on the Data quality screen and lives in [`lib/quality.ts`](lib/quality.ts).

**What the shop should do:** nearly half the base cannot be contacted. 93 of them were first seen at the till and have no email at all, because the loyalty-card form never asks for one. The fix is at the counter, not in a campaign: ask card holders for an email and consent in exchange for a reserved tasting seat.

## Activation

Three working segments (conversion of tasting guests who never bought, reactivation after 9 quiet months, early access for the top 10%) and one journey trigger (second-bottle onboarding, with a 10% control group). See [docs/activation-plan.md](docs/activation-plan.md).

**Consent can't be switched off.** Every count and export goes through one database function, `segment_members()`, which always requires a valid address and current consent for the channel. The interface has no consent tick-box to untick.

## What I would build next

1. A review screen with sign-in, so staff can confirm or reject pass-4 pairs and split shared mailboxes.
2. An email field and consent tick-box on the till's loyalty-card form.
3. A nightly job that runs the resolution on new rows and sends the journey audience to the email tool.

## Hand-in documents

- [Data model](docs/data-model.md) · [Activation plan](docs/activation-plan.md) · [AI log](docs/ai-log.md) · [Injected defects / ground truth](docs/ground-truth.md) · [Video script](docs/video-script.md)

---

### Technical notes

- **Stack:** Next.js (App Router, TypeScript, Tailwind) on Vercel · Postgres on Supabase · code on GitHub.
- **Database:** `supabase/01…08_*.sql`, bundled into `supabase/setup_all.sql` (one paste into the Supabase SQL Editor builds everything and runs the resolution). Resolution is idempotent: `select * from run_resolution();` a second time changes nothing.
- **Data:** `scripts/generate_data.py` (seeded, reproducible) writes `data/*.csv` and `data/ground_truth/`. `scripts/build_sql.py` turns them into `supabase/06_load_sources.sql` and `07_ground_truth.sql`.
- **Security:** the app reads Postgres only from the server, through `DATABASE_URL`. Row Level Security is on with no policies, so Supabase's public API exposes nothing.
- **Run locally:** `npm install`, put `DATABASE_URL=...` in `.env.local`, then `npm run dev`.
