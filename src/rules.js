/* IRRRL Desk — rules.js
 * The rule catalogue: every check the desk runs, with its citation, the official source, the date the
 * source was last read, and whether a failure stops the guaranty. Rules that change on a schedule (the
 * funding fee rate, the fee catalogue) live here too, effective-dated, so a rule switches by note date.
 *
 * Sources are official VA and federal pages only, in the order of Ed's source reference: statute,
 * 38 CFR Part 36, the Lender's Handbook (VA Pamphlet 26-7, KnowVA copy), then circulars.
 *
 * Runs in the browser (window.IRRRLRules) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  const SRC = {
    usc3709: { name: '38 U.S.C. 3709', url: 'https://uscode.house.gov/us/usc/t38/s3709/' },
    circ261922: { name: 'VA Circular 26-19-22 (Aug 8, 2019)', url: 'https://benefits.va.gov/HOMELOANS/resources_circulars.asp' },
    hb6: { name: 'VA Pamphlet 26-7, Ch. 6 (rev. 10/30/2024)', url: 'https://www.knowva.ebenefits.va.gov/system/templates/selfservice/va_ssnew/help/customer/locale/en-US/portal/554400000001018/topic/554400000027323/VAP26-07-Lenders-Handbook' },
    hb8: { name: 'VA Pamphlet 26-7, Ch. 8', url: 'https://www.knowva.ebenefits.va.gov/system/templates/selfservice/va_ssnew/help/customer/locale/en-US/portal/554400000001018/topic/554400000027323/VAP26-07-Lenders-Handbook' },
    cfr4313: { name: '38 CFR 36.4313', url: 'https://www.ecfr.gov/current/title-38/chapter-I/part-36/subpart-B/section-36.4313' },
    cfr4307: { name: '38 CFR 36.4307', url: 'https://www.ecfr.gov/current/title-38/chapter-I/part-36' },
    cfr4340: { name: '38 CFR 36.4340', url: 'https://www.ecfr.gov/current/title-38/chapter-I/part-36/subpart-B/section-36.4340' },
    circ262419: { name: 'VA Circular 26-24-19 Change 1 (Jun 4, 2026)', url: 'https://benefits.va.gov/HOMELOANS/documents/circulars/26-24-19-change1.pdf' },
    ffPage: { name: 'VA funding fee and closing costs', url: 'https://www.va.gov/housing-assistance/home-loans/funding-fee-and-closing-costs/' },
    circ262306: { name: 'VA Circular 26-23-06 Change 2', url: 'https://benefits.va.gov/HOMELOANS/documents/circulars/26-23-06-change2.pdf' },
    form8923: { name: 'VA Form 26-8923 (Nov 2024)', url: 'https://www.vba.va.gov/pubs/forms/vba-26-8923-are.pdf' },
    stateDev: { name: 'VA state fees and charges deviations', url: 'https://benefits.va.gov/homeloans/documents/docs/state-deviations.pdf' },
    snprm2024: { name: 'Proposed rule, 89 FR 16491 (Mar 7, 2024; not final)', url: 'https://www.federalregister.gov/documents/2024/03/07/2024-04884/loan-guaranty-revisions-to-va-guaranteed-or-insured-interest-rate-reduction-refinancing-loans' },
  };

  const CHECKED = '2026-12-20';

  // stop: a failure means VA cannot guarantee the loan as structured.
  const RULES = {
    V1: { title: 'VA to VA, first lien', stop: true, cite: 'Handbook Ch. 6, 1.a, 1.j', src: ['hb6'] },
    V2: { title: 'Obligors and entitlement', stop: true, cite: 'Handbook Ch. 6, 1.h, 1.k (Table 2)', src: ['hb6'] },
    V3: { title: 'Prior occupancy certification', stop: false, cite: 'Handbook Ch. 6, 1.m, 2.a', src: ['hb6'] },
    V4: { title: 'Seasoning', stop: true, cite: '38 U.S.C. 3709(c); Circ. 26-19-22, 3.c', src: ['usc3709', 'circ261922'] },
    V5: { title: 'Rate drop (net tangible benefit)', stop: true, cite: '38 U.S.C. 3709(b); Circ. 26-19-22, 3.b; Handbook Ch. 6, 1.b', src: ['usc3709', 'circ261922', 'hb6'] },
    V6: { title: 'Discount points', stop: true, cite: '38 U.S.C. 3709(b); Circ. 26-19-22, 3.b(2); 38 CFR 36.4307(a)(4)(i)', src: ['usc3709', 'circ261922', 'cfr4307'] },
    V7: { title: 'Recoupment, 36 months', stop: true, cite: '38 U.S.C. 3709(a); Circ. 26-19-22, 3.a', src: ['usc3709', 'circ261922'] },
    V8: { title: 'P&I must drop, or no fees', stop: true, cite: 'Handbook Ch. 6, 1.c; Circ. 26-19-22, 3.a(1)(b)', src: ['hb6', 'circ261922'] },
    V9: { title: 'Loan Comparison Statement', stop: false, cite: 'Circ. 26-19-22, 3.d', src: ['circ261922'] },
    V10: { title: 'Maximum loan amount', stop: true, cite: 'Handbook Ch. 6, 1.e, 1.g; 38 CFR 36.4313(e)(1)(i); VA Form 26-8923', src: ['hb6', 'cfr4313', 'form8923'] },
    V11: { title: 'Cash to the veteran', stop: false, cite: 'Handbook Ch. 6, 1.f', src: ['hb6'] },
    V12: { title: 'Loan term', stop: true, cite: 'Handbook Ch. 6, 1.i', src: ['hb6'] },
    V13: { title: 'Payment shock and delinquency', stop: false, cite: 'Handbook Ch. 6, 1.c, 1.o, 2.a; 38 CFR 36.4340', src: ['hb6', 'cfr4340'] },
    V14: { title: 'Funding fee', stop: false, cite: '38 CFR 36.4313(e)(1)(i), (e)(5); VA funding fee page; Circ. 26-23-06 Chg. 2', src: ['cfr4313', 'ffPage', 'circ262306'] },
    V15: { title: 'Fees and invoices', stop: false, cite: '38 CFR 36.4313(a), (d); Handbook Ch. 8; Circ. 26-24-19 Chg. 1; state deviations list', src: ['cfr4313', 'hb8', 'circ262419', 'stateDev'] },
  };

  // Funding fee rate for IRRRLs, effective-dated (38 CFR 36.4313(e)(1)(i); VA funding fee page,
  // table labelled effective April 7, 2023; table dates run to June 9, 2034 per Circ. 26-23-06 Chg. 2).
  // 38 U.S.C. 3729(b)(2)(E): IRRRL fee is 0.50% of the total loan, the same for every use and with no end date in the table.
  const FUNDING_FEE = [{ effective: '2023-04-07', irrrlPct: 0.5, through: null, cite: '38 U.S.C. 3729(b)(2)(E); 38 CFR 36.4313(e)(1)(i)' }];

  // Fee catalogue. recoup: counts in the 36-month test (M3). allowed: the veteran may pay it under
  // 38 CFR 36.4313(d); 'state' = only if on the state deviations list; false = never. onePct: counts
  // against the lender's 1% flat charge (36.4313(d)(2)). invoice: an itemized third-party fee whose
  // provider invoice must be kept in the file (Circ. 26-24-19 Chg. 1).
  const FEES = {
    origination: { label: 'Origination (1% flat charge)', recoup: true, allowed: true, onePct: true, invoice: false, cite: '36.4313(d)(2)' },
    lenderItemized: { label: 'Lender fee, itemized (processing, underwriting, doc prep)', recoup: true, allowed: true, onePct: true, invoice: false, cite: '36.4313(d)(2): replaced by the 1% flat charge' },
    discount: { label: 'Discount points', recoup: true, allowed: true, onePct: false, invoice: false, cite: '36.4313(d)(6)' },
    appraisal: { label: 'Appraisal', recoup: true, allowed: true, onePct: false, invoice: true, cite: '36.4313(d)(1)(i)' },
    creditReport: { label: 'Credit report', recoup: true, allowed: true, onePct: false, invoice: true, cite: '36.4313(d)(1)(iii)' },
    title: { label: 'Title examination and title insurance', recoup: true, allowed: true, onePct: false, invoice: true, cite: '36.4313(d)(1)(vii)' },
    recording: { label: 'Recording fee', recoup: true, allowed: true, onePct: false, invoice: true, cite: '36.4313(d)(1)(ii)' },
    survey: { label: 'Survey (if required)', recoup: true, allowed: true, onePct: false, invoice: true, cite: '36.4313(d)(1)(vi)' },
    flood: { label: 'Flood zone determination (third party)', recoup: true, allowed: true, onePct: false, invoice: true, cite: '36.4313(d)(1)(viii)' },
    prepaidInterest: { label: 'Prepaid interest', recoup: true, allowed: true, onePct: false, invoice: false, cite: 'Counted in recoupment by default (decision 2)' },
    taxes: { label: 'Taxes (transfer, mortgage or recording taxes)', recoup: false, allowed: true, onePct: false, invoice: false, cite: '36.4313(d)(1)(ii); excluded from recoupment by 3709(a)' },
    escrow: { label: 'Escrow deposit', recoup: false, allowed: true, onePct: false, invoice: false, cite: '36.4313(d)(1)(iv); excluded from recoupment' },
    prepaidInsurance: { label: 'Hazard insurance premium', recoup: false, allowed: true, onePct: false, invoice: false, cite: '36.4313(d)(1)(v); excluded from recoupment' },
    prepaidTaxes: { label: 'Property taxes or special assessments', recoup: false, allowed: true, onePct: false, invoice: false, cite: '36.4313(d)(1)(iv); excluded from recoupment' },
    hoa: { label: 'HOA dues', recoup: false, allowed: true, onePct: false, invoice: false, cite: 'Excluded from recoupment (Circ. 26-19-22, 3.a(3))' },
    stateDeviation: { label: 'Fee on the state deviations list', recoup: true, allowed: 'state', onePct: false, invoice: true, cite: '36.4313(d)(1)(ix); state deviations list' },
    other: { label: 'Other (not on VA\u2019s list)', recoup: true, allowed: false, onePct: false, invoice: true, cite: '36.4313(a): not permitted' },
  };

  // Handbook Ch. 6 Table 2: who may be the obligor on the IRRRL.
  const OBLIGORS = {
    same: { label: 'Same obligors as the loan being refinanced', ok: true },
    t1: { label: 'Unmarried veteran, now with new spouse', ok: true },
    t2: { label: 'Veteran and spouse, now veteran alone after divorce', ok: true },
    t3: { label: 'Veteran and spouse, now veteran with a different spouse', ok: true },
    t4: { label: 'Veteran alone, now a different veteran who substituted entitlement', ok: true },
    t5: { label: 'Veteran and spouse, now the spouse alone after the veteran\u2019s death', ok: true },
    t6: { label: 'Veteran and nonveteran co-borrower, now the veteran alone', ok: true },
    t7: { label: 'Veteran and spouse, now the divorced spouse alone', ok: false },
    t8: { label: 'Unmarried veteran, now a spouse alone after the veteran\u2019s death', ok: false },
    t9: { label: 'Veteran and spouse, now a different spouse alone after the veteran\u2019s death', ok: false },
    t10: { label: 'Veteran and nonveteran co-borrower, now the nonveteran alone', ok: false },
    nosub: { label: 'Assumer who did not substitute entitlement', ok: false },
  };

  // The open questions in the spec, with the default the desk applies (Ed approved the defaults
  // on 2026-12-18; each is the stricter reading and is labelled on screen).
  const DECISIONS = {
    D1: 'Loan Comparison Statement deadline counts all days except Sundays and federal holidays.',
    D2: 'Prepaid interest counts as a cost in the 36-month test.',
    D3: 'Lender credits reduce costs in the 36-month test.',
    D4: 'A loan modification restarts seasoning from the modified first payment date, with 6 payments since.',
    D5: 'A VA partial claim lien must be paid or subordinated; VA has issued no IRRRL guidance.',
    D6: 'ARM to ARM has no VA minimum rate drop and is sent for review.',
  };

  const api = { SRC, RULES, FEES, OBLIGORS, DECISIONS, FUNDING_FEE, CHECKED };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IRRRLRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
