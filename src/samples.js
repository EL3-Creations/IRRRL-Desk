/* IRRRL Desk — samples.js
 * Made-up loan files for the demo and the tests. No real borrower or lender data.
 * Each sample is a patch over the blank loan record (engine.blank()).
 */
(function (root) {
  'use strict';
  const feesClean = [
    { cat: 'origination', name: 'Origination', amount: 2000, outside: false, invoice: false },
    { cat: 'creditReport', name: 'Credit report', amount: 65, outside: false, invoice: true },
    { cat: 'title', name: 'Title insurance', amount: 950, outside: false, invoice: true },
    { cat: 'recording', name: 'Recording fee', amount: 120, outside: false, invoice: true },
    { cat: 'prepaidInterest', name: 'Prepaid interest', amount: 300, outside: false, invoice: false },
    { cat: 'escrow', name: 'Initial escrow deposit', amount: 1800, outside: false, invoice: false },
    { cat: 'prepaidInsurance', name: 'Hazard insurance premium', amount: 1400, outside: false, invoice: false },
  ];
  const base = {
    meta: { file: 'Sample A \u2014 clean fixed to fixed', underwriter: '' },
    prior: { isVA: true, rateType: 'fixed', noteRate: 7, originalTermMonths: 360, firstPaymentDue: '2025-03-01', modified: false, piPayment: 1995.91, payoffPrincipal: 295000, accruedInterest: 1200, lateCharges: 0, payments: 21, sixthPaymentDate: '2025-08-01', pastDue30: false, piti: 2610 },
    borrowers: { scenario: 'same' },
    occupancy: { priorOccupancyCert: true },
    liens: { otherLiens: false, otherSubordinated: false, partialClaim: false, partialClaimResolved: '' },
    newLoan: { noteDate: '2026-12-15', rateType: 'fixed', noteRate: 6.25, termMonths: 360, loanAmount: 304350, piPayment: '', discountPct: 0, discountFinanced: true, dropOnlyFromPoints: false, ltv: '', appraisalInFile: false, appraisalsCharged: 0, piti: 2495 },
    disclosures: { application: '2026-11-02', lcsInitial: '2026-11-04', lcsFinal: '2026-12-15', certInitial: true, certFinal: true, contentComplete: true, statedRecoupMonths: '' },
    fees: feesClean,
    lenderCredits: 0,
    fundingFee: { exempt: false, evidence: '', pendingClaim: false, financed: true, amount: 1521.75 },
    cash: { fromVeteran: 0, toVeteran: 0, energyCost: 0, energyCompleted: '', energyReimbursed: 0 },
    docs: { payoff: true, history: true, weblgy: true, f8923: true, recoupCalc: true, lcsInitial: true, lcsFinal: true, lcsCert: true, application: true, occupancy: true, cd: true, ffReceipt: true, invoices: true },
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const with_ = (patch, fn) => { const s = clone(base); fn(s); Object.assign(s.meta, patch); return s; };

  const SAMPLES = {
    clean: clone(base),
    unseasoned: with_({ file: 'Sample B \u2014 closes before seasoning' }, s => { s.prior.firstPaymentDue = '2026-06-01'; s.prior.payments = 7; s.prior.sixthPaymentDate = '2026-11-01'; }),
    recoupFail: with_({ file: 'Sample C \u2014 too costly to recoup' }, s => { s.newLoan.noteRate = 6.5; s.newLoan.loanAmount = 306000; s.fees.push({ cat: 'discount', name: 'Discount points (1.5)', amount: 4500, outside: false, invoice: false }); s.newLoan.discountPct = 1.5; s.fundingFee.amount = 1530; }),
    armToFixed: with_({ file: 'Sample D \u2014 ARM to fixed, payment rises' }, s => { s.prior.rateType = 'arm'; s.prior.noteRate = 5.75; s.prior.piPayment = 1750.72; s.newLoan.noteRate = 6.25; s.newLoan.loanAmount = 297750; s.fees = [{ cat: 'escrow', name: 'Initial escrow deposit', amount: 1800, outside: false, invoice: false }]; s.lenderCredits = 0; s.fundingFee.amount = 1488.75; }),
    modShock: with_({ file: 'Sample E \u2014 modified loan, payment shock, partial claim' }, s => { s.prior.modified = true; s.prior.modRate = 7.25; s.prior.modFirstPaymentDue = '2026-02-01'; s.prior.payments = 10; s.newLoan.termMonths = 240; s.newLoan.noteRate = 6; s.newLoan.piti = 3200; s.liens.partialClaim = true; s.fundingFee.amount = ''; }),
    exemptPoints: with_({ file: 'Sample F \u2014 exempt veteran, points financed' }, s => { s.fundingFee = { exempt: true, evidence: 'COE shows exempt', pendingClaim: false, financed: true, amount: '' }; s.newLoan.noteRate = 6; s.newLoan.discountPct = 1; s.newLoan.dropOnlyFromPoints = true; s.newLoan.ltv = 88; s.newLoan.appraisalInFile = true; s.newLoan.appraisalsCharged = 1; s.newLoan.loanAmount = 305000; s.lenderCredits = 1500; s.fees.push({ cat: 'discount', name: 'Discount points (1.0)', amount: 3050, outside: false, invoice: false }, { cat: 'appraisal', name: 'Appraisal', amount: 650, outside: true, invoice: true }); }),
    secondEnergy: with_({ file: 'Sample G \u2014 subordinated second lien, energy reimbursement' }, s => { s.liens.otherLiens = true; s.liens.otherSubordinated = true; s.cash.energyCost = 4000; s.cash.energyReimbursed = 4000; s.cash.toVeteran = 4000; s.cash.energyCompleted = '2026-11-20'; s.newLoan.loanAmount = 308350; s.fundingFee.amount = 1541.75; s.docs.subordination = true; s.docs.energy = true; }),
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = SAMPLES;
  else root.IRRRLSamples = SAMPLES;
})(typeof window !== 'undefined' ? window : globalThis);
