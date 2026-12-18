"""IRRRL Desk: prove the Python mirror (python/irrrl_calc.py) agrees with the JavaScript.

Run after `node test/run.js --json`. Checks every calc golden against its expectation in Python, then
compares Python and JavaScript outputs on every calc case and on the numbers behind every engine scenario.
"""
from __future__ import annotations

import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "python"))
import irrrl_calc as C  # noqa: E402

FN = {"seasoning": C.seasoning, "lcsDeadline": C.lcs_deadline, "dropAtLeast": C.drop_at_least, "rateDrop": C.rate_drop,
      "pi": C.pi, "recoup": C.recoup, "maxLoan": C.max_loan, "pitiChange": C.piti_change}
js = json.load(open(os.path.join(HERE, "out", "results.json")))
# fee flags come from src/rules.js (written by run.js), so a catalogue change reaches both sides
RECOUP_CATS = {k for k, v in js["fees"].items() if v["recoup"]}
NOT_ALLOWED = {k for k, v in js["fees"].items() if v["allowed"] is False}
gold = json.load(open(os.path.join(HERE, "golden-calc.json")))
ok = bad = 0
fails = []


def same(a, b):
    if isinstance(a, float) or isinstance(b, float):
        return a is not None and b is not None and abs(a - b) < 1e-9
    return a == b


def cmp(label, got, exp):
    global ok, bad
    if isinstance(exp, dict):
        for k, v in exp.items():
            cmp(label + "." + k, (got or {}).get(k), v)
        return
    if same(got, exp):
        ok += 1
    else:
        bad += 1
        fails.append(f"{label}: expected {exp!r}, got {got!r}")


for c in gold["cases"]:
    got = FN[c["fn"]](*c["args"])
    cmp("py " + c["id"], got, c["expect"])
    cmp("parity " + c["id"], got, js["calc"][c["id"]])

for cid, e in js["engine"].items():
    L, n = e["loan"], e["numbers"]
    p, nl, ff = L["prior"], L["newLoan"], L["fundingFee"]
    new_pi = nl["piPayment"] if nl.get("piPayment") not in ("", None) else C.pi(nl["loanAmount"], nl["noteRate"], nl["termMonths"])
    cmp(f"parity {cid} newPI", new_pi, n["newPI"])
    first = p["modFirstPaymentDue"] if p.get("modified") else p["firstPaymentDue"]
    s = C.seasoning(first, nl["noteDate"], p["payments"], p.get("sixthPaymentDate"))
    if s:
        cmp(f"parity {cid} seasoning", s, n["seasoning"])
    fees = [f for f in L["fees"] if (C.cents(f.get("amount")) or 0) > 0]
    credits = C.cents(L.get("lenderCredits")) or 0
    ff_pct = 0 if ff.get("exempt") else 0.5
    loan_c = C.cents(nl["loanAmount"])
    ff_c = C.js_round(loan_c * ff_pct / 100) if loan_c is not None else None
    cmp(f"parity {cid} fundingFee", ff_c, n["fundingFee"])
    m3 = C.recoup(C.sum_fees(fees, lambda f: f["cat"] in RECOUP_CATS) - credits, p["piPayment"], new_pi)
    m4 = C.recoup(C.sum_fees(fees) + (ff_c or 0) - credits, p["piPayment"], new_pi)
    cmp(f"parity {cid} recoupElig", m3, n["recoupElig"])
    cmp(f"parity {cid} recoupStatement", m4, n["recoupStatement"])
    financed = C.sum_fees(fees, lambda f: not f.get("outside") and f["cat"] != "discount" and f["cat"] not in NOT_ALLOWED)
    ml = C.max_loan({"payoffPrincipal": p["payoffPrincipal"], "accruedInterest": p["accruedInterest"], "lateCharges": p["lateCharges"],
                     "energyCost": min(float(L["cash"].get("energyCost") or 0), 6000), "cashFromVeteran": L["cash"].get("fromVeteran"),
                     "financedCostsCents": financed, "discountPct": min(float(nl.get("discountPct") or 0), 2) if nl.get("discountFinanced") else 0,
                     "fundingFeePct": ff_pct if ff.get("financed") else 0})
    cmp(f"parity {cid} maxLoan", ml, n["maxLoan"])
    pc = C.piti_change(p.get("piti"), nl.get("piti"))
    cmp(f"parity {cid} piti", pc, n["piti"])
    dl = C.lcs_deadline(L["disclosures"].get("application"))
    cmp(f"parity {cid} lcsDeadline", dl, n.get("lcsDeadline"))

print(f"python: {ok} passed, {bad} failed")
for f in fails:
    print("  FAIL " + f)
sys.exit(1 if bad else 0)
