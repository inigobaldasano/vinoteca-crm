# AI log

> **Draft. Make it yours before handing in.** The items below really happened while the code was being generated, and each was caught by checking a number against the data. The brief marks whether *you* were steering, so add the parts only you can write (marked ✍️), and cut anything you can't explain in your own words.

**Tool used:** Claude (Anthropic), for the SQL schema and resolution routine, the synthetic data generator, the Next.js screens and first drafts of these documents. Decisions on the business, the identity rule and what to refuse to merge: ✍️ *say which were yours and which you accepted after questioning them.*

## 1 · Asked for and got straight away
- The table shapes, adapted from the padel-club model in the brief (three sources, contact, link table, interactions), plus a consent-event table and a review queue.
- Normalisation functions that return NULL instead of guessing (email, Spanish phone, name, three date formats, decimal comma).
- The screens: contacts list, contact detail with the "sources resolved into this contact" table, the segment builder with a live count, CSV export.

## 2 · What it got confidently wrong, and how it was caught
- **The test data lied about itself.** The generator's defect list said 5 malformed emails were injected. The normalisation report (nulls per field) showed only 4. The cause: the code that broke emails by replacing ".com" with ",com" did nothing when the email happened to be in capitals (".COM"), so one "malformed" email was actually valid. Without comparing the null count to the defect list, every later number would have been graded against a wrong ground truth. Fixed with a case-insensitive replace.
- **"0 of 17 automatic merges are correct."** The first version of the scorecard reported that every pass-3 merge was wrong. That number was false: the check compared people using the *surviving* contact ID, and after a merge the dead ID no longer appears there, so no pair could ever match. Checking the merges one by one against the ground truth showed 17 of 17 correct. The query now uses the contact each row first resolved to.
- **A plausible sentence with no data behind it.** The data quality screen said "most unreachable contacts are till customers". Running the query showed 93 of 223, not most. The sentence now prints the live figure.
- **Explanations written before checking.** A first draft of the docs said two split people were missed because "the till never recorded a postcode". Looking at the rows showed one case was that and the other was a phone typed into the name box. The same happened with the count of unusable emails (6, not 5): the extra one is an exact duplicate of an injected row.
- **Not wrong, but checked:** pass 3 reported 17 merges for 12 injected "two emails, one phone" people. Against the ground truth all 17 are correct. Some people had a third contact from the till, founded while their phone was still shared by two contacts.

## 3 · What I wrote or fixed myself
✍️ *e.g. the business paragraph in your own words; the decision that pass 4 never merges; that an unticked box is not an unsubscribe; that anonymous till sales are not people; any change you made to the screens or the data; the Supabase/Vercel setup.*

## 4 · One thing I understand now that I didn't before
✍️ *e.g. why the link table is what makes a merge explainable and reversible; or why "620 customers" and "457 people" are both true.*
