# IRRRL Desk

A review desk for VA Interest Rate Reduction Refinancing Loans. The underwriter enters the file (or opens a saved
one) and the desk runs every VA IRRRL test, shows the citation and official source beside each result, builds the
document checklist the file needs, and prints a signed write-up. It is one HTML file: it opens from a file or any
static host, needs nothing installed, and sends nothing anywhere.

Results support the underwriter's decision. They do not replace VA guidance, investor guidelines or legal review.

## Open it

    python build.py          # writes dist/IRRRL-Desk.html

Open `dist/IRRRL-Desk.html` in a browser. Pick a made-up sample from the menu and press **Load the sample** to see
it work, or **New file** to start one. Every edit re-runs the checks.

## What it checks

| ID | Check | Source |
|---|---|---|
| V1 | VA to VA, first lien (other liens and VA partial claims subordinated or paid) | Handbook Ch. 6, 1.a, 1.j |
| V2 | Obligors and entitlement (Handbook Table 2) | Handbook Ch. 6, 1.h, 1.k |
| V3 | Prior-occupancy certification | Handbook Ch. 6, 1.m |
| V4 | Seasoning: 210 days from the first payment due date and 6 consecutive payments | 38 U.S.C. 3709(c); Circ. 26-19-22, 3.c |
| V5 | Rate drop: 0.50 fixed to fixed, 2.00 fixed to ARM | 3709(b); Circ. 26-19-22, 3.b |
| V6 | Discount points: 2 financed at most; LTV limits when the drop comes only from points | 3709(b); 38 CFR 36.4307(a)(4) |
| V7 | Recoupment within 36 months (funding fee, escrow, taxes and prepaids left out) | 3709(a); Circ. 26-19-22, 3.a |
| V8 | No fees when P&I does not drop | Circ. 26-19-22, 3.a(1)(b) |
| V9 | Loan Comparison Statement: timing, content, certification, the all-cost recoupment figure | Circ. 26-19-22, 3.d |
| V10 | Maximum loan amount, rounded down | Handbook Ch. 6, 1.e, 1.g; 36.4313(e); Form 26-8923 |
| V11 | Cash to the veteran: energy reimbursement up to $6,000, $500 consult line | Handbook Ch. 6, 1.f |
| V12 | Term: original + 10 years, at most 30 years | Handbook Ch. 6, 1.i |
| V13 | 20% PITI rise (credit and certification) and 30-day delinquency (prior approval) | Handbook Ch. 6, 1.c, 1.o, 2.a |
| V14 | Funding fee 0.50% or exemption evidence; pending claims | 36.4313(e); VA funding fee page |
| V15 | Fees allowed, 1% flat charge, state deviations, provider invoices | 36.4313; Circ. 26-24-19 Chg. 1 |

Where VA's sources are silent the desk applies the stricter reading and says so on screen. The readings Ed approved on
2026-12-18 are listed in `src/rules.js` (`DECISIONS`).

## Layout

| Path | What it holds |
|---|---|
| `src/rules.js` | Every rule's citation, source link and date checked; the fee catalogue; Table 2; the funding fee rate |
| `src/calc.js` | The arithmetic (P&I, seasoning, recoupment, maximum loan, PITI change, statement deadline) |
| `src/engine.js` | Checks V1 to V15, the verdict, the document checklist, the Encompass paste-back text |
| `src/dates.js` | Business-day calendar, copied from Once Over (uw-tools) and kept independent |
| `src/print.js`, `src/ui.js`, `src/index.html`, `src/desk.css` | The write-up and the screen |
| `src/samples.js` | Made-up files for the demo and the tests |
| `python/irrrl_calc.py` | A separate Python copy of the arithmetic |
| `test/` | Goldens, the Node runner, the Python parity check, the headless screen check |

## Tests

    python run_tests.py

Runs the goldens (VA's own worked examples first, then every boundary: 209/210/211 days, 0.50 and 2.00 points,
36.00 and 36.01 months, 19.99% and 20.00%, $500 and $500.01), the Python parity check, the build, and the screen
checks in headless Chromium (Playwright). All test loans are made up.

## Ground rules

- Rules come from official VA and federal sources only: statute, 38 CFR Part 36, the Lender's Handbook on KnowVA,
  then circulars. No lender or borrower material is in this repository.
- Anything that changes on a schedule (funding fee rate, fee catalogue, state deviations) is data in `src/rules.js`.

## Not built yet

- **Investor overlays (M4):** a lender-loaded file of extra requirements, shown in their own column.
- **Encompass paste (M5):** waiting on a sample field export.
- **Form 26-8923 line-by-line view:** the maximum loan is computed from its definition (payoff and allowable costs,
  with discount and funding fee as percentages of the final loan); a line-by-line mirror needs a clean copy of the
  Nov 2024 form.
