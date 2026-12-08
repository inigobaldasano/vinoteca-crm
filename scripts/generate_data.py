"""
Vinoteca El Sarmiento - synthetic data generator.

Everything here is INVENTED. Names are random combinations of common Spanish
first names and surnames, emails use the reserved example.com / .org / .net
domains, and phone numbers are random digits. No real person is in this data.

Produces three source files, each with its own identifiers and its own idea
of who somebody is, with defects injected ON PURPOSE:
  data/online_orders.csv     web shop orders   (email always, phone optional)
  data/store_tickets.csv     shop till / TPV   (NO email; loyalty card + phone)
  data/tasting_signups.csv   tasting sign-ups  (email often missing)

And the ground truth, which is never loaded into the CRM's source tables:
  data/ground_truth/row_truth.csv   which invented person each row really is
  data/ground_truth/defects.json    exactly which defects were injected, and how many

Run:  python3 scripts/generate_data.py      (seeded: same output every time)
"""
import csv, json, os, random, re, unicodedata
from datetime import date, datetime, timedelta

random.seed(20261208)
OUT = os.path.join(os.path.dirname(__file__), "..", "data")
TRUTH = os.path.join(OUT, "ground_truth")
os.makedirs(TRUTH, exist_ok=True)

AS_OF = date(2026, 12, 1)
START = date(2023, 1, 9)
END = date(2026, 11, 30)

FIRST = ["María", "Lucía", "Carmen", "Ana", "Elena", "Paula", "Laura", "Marta", "Sofía", "Irene",
         "Cristina", "Beatriz", "Alicia", "Nuria", "Rocío", "Inés", "Pilar", "Raquel", "Silvia", "Teresa",
         "Julia", "Clara", "Noelia", "Begoña", "Ainhoa", "Javier", "Carlos", "José", "Manuel", "David",
         "Daniel", "Pablo", "Álvaro", "Jorge", "Alberto", "Sergio", "Fernando", "Luis", "Miguel", "Andrés",
         "Iván", "Rubén", "Óscar", "Raúl", "Víctor", "Gonzalo", "Ignacio", "Jaime", "Íñigo", "Hugo",
         "Adrián", "Rodrigo", "Diego", "Mario", "Tomás"]
SUR = ["García", "Fernández", "González", "Rodríguez", "López", "Martínez", "Sánchez", "Pérez", "Gómez", "Martín",
       "Jiménez", "Ruiz", "Hernández", "Díaz", "Moreno", "Muñoz", "Álvarez", "Romero", "Alonso", "Gutiérrez",
       "Navarro", "Torres", "Domínguez", "Vázquez", "Ramos", "Gil", "Ramírez", "Serrano", "Blanco", "Molina",
       "Morales", "Suárez", "Ortega", "Delgado", "Castro", "Ortiz", "Rubio", "Marín", "Sanz", "Núñez",
       "Iglesias", "Medina", "Garrido", "Cortés", "Castillo", "Santos", "Lozano", "Guerrero", "Cano", "Prieto",
       "Méndez", "Cruz", "Calvo", "Gallego", "Vidal", "León", "Herrera", "Márquez", "Peña", "Cabrera"]
DOMAINS = ["example.com", "example.org", "example.net"]
# Madrid postcodes, weighted towards the shop's neighbourhood (Chamberí)
POSTCODES = ["28010"] * 6 + ["28003"] * 5 + ["28015"] * 5 + ["28004"] * 3 + ["28008"] * 3 + ["28020", "28036", "28039", "28045", "28012", "28005", "28014", "28028", "28002", "28006"]

STYLES = ["tinto", "blanco", "espumoso", "rosado", "generoso", "dulce"]
STYLE_W = [45, 22, 14, 8, 7, 4]
PRODUCTS = {
    "tinto": ["Ribera del Duero Crianza 2021", "Rioja Reserva 2019", "Priorat 2020", "Toro Roble 2022", "Bierzo Mencía 2022", "Garnacha de Madrid 2023"],
    "blanco": ["Albariño Rías Baixas 2024", "Verdejo Rueda 2024", "Godello Valdeorras 2023", "Txakoli 2024"],
    "espumoso": ["Cava Brut Nature Reserva", "Corpinnat Gran Reserva", "Champagne Brut (importación)"],
    "rosado": ["Rosado de Navarra 2024", "Clarete Cigales 2024"],
    "generoso": ["Fino de Jerez", "Manzanilla de Sanlúcar", "Amontillado VORS"],
    "dulce": ["Pedro Ximénez", "Moscatel de Alejandría"],
}
BAND_PRICE = {"everyday": (8, 14), "mid": (15, 29), "premium": (30, 75)}
THEMES = ["Riberas del Duero", "Blancos atlánticos", "Burbujas para Navidad", "Generosos de Jerez",
          "Garnachas de Madrid", "Vinos de pueblo", "Rioja clásico vs moderno", "Maridaje con quesos"]

