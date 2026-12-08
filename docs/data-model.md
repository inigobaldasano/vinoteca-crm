# Data model · Vinoteca El Sarmiento

**What is a customer here?** One human being. Not a household, not a loyalty card, not an email address. A prospect (someone who came to a tasting but has never bought) is a customer who has not bought yet, so prospects and buyers live in the same table, told apart by `lifecycle_stage`.

## Tables

| Table | One row is | Key | Important fields |
|---|---|---|---|
| `source_online_orders` | one web order, as it arrived | `raw_id` (line in file) | order_id, ordered_at (yyyy-mm-dd), email, first_name, last_name, phone (optional), shipping_postcode, product, wine_style, bottles, amount_eur, newsletter_optin, optin_confirmed |
| `source_store_tickets` | one till ticket, as it arrived (**no email**) | `raw_id` | ticket_id, sold_at (dd/mm/yyyy hh:mi), loyalty_card, customer_name, phone, postcode, product, wine_style, bottles, amount_eur (decimal comma), sms_optin |
| `source_tastings` | one tasting sign-up, as it arrived | `raw_id` | signup_id, tasting_date (dd-mm-yyyy), tasting_theme, full_name, email (often empty), mobile, postcode, attended, consent_email |
| `stg_source_row` | one source row with normalised values beside the raw ones | (source_name, source_row_id) | email_norm, phone_norm, name_norm, occurred_at, duplicate_of, unresolvable_reason. Rebuilt on every run; sources are never written to |
| **`contact`** | **one person** | **`contact_id`, minted by the CRM** | golden record (most recent valid email, phone, card, name, postcode), lifecycle_stage, **merged_into**, merge_reason, founded_by_source/row |
| **`contact_source_link`** | one source row resolved into one person | link_id; **unique (source_name, source_row_id)** | contact_id, pass, match_method, match_score, matched_on |
| `identity_review` | one doubt for a human | review_id | contact_a, contact_b, reason, evidence, status |
| `interaction` | one thing that happened | interaction_id; unique (source_name, source_record_id) | contact_id, occurred_at, type, channel, amount_eur, bottles, wine_style, product, attended |
| `consent_event` | one explicit opt-in or unsubscribe | consent_event_id | contact_id, channel (email/sms), granted, confirmed, captured_at, source |
| `segment` | one saved rule | segment_id | name, description, **criteria (JSON)**, never the list of people |
| `contact_metrics` *(view)* | derived attributes per person | contact_id | purchase_count, first/last purchase, total spend, avg €/bottle, price band, preferred style, tastings, days since last interaction, value decile, lifecycle |
| `contact_consent` *(view)* | current consent per person | contact_id | latest email and SMS state, confirmed (double opt-in) |

What we added for this business, and why: **wine style, bottles and price band** (a wine shop sells taste and budget, so recommendations need both), **loyalty card** as a matching key (the till's own identifier), **tasting attendance** (the tasting is the shop's acquisition channel; no-shows are a different audience from guests) and **double opt-in confirmation** (needed to know whose consent should be re-asked).

## Relationships, said out loud

- One contact has many interactions; one interaction belongs to exactly one contact.
- One contact has many source links; one source row resolves to **at most one** contact (unique constraint). Anonymous till sales resolve to none.
- The three source tables never point at a contact directly. They are joined **only through the link table**, because the join is a decision and decisions get recorded.
- One contact has many consent events; current consent is the latest explicit event per channel.
- A merged contact keeps its row and points at its survivor through `merged_into` (self-reference, at most one level deep). Its source links still name it, so the merge can be explained and undone. Every list filters `merged_into is null`.
- A segment has no relationship to contacts at all. It holds a rule; `segment_members(criteria)` evaluates it live.

## The identifier

`contact_id` is a number the CRM mints when a person first appears. It belongs to no source and never changes. Email, phone and loyalty card are **attributes used to find** someone, never the key, because emails change (12 people in the data use two), couples share one (5 shared mailboxes), and the till has no email at all.

## The identity rule and its counts

Normalisation first. Emails are trimmed and lower-cased (Gmail dots and +tags are **not** stripped, since doing so is only valid for Gmail). Phones are reduced to `+34` and nine digits starting 6, 7 or 9. Names are lower-cased, accents stripped and spaces collapsed, for comparison only. Dates are parsed from three formats. Anything unusable becomes **NULL, never a guess**.

| Pass | Rule | Confidence | Action | Count |
|---|---|---|---|---|
| 1 | Same normalised email | High | link | 404 rows |
| 2 | No email: same loyalty card / same phone held by exactly one person | High | link | 487 card + 316 phone |
| 3 | Same phone across contacts with different emails | Medium | merge + flag | 17 contacts merged |
| 4 | Same name + same postcode, nothing else shared | Low | **review queue, no merge** | 35 pairs |
| 5 | Nothing matched | — | new contact | 474 |
| 0 | Exact duplicate row | — | follows its original | 14 |
| — | No usable identifier at all | — | not a person | 43 rows |

1,738 rows in total. Passes run in order, and a row resolved by an earlier pass is never reconsidered. Running the routine twice changes nothing.

**Graded against the ground truth (428 real people → 457 contacts):** 17/17 automatic merges correct · 5 over-merged contacts (shared family mailboxes), 5/5 flagged · 34 people still split, 32 of them in the review queue (the other 2 cannot even be queued: one half has no postcode, the other has a phone typed into the name box) · 3 namesake pairs correctly left apart.
