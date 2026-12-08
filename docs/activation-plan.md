# Activation plan · Vinoteca El Sarmiento

All audiences are produced live by `segment_members(criteria)` and can be exported as CSV from the Segments screen. Counts below are as of 1 Dec 2026 (the CRM's fixed "as of" date) and will move as data arrives. **Every audience is restricted, in the database, to people with a valid address and current consent for the channel.** That restriction is not a criterion and cannot be removed from the interface.

## Segment 1 · Tasting guests who never bought (conversion) — 8 people

- **Data condition (from the brief's menu):** prospect with consent who never bought.
- **Rule:** `{"channel":"email","lifecycle":["prospect"],"attended_tasting":true}`. These people came to at least one tasting, have email consent, and have no web order and no till ticket.
- **Action:** "the wines you tasted, and where to find them": the bottles from their tasting plus a one-time 10% first-order code. This is the only audience where a discount is justified, because there is no purchase habit to cannibalise.
- **Measure:** share who buy within 30 days.

## Segment 2 · Quiet for 9 months (reactivation) — 77 people

- **Data condition:** consented, no interaction in nine months.
- **Rule:** `{"channel":"email","lifecycle":["customer","repeat","lapsed"],"no_interaction_for_months":9}`. They have bought at least once, and there has been no order, ticket or tasting for 9+ months.
- **Action:** two emails, three weeks apart (new arrivals in their preferred style, then a tasting invitation). **Stop rule:** after the second email, anyone who did not open or click is suppressed from marketing for 6 months.
- **Measure:** share with any interaction within 60 days, against a 10% hold-out.

## Segment 3 · Top 10% · early access (protect margin) — 21 people

- **Data condition:** top decile by value.
- **Rule:** `{"channel":"email","top_decile":true}`.
- **Action:** **no discount.** First access to limited allocations (e.g. en primeur, small-production bottles) and a reserved seat at each tasting. It costs nothing and protects margin.

## Journey trigger · Second-bottle onboarding — 4 entrants today (3 treatment, 1 control)

| | |
|---|---|
| **Trigger event** | Day 30 after a person's first purchase (web or store) with no second purchase. Evaluated every morning. |
| **Who enters** | `{"channel":"email","single_purchase_between_days":[30,60]}`: exactly one purchase, made 30–60 days ago, valid email, current email consent. The 30-day window means nobody is missed if the job fails one day. |
| **Who is excluded** | No consent (always, in the database). Anyone who buys again leaves immediately, because they no longer have exactly one purchase. Unsubscribes exit at once. |
| **Messages** | Day 30: "how was the bottle?" plus two picks in their preferred style and price band. Day 45: invitation to the next tasting. No discount. |
| **Control group** | 10% of entrants get nothing. Membership is decided by a hash of the contact ID (`journey_group` column), so it is stable and nobody chooses it by hand. |
| **How we know it worked** | Second-purchase rate within 60 days of entry, treatment vs control. The difference is the journey's effect. Without the control we would also be counting people who would have come back anyway. |

## What leaves the CRM in an export

`contact_id, first_name, email (or mobile for SMS), preferred_style, price_band`. That covers who, how to greet them, where to send it and what to say. Surname, postcode, spend, purchase history and consent dates stay inside the CRM. A campaign tool does not need them, and every extra column is one more copy of personal data to protect.
