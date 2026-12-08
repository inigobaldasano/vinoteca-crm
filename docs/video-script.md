# Video script · under 3 minutes

Screen-share the **live Vercel URL**, not localhost. Rehearse once. Part 3 is done **with the code closed**, from memory.

**1 · Business and problem (≈20 s) · Overview screen**
"El Sarmiento is a small wine shop in Madrid that sells over the counter, online and at monthly tastings. Three systems: the web knows people by email, the till by loyalty card, and the tasting sheet often only has a name and a mobile. Together they think the shop has 620 customers. There are 457 people. Today the shop can't see who buys in both places, or prove who agreed to receive emails."

**2 · One person, three sources (≈50 s) · open C-0151 (Lucía Navarro)**
"This is one person. Her timeline mixes web orders, till tickets and a tasting. Down here is *why* the CRM thinks these ten rows are her: some joined on email, some on her loyalty card. She used two different emails, so at first the CRM had her as two people; they shared a phone, so pass 3 merged them and flagged it. Her old IDs, C-0152 and C-0324, still exist and point here, so nothing that referenced them breaks." *(Click C-0152 to show the banner.)*

**3 · The identity rule, from memory (≈50 s) · Identity rule screen, but talk without reading**
"The CRM mints its own ID, because emails change, couples share them, and the till has none. Then five passes, strongest first: same email; no email, same card or phone; two contacts sharing a phone get merged and flagged; same name and postcode go to a review queue and are **never** merged automatically, because they can be a father and son: there are three such pairs in this data; and anything left becomes its own person. Checked against the ground truth: every automatic merge is right, and the mistakes it can make are flagged."

**4 · One quality number and what to do (≈40 s) · Data quality screen**
"Almost half the base, 223 of 457, can't be reached on any channel. 93 of them came in through the till and have no email at all, because the loyalty-card form never asks for one. That isn't fixed with a campaign; it's fixed at the counter: ask card holders for an email and consent in exchange for a reserved tasting seat. And note that consent isn't a checkbox in the segment builder. It's enforced in the database, so nobody who hasn't opted in can end up in an audience."

*(Optional, if time: Segments → open "Quiet for 9 months", say "saving stores the rule, not the list; reopen it next month and the count will have moved", press Export and show the row count matches.)*