used_emails, used_phones, used_cards = set(), set(), set()


def strip_accents(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def rand_date(a, b):
    if b <= a: return a
    return a + timedelta(days=random.randint(0, (b - a).days))


def new_phone():
    while True:
        p = "6" + "".join(random.choice("0123456789") for _ in range(8))
        if p not in used_phones:
            used_phones.add(p)
            return p


def new_email(first, sur):
    base = strip_accents(f"{first}.{sur}").lower().replace(" ", "")
    while True:
        e = f"{base}{random.choice(['', str(random.randint(1, 99))])}@{random.choice(DOMAINS)}"
        if e not in used_emails:
            used_emails.add(e)
            return e


def new_card():
    while True:
        c = f"SAR-{random.randint(10000, 99999)}"
        if c not in used_cards:
            used_cards.add(c)
            return c


def phone_written(p):
    """Same number, written the way a human or a till would write it."""
    f = random.choice(["plain", "spaced", "plus", "0034", "dashed", "dots"])
    if f == "plain": return p
    if f == "spaced": return f"{p[:3]} {p[3:6]} {p[6:]}"
    if f == "plus": return f"+34 {p[:3]} {p[3:5]} {p[5:7]} {p[7:]}"
    if f == "0034": return f"0034{p}"
    if f == "dashed": return f"{p[:3]}-{p[3:6]}-{p[6:]}"
    return f"{p[:3]}.{p[3:6]}.{p[6:]}"


def name_written(n):
    r = random.random()
    if r < 0.10: return n.upper()
    if r < 0.22: return strip_accents(n)
    if r < 0.27: return "  " + n.replace(" ", "  ") + " "
    return n


def email_written(e):
    r = random.random()
    if r < 0.15: return e.upper()
    if r < 0.25: return e[0].upper() + e[1:]
    if r < 0.32: return " " + e + "  "
    return e


# ---------------------------------------------------------------------------
# 1. The invented people (the truth)
# ---------------------------------------------------------------------------
ARCHETYPES = [("online_only", 95), ("store_only", 115), ("online_store", 70), ("tasting_only", 55),
              ("tasting_online", 30), ("tasting_store", 30), ("all_three", 25)]
people = []
pid = 0
for arch, n in ARCHETYPES:
    for _ in range(n):
        pid += 1
        first = random.choice(FIRST)
        surnames = random.sample(SUR, 2)
        last = " ".join(surnames) if random.random() < 0.7 else surnames[0]
        status = random.choices(["active", "quiet", "lapsed", "new"], [48, 19, 23, 10])[0]
        first_seen = rand_date(START, date(2026, 8, 31))
        if status == "new":  # first contact in the last three months
            first_seen, status = rand_date(date(2026, 9, 1), date(2026, 11, 20)), "new"
        if status == "new":
            last_seen = rand_date(first_seen, END)
        elif status == "active":
            last_seen = rand_date(max(first_seen, date(2026, 4, 1)), END)
        elif status == "quiet":
            last_seen = rand_date(max(first_seen, date(2025, 6, 1)), date(2026, 2, 28))
        else:
            last_seen = rand_date(first_seen, max(first_seen, date(2025, 10, 31)))
        if last_seen < first_seen: last_seen = first_seen
        people.append(dict(
            pid=pid, arch=arch, status=status, first=first, last=last, full=f"{first} {last}",
            email=new_email(first, surnames[0]), phone=new_phone(),
            postcode=random.choice(POSTCODES), card=None,
            style=random.choices(STYLES, STYLE_W)[0],
            band=random.choices(["everyday", "mid", "premium"], [45, 40, 15])[0],
            first_seen=first_seen, last_seen=last_seen,
            gives_phone_online=random.random() < 0.75,
            email_consent=random.random() < 0.62, confirms=random.random() < 0.7,
            unsubscribes=False, sms_consent=random.random() < 0.45,
            walk_in=False, alt_email=None, alt_phone=None, shares_email_with=None,
        ))

by_arch = lambda *a: [p for p in people if p["arch"] in a]
has_online = lambda p: p["arch"] in ("online_only", "online_store", "tasting_online", "all_three")
has_store = lambda p: p["arch"] in ("store_only", "online_store", "tasting_store", "all_three")
has_tasting = lambda p: p["arch"] in ("tasting_only", "tasting_online", "tasting_store", "all_three")

for p in people:
    if has_store(p): p["card"] = new_card()
    if has_tasting(p) and not has_online(p): p["walk_in"] = random.random() < 0.55  # paper sheet, no email
    if p["email_consent"] and random.random() < 0.06: p["unsubscribes"] = True

defects = {}

# D1 · 12 people used two different emails, always with the same phone
d1 = random.sample([p for p in people if has_online(p)], 12)
for p in d1:
    p["alt_email"] = new_email(p["first"], p["last"].split()[0])
    p["gives_phone_online"] = True
    p["two_email"] = True
defects["D1_same_phone_two_emails"] = {"people": 12, "pids": [p["pid"] for p in d1]}

# D8 · 10 people changed phone: web knows the old one, the till the new one
d8 = random.sample([p for p in by_arch("online_store", "all_three") if p not in d1], 10)
for p in d8:
    p["alt_phone"] = new_phone()
    p["gives_phone_online"] = True
defects["D8_changed_phone_web_vs_store"] = {"people": 10, "pids": [p["pid"] for p in d8]}

# D2 · 5 couples share one mailbox at the online shop (two people, one email)
d2 = []
for owner in random.sample([p for p in by_arch("online_only") if p not in d1], 5):
    pid += 1
    first = random.choice([f for f in FIRST if f != owner["first"]])
    partner = dict(owner)
    partner.update(pid=pid, arch="online_only", first=first, full=f"{first} {owner['last']}",
                   phone=new_phone(), gives_phone_online=random.random() < 0.5, shares_email_with=owner["pid"],
                   alt_email=None, alt_phone=None, card=None, style=random.choices(STYLES, STYLE_W)[0])
    people.append(partner)
    d2.append((owner["pid"], partner["pid"]))
defects["D2_shared_family_email"] = {"couples": 5, "pairs": d2}

# D7 · 3 namesakes: two different people, same full name, same postcode (parent and child)
d7 = []
for a in random.sample([p for p in by_arch("store_only")], 3):
    pid += 1
    b = dict(a)
    b.update(pid=pid, phone=new_phone(), card=new_card(), email=new_email(a["first"], a["last"].split()[0]),
             first_seen=rand_date(START, date(2026, 6, 30)), style=random.choice(STYLES), alt_email=None, alt_phone=None)
    b["last_seen"] = rand_date(b["first_seen"], END)
    people.append(b)
    d7.append((a["pid"], b["pid"]))
defects["D7_namesakes_same_postcode"] = {"pairs": 3, "pids": d7}

# ---------------------------------------------------------------------------
# 2. What each source saw
# ---------------------------------------------------------------------------
online, store, tastings, truth = [], [], [], []


def price_for(p):
    lo, hi = BAND_PRICE[p["band"]]
    return random.uniform(lo, hi)


def event_dates(p, n):
    return sorted(rand_date(p["first_seen"], p["last_seen"]) for _ in range(n))


def style_for(p):
    return p["style"] if random.random() < 0.7 else random.choices(STYLES, STYLE_W)[0]


oid = 10450
for p in people:
    if not has_online(p): continue
    n = random.choices([1, 2, 3, 4, 5, 6, 8], [38, 24, 14, 10, 6, 5, 3])[0]
    if p["status"] == "new": n = random.choices([1, 2], [80, 20])[0]
    if p.get("two_email"): n = max(n, 2)
    ds = event_dates(p, n)
    for i, d in enumerate(ds):
        oid += random.randint(1, 9)
        email = p["email"]
        if p.get("two_email") and i >= len(ds) // 2: email = p["alt_email"]
        st = style_for(p)
        bottles = random.choice([3, 3, 6, 6, 6, 12])
        amount = round(bottles * price_for(p) + random.choice([0, 0, 4.95]), 2)
        optin = "yes" if p["email_consent"] else "no"
        if p["unsubscribes"] and i == len(ds) - 1 and len(ds) > 1: optin = "unsubscribed"
        online.append(dict(order_id=f"WEB-{oid}", ordered_at=d.isoformat(), email=email_written(email),
                           first_name=name_written(p["first"]), last_name=name_written(p["last"]),
                           phone=phone_written(p["phone"]) if p["gives_phone_online"] and random.random() < 0.92 or p.get("two_email") or p in d8 else "",
                           shipping_postcode=p["postcode"], product=random.choice(PRODUCTS[st]), wine_style=st,
                           bottles=str(bottles), amount_eur=f"{amount:.2f}", newsletter_optin=optin,
                           optin_confirmed="true" if p["email_consent"] and p["confirms"] else "false",
                           _pid=p["pid"]))

tid = 300100
for p in people:
    if not has_store(p): continue
    n = random.choices([1, 2, 3, 4, 6, 8, 12], [26, 20, 15, 13, 12, 8, 6])[0]
    if p["status"] == "new": n = random.choices([1, 2], [80, 20])[0]
    for d in event_dates(p, n):
        tid += random.randint(1, 40)
        if d.weekday() == 6: d += timedelta(days=1)
        if d > END: d = END
        hh, mm = random.randint(10, 20), random.choice([0, 5, 12, 18, 25, 33, 41, 47, 52])
        st = style_for(p)
        bottles = random.choice([1, 1, 1, 2, 2, 3, 6])
        amount = round(bottles * price_for(p), 2)
        phone = p["alt_phone"] or p["phone"]
        store.append(dict(ticket_id=f"T{tid}", sold_at=f"{d:%d/%m/%Y} {hh:02d}:{mm:02d}", loyalty_card=p["card"],
                          customer_name=name_written(p["full"]),
                          phone=phone_written(phone) if random.random() < 0.95 else "",
                          postcode=p["postcode"] if random.random() < 0.92 else "",
                          product=random.choice(PRODUCTS[st]), wine_style=st, bottles=str(bottles),
                          amount_eur=f"{amount:.2f}".replace(".", ","),
                          sms_optin="S" if p["sms_consent"] else "N", _pid=p["pid"]))

# D9 · 40 anonymous till sales: no card, nobody gave a name
for _ in range(40):
    tid += random.randint(1, 40)
    d = rand_date(START, END)
    st = random.choices(STYLES, STYLE_W)[0]
    b = random.choice([1, 1, 2])
    store.append(dict(ticket_id=f"T{tid}", sold_at=f"{d:%d/%m/%Y} {random.randint(10, 20):02d}:{random.randint(0, 59):02d}",
                      loyalty_card="", customer_name="", phone="", postcode="", product=random.choice(PRODUCTS[st]),
                      wine_style=st, bottles=str(b), amount_eur=f"{b * random.uniform(8, 25):.2f}".replace(".", ","),
                      sms_optin="", _pid="anonymous"))
defects["D9_anonymous_till_sales"] = {"rows": 40}

# Tasting calendar: one tasting a month, second Thursday
tasting_days = []
d = date(2023, 1, 12)
while d <= END:
    first_day = d.replace(day=1)
    thu = first_day + timedelta(days=(3 - first_day.weekday()) % 7 + 7)
    if thu <= END: tasting_days.append(thu)
    d = (first_day + timedelta(days=32)).replace(day=1)

sid = 5000
for p in people:
    if not has_tasting(p): continue
    n = random.choices([1, 2, 3], [68, 22, 10])[0]
    pool = [t for t in tasting_days if p["first_seen"] - timedelta(days=40) <= t <= p["last_seen"] + timedelta(days=5)] or [min(tasting_days, key=lambda t: abs((t - p["first_seen"]).days))]
    for t in sorted(random.sample(pool, min(n, len(pool)))):
        sid += 1
        signed = datetime.combine(t - timedelta(days=random.randint(1, 20)), datetime.min.time()) + timedelta(hours=random.randint(9, 22), minutes=random.randint(0, 59))
        email = "" if p["walk_in"] else (p["alt_email"] if p.get("two_email") and random.random() < 0.5 else p["email"])
        tastings.append(dict(signup_id=f"CATA-{sid}", signed_up_at=signed.strftime("%Y-%m-%dT%H:%M"), tasting_date=f"{t:%d-%m-%Y}",
                             tasting_theme=THEMES[(t.month + t.year) % len(THEMES)], full_name=name_written(p["full"]),
                             email=email_written(email) if email else "",
                             mobile=phone_written(p["phone"]) if (p["walk_in"] or random.random() < 0.85) else "",
                             postcode=p["postcode"] if random.random() < 0.8 else "",
                             attended="si" if random.random() < 0.8 else "no",
                             consent_email="si" if (email and p["email_consent"]) else "no", _pid=p["pid"]))

# ---------------------------------------------------------------------------
# 3. Row-level defects on top
# ---------------------------------------------------------------------------
# D3 · 8 rows with a phone typed into the name field (5 with the phone box left empty)
d3 = random.sample([r for r in store if r["_pid"] != "anonymous"], 5) + random.sample(tastings, 3)
for i, r in enumerate(d3):
    ph = r.get("phone") or r.get("mobile") or "612000000"
    if "customer_name" in r:
        r["customer_name"] = ph if ph else phone_written(next(p for p in people if p["pid"] == r["_pid"])["phone"])
        if i < 5: r["phone"] = ""; r["loyalty_card"] = "" if i < 2 else r["loyalty_card"]
    else:
        r["full_name"] = ph or "600 000 000"
defects["D3_phone_typed_in_name_field"] = {"rows": 8, "of_which_phone_box_empty": 5, "of_which_card_also_missing": 2}

# D5 · 6 rows with a phone too short to be valid
for r in random.sample([r for r in store if r["phone"]], 4) + random.sample([r for r in tastings if r["mobile"]], 2):
    key = "phone" if "phone" in r else "mobile"
    r[key] = r[key].replace(" ", "")[:-2] if not r[key].startswith(("+", "00")) else r[key][:-3]
defects["D5_invalid_phone_too_short"] = {"rows": 6}

# D6 · 5 tasting rows with a malformed email (transcribed from paper)
d6 = random.sample([r for r in tastings if r["email"]], 5)
for i, r in enumerate(d6):
    e = r["email"].strip()
    r["email"] = [e.replace("@", ""), re.sub(r"\.(com|org|net)$", r",\1", e, flags=re.I), e.replace("@", "@@"), e.split("@")[0] + "@", e.replace("@", " at ")][i]
defects["D6_malformed_email"] = {"rows": 5}

# D10 · 3 till tickets with an impossible date
for r in random.sample([r for r in store if r["_pid"] != "anonymous"], 3):
    r["sold_at"] = "31/02/2025 " + r["sold_at"][-5:]
defects["D10_impossible_date"] = {"rows": 3, "value": "31/02/2025"}

# D4 · 15 exact duplicate rows (till export run twice, double-clicked web form)
dups_store = random.sample(store, 10)
dups_tast = random.sample(tastings, 5)
store.extend(dict(r) for r in dups_store)
tastings.extend(dict(r) for r in dups_tast)
defects["D4_exact_duplicate_rows"] = {"rows": 15, "store_tickets": 10, "tastings": 5}

# Shuffle each file (sources never arrive in a tidy order), then write.
random.shuffle(online); random.shuffle(store); random.shuffle(tastings)


def write(name, rows, cols, source):
    with open(os.path.join(OUT, name), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for i, r in enumerate(rows, start=1):
            w.writerow([r[c] for c in cols])
            truth.append(dict(source=source, raw_id=i, true_person=r["_pid"]))


write("online_orders.csv", online, ["order_id", "ordered_at", "email", "first_name", "last_name", "phone", "shipping_postcode",
                                    "product", "wine_style", "bottles", "amount_eur", "newsletter_optin", "optin_confirmed"], "online_orders")
write("store_tickets.csv", store, ["ticket_id", "sold_at", "loyalty_card", "customer_name", "phone", "postcode",
                                   "product", "wine_style", "bottles", "amount_eur", "sms_optin"], "store_tickets")
write("tasting_signups.csv", tastings, ["signup_id", "signed_up_at", "tasting_date", "tasting_theme", "full_name", "email",
                                        "mobile", "postcode", "attended", "consent_email"], "tastings")

with open(os.path.join(TRUTH, "row_truth.csv"), "w", newline="") as f:
    w = csv.DictWriter(f, ["source", "raw_id", "true_person"])
    w.writeheader(); w.writerows(truth)

real_people = {t["true_person"] for t in truth if t["true_person"] != "anonymous"}
multi = {}
for t in truth:
    if t["true_person"] != "anonymous": multi.setdefault(t["true_person"], set()).add(t["source"])
defects["_totals"] = {
    "rows": {"online_orders": len(online), "store_tickets": len(store), "tastings": len(tastings), "all": len(truth)},
    "real_people_in_data": len(real_people),
    "people_in_more_than_one_source": sum(1 for s in multi.values() if len(s) > 1),
    "tasting_rows_without_email": sum(1 for r in tastings if not r["email"].strip()),
    "online_rows_without_phone": sum(1 for r in online if not r["phone"]),
    "formats": {"online_orders.ordered_at": "yyyy-mm-dd", "store_tickets.sold_at": "dd/mm/yyyy hh:mi",
                "tastings.tasting_date": "dd-mm-yyyy", "store_tickets.amount_eur": "decimal comma"},
}
with open(os.path.join(TRUTH, "defects.json"), "w") as f:
    json.dump(defects, f, indent=2, ensure_ascii=False)
print(json.dumps(defects["_totals"], indent=2))
