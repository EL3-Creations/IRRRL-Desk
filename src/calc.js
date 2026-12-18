/* IRRRL Desk — calc.js
 * The arithmetic, with nothing about screens or rules in it. Mirrored line for line in
 * python/irrrl_calc.py; test/parity.py proves the two agree.
 *
 * Money is handled in whole cents. Rates are percents (6.5 = 6.5%). Dates are ISO strings.
 *
 * Runs in the browser (window.IRRRLCalc) and in Node (module.exports).
 */
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./dates.js') : root.DDDates;

  const cents = v => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Math.round(Number(v) * 100);
  const dollars = c => (c == null ? null : c / 100);
  // rate in thousandths of a percent, so 0.50 points compares exactly
  const milli = r => (r == null || r === '' || !Number.isFinite(Number(r))) ? null : Math.round(Number(r) * 1000);

  // M2: level monthly principal and interest, rounded to the cent.
  function pi(amount, ratePct, months) {
    const L = Number(amount), n = Number(months), r = Number(ratePct) / 1200;
    if (!(L > 0) || !(n > 0) || !Number.isFinite(r)) return null;
    if (r === 0) return Math.round(L / n * 100) / 100;
    return Math.round(L * r / (1 - Math.pow(1 + r, -n)) * 100) / 100;
  }

  // Rate drop in points (old - new), exact to a thousandth.
  function rateDrop(oldRate, newRate) {
    const a = milli(oldRate), b = milli(newRate);
    return (a == null || b == null) ? null : (a - b) / 1000;
  }
  function dropAtLeast(oldRate, newRate, points) {
    const a = milli(oldRate), b = milli(newRate);
    return (a == null || b == null) ? null : (a - b) >= Math.round(points * 1000);
  }

  // M1: seasoning. Seasoned on the later of firstDue + 210 days and the date of the 6th consecutive
  // payment (when known). ok when the note date is on or after it and 6 payments were made.
  function seasoning(firstDue, noteDate, payments, sixthDate) {
    if (!D.valid(firstDue) || !D.valid(noteDate)) return null;
    const d210 = D.addDays(firstDue, 210);
    const six = D.valid(sixthDate) ? sixthDate : null;
    const on = six && D.cmp(six, d210) > 0 ? six : d210;
    const enough = Number(payments) >= 6;
    return { date210: d210, sixth: six, seasonedOn: on, daysFromFirstDue: D.diffDays(firstDue, noteDate), payments: Number(payments) || 0, ok: enough && D.cmp(noteDate, on) >= 0 };
  }

  // Sum of fee amounts in cents, filtered by a predicate on each fee.
  function sumFees(fees, pred) {
    let c = 0;
    for (const f of fees || []) { const v = cents(f.amount); if (v && (!pred || pred(f))) c += v; }
    return c;
  }

  // M3 (eligibility) and M4 (statement): costs over the monthly P&I drop. Months are not rounded.
  // within36 compares in cents so 36.00 passes and 36.01 fails exactly.
  function recoup(costCents, piOld, piNew) {
    const o = cents(piOld), n = cents(piNew);
    const cost = Math.max(0, costCents || 0);
    if (o == null || n == null) return { cost, drop: null, months: null, within36: null };
    const drop = o - n;
    if (drop <= 0) return { cost, drop, months: null, within36: cost === 0 };
    return { cost, drop, months: cost / drop, within36: cost <= 36 * drop };
  }

  // M5: maximum loan. base = payoff principal + accrued interest + late charges + energy improvements
  // - cash from the veteran + financed allowable costs and prepaids (origination included). Discount
  // and funding fee are percentages of the final loan, so L = base / (1 - d - f), rounded down to the cent.
  function maxLoan(p) {
    const base = (cents(p.payoffPrincipal) || 0) + (cents(p.accruedInterest) || 0) + (cents(p.lateCharges) || 0)
      + (cents(p.energyCost) || 0) - (cents(p.cashFromVeteran) || 0) + (p.financedCostsCents || 0);
    const d = (Number(p.discountPct) || 0) / 100, f = (Number(p.fundingFeePct) || 0) / 100;
    if (!(base > 0) || d + f >= 1) return { base, max: null };
    const max = Math.floor(base / (1 - d - f));
    return { base, max, discount: Math.round(max * d), fundingFee: Math.round(max * f) };
  }

  // M6: PITI change as a percent of the old PITI, to two decimals; shock at 20.00% or more.
  function pitiChange(oldPiti, newPiti) {
    const o = cents(oldPiti), n = cents(newPiti);
    if (!(o > 0) || n == null) return null;
    const bp = Math.round((n - o) * 10000 / o); // hundredths of a percent
    return { pct: bp / 100, shock: bp >= 2000 };
  }

  // M7: Loan Comparison Statement deadline, application date + 3 business days.
  function lcsDeadline(application, profile) {
    if (!D.valid(application)) return null;
    return { specific: D.addSpecific(application, 3), general: D.addGeneral(application, 3, profile) };
  }

  const api = { cents, dollars, milli, pi, rateDrop, dropAtLeast, seasoning, sumFees, recoup, maxLoan, pitiChange, lcsDeadline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IRRRLCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
