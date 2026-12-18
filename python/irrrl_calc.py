"""IRRRL Desk: Python mirror of src/calc.js (and the date helpers it uses from src/dates.js).

Written separately from the JavaScript so the golden cases are proven twice; test/parity.py compares
the two. Money in whole cents, rates in percent, dates as ISO strings.
"""
from __future__ import annotations

import datetime as dt
import math


def js_round(x: float) -> int:
    """JavaScript Math.round: halves go up."""
    return math.floor(x + 0.5)


def cents(v):
    if v is None or v == "":
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(f):
        return None
    return js_round(f * 100)


def milli(r):
    if r is None or r == "":
        return None
    return js_round(float(r) * 1000)


def parse(s):
    try:
        return dt.date.fromisoformat(s) if isinstance(s, str) and len(s) == 10 else None
    except ValueError:
        return None


def add_days(s, n):
    d = parse(s)
    return (d + dt.timedelta(days=n)).isoformat() if d else None


def diff_days(a, b):
    x, y = parse(a), parse(b)
    return (y - x).days if x and y else None


def _nth_weekday(y, m, wd, n):  # wd: Monday=0 (Python) ; JS uses Sunday=0
    first = dt.date(y, m, 1)
    off = (wd - first.weekday()) % 7
    return first + dt.timedelta(days=off + (n - 1) * 7)


def _last_weekday(y, m, wd):
    nxt = dt.date(y + (m == 12), m % 12 + 1, 1)
    last = nxt - dt.timedelta(days=1)
    return last - dt.timedelta(days=(last.weekday() - wd) % 7)


def federal_holidays(y):
    """5 U.S.C. 6103(a) holidays on their actual dates."""
    return {
        dt.date(y, 1, 1), _nth_weekday(y, 1, 0, 3), _nth_weekday(y, 2, 0, 3), _last_weekday(y, 5, 0),
        dt.date(y, 6, 19), dt.date(y, 7, 4), _nth_weekday(y, 9, 0, 1), _nth_weekday(y, 10, 0, 2),
        dt.date(y, 11, 11), _nth_weekday(y, 11, 3, 4), dt.date(y, 12, 25),
    }


def _observed(y):
    out = set()
    for h in federal_holidays(y):
        out.add(h - dt.timedelta(days=1) if h.weekday() == 5 else h + dt.timedelta(days=1) if h.weekday() == 6 else h)
    return out


def is_specific(d):
    return d.weekday() != 6 and d not in federal_holidays(d.year)


def is_general(d):
    return d.weekday() < 5 and d not in _observed(d.year)


def add_business(s, n, pred):
    d = parse(s)
    left = n
    while left > 0:
        d += dt.timedelta(days=1)
        if pred(d):
            left -= 1
    return d.isoformat()


def pi(amount, rate_pct, months):
    try:
        L, n, r = float(amount), float(months), float(rate_pct) / 1200
    except (TypeError, ValueError):
        return None
    if not (L > 0) or not (n > 0):
        return None
    if r == 0:
        return js_round(L / n * 100) / 100
    return js_round(L * r / (1 - (1 + r) ** (-n)) * 100) / 100


def rate_drop(old, new):
    a, b = milli(old), milli(new)
    return None if a is None or b is None else (a - b) / 1000


def drop_at_least(old, new, points):
    a, b = milli(old), milli(new)
    return None if a is None or b is None else (a - b) >= js_round(points * 1000)


def seasoning(first_due, note_date, payments, sixth=None):
    if not parse(first_due) or not parse(note_date):
        return None
    d210 = add_days(first_due, 210)
    six = sixth if parse(sixth or "") else None
    on = six if six and six > d210 else d210
    p = int(payments or 0)
    return {"date210": d210, "sixth": six, "seasonedOn": on, "daysFromFirstDue": diff_days(first_due, note_date), "payments": p, "ok": p >= 6 and note_date >= on}


def sum_fees(fees, pred=None):
    c = 0
    for f in fees or []:
        v = cents(f.get("amount"))
        if v and (pred is None or pred(f)):
            c += v
    return c


def recoup(cost_cents, pi_old, pi_new):
    o, n = cents(pi_old), cents(pi_new)
    cost = max(0, cost_cents or 0)
    if o is None or n is None:
        return {"cost": cost, "drop": None, "months": None, "within36": None}
    drop = o - n
    if drop <= 0:
        return {"cost": cost, "drop": drop, "months": None, "within36": cost == 0}
    return {"cost": cost, "drop": drop, "months": cost / drop, "within36": cost <= 36 * drop}


def max_loan(p):
    base = sum((cents(p.get(k)) or 0) for k in ("payoffPrincipal", "accruedInterest", "lateCharges", "energyCost")) - (cents(p.get("cashFromVeteran")) or 0) + (p.get("financedCostsCents") or 0)
    d, f = (float(p.get("discountPct") or 0)) / 100, (float(p.get("fundingFeePct") or 0)) / 100
    if not (base > 0) or d + f >= 1:
        return {"base": base, "max": None}
    mx = math.floor(base / (1 - d - f))
    return {"base": base, "max": mx, "discount": js_round(mx * d), "fundingFee": js_round(mx * f)}


def piti_change(old, new):
    o, n = cents(old), cents(new)
    if not (o and o > 0) or n is None:
        return None
    bp = js_round((n - o) * 10000 / o)
    return {"pct": bp / 100, "shock": bp >= 2000}


def lcs_deadline(application):
    if not parse(application):
        return None
    return {"specific": add_business(application, 3, is_specific), "general": add_business(application, 3, is_general)}
