/* IRRRL Desk: importer checks (node test/import-test.js).
 * The UCD fixture is made up and shaped like a MISMO 3.3 UCD export. It is not from a real Encompass
 * export; swap in a scrubbed real one when we have it. */
'use strict';
const fs = require('fs');
const path = require('path');
const I = require('../src/importer.js');
const E = require('../src/engine.js');

let pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) pass++; else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } }
const by = (r, p) => (r.changes.find(c => c.path === p) || {}).value;

// Desk fields as the screen lists them (label match is tested against these)
const FIELDS = [
  { path: 'prior.noteRate', label: 'Prior note rate (%)', type: 'number' },
  { path: 'prior.firstPaymentDue', label: 'First payment due date', type: 'date' },
  { path: 'prior.piPayment', label: 'Current monthly P&I ($)', type: 'number' },
  { path: 'prior.payments', label: 'Consecutive monthly payments made', type: 'number' },
  { path: 'prior.rateType', label: 'Prior rate type', type: 'select' },
  { path: 'prior.modified', label: 'Loan was modified', type: 'check' },
  { path: 'newLoan.noteRate', label: 'New note rate (%)', type: 'number' },
  { path: 'newLoan.loanAmount', label: 'Loan amount ($)', type: 'number' },
  { path: 'newLoan.termMonths', label: 'New term (months)', type: 'number' },
  { path: 'disclosures.lcsInitial', label: 'Initial statement delivered', type: 'date' },
  { path: 'meta.file', label: 'File name or number', type: 'text' },
];

// ---------- UCD
const xml = fs.readFileSync(path.join(__dirname, 'fixtures', 'ucd-sample.xml'), 'utf8');
const u = I.parse(xml, FIELDS);
ok(u.kind === 'ucd', 'ucd: detected');
ok(by(u, 'newLoan.loanAmount') === 304350, 'ucd: note amount', by(u, 'newLoan.loanAmount'));
ok(by(u, 'newLoan.noteRate') === 6.25, 'ucd: note rate');
ok(by(u, 'newLoan.rateType') === 'fixed', 'ucd: fixed');
ok(by(u, 'newLoan.termMonths') === 360, 'ucd: term');
ok(by(u, 'newLoan.piPayment') === 1873.94, 'ucd: P&I');
ok(by(u, 'newLoan.noteDate') === '2026-12-15', 'ucd: closing date');
ok(by(u, 'newLoan.piti') === 2495, 'ucd: first projected payment only');
ok(by(u, 'lenderCredits') === 250, 'ucd: lender credits made positive');
ok(by(u, 'prior.payoffPrincipal') === 296200, 'ucd: payoff');
ok(by(u, 'fundingFee.amount') === 1521.75, 'ucd: funding fee kept out of the fee table');
ok(!u.fees.some(f => /Funding/i.test(f.name)), 'ucd: no funding fee row');
ok(!u.fees.some(f => /Flood/i.test(f.name)), 'ucd: lender-paid flood cert left out');
ok(u.skipped.some(s => /Flood/.test(s)), 'ucd: lender-paid fee listed as not used');
const fee = n => u.fees.find(f => f.name === n) || {};
ok(fee('Loan Origination Fee').cat === 'origination', 'ucd: origination');
ok(fee('Appraisal Fee').outside === true && fee('Appraisal Fee').cat === 'appraisal', 'ucd: appraisal paid outside closing');
ok(fee('Title Lenders Coverage Premium').cat === 'title', 'ucd: title');
ok(fee('Recording Fee For Mortgage').cat === 'recording', 'ucd: recording');
ok(fee('Courier Fee').cat === 'other', 'ucd: Other description used as the name');
ok(fee('Prepaid Interest').cat === 'prepaidInterest', 'ucd: prepaid interest');
ok(fee('Homeowners Insurance Premium').cat === 'prepaidInsurance', 'ucd: prepaid insurance');
ok(u.fees.filter(f => f.cat === 'escrow').length === 2, 'ucd: two escrow rows');
ok(u.fees.every(f => f.invoice === false), 'ucd: invoices start unticked');
ok(u.warnings.some(w => /Other/.test(w)), 'ucd: warns about Other');
ok(!u.warnings.some(w => /not VA|not a refinance/.test(w)), 'ucd: VA refinance, no type warning');
const notVA = I.parse(xml.replace('<MortgageType>VA</MortgageType>', '<MortgageType>Conventional</MortgageType>'), FIELDS);
ok(notVA.warnings.some(w => /Conventional, not VA/.test(w)), 'ucd: warns when not VA');
const withPoints = I.parse(xml.replace('<FEE><FEE_DETAIL><FeeType>AppraisalFee', '<FEE><FEE_DETAIL><FeeType>LoanDiscountPoints</FeeType></FEE_DETAIL><FEE_PAYMENTS><FEE_PAYMENT><FeeActualPaymentAmount>3043.50</FeeActualPaymentAmount><FeePaymentPaidByType>Buyer</FeePaymentPaidByType></FEE_PAYMENT></FEE_PAYMENTS></FEE><FEE><FEE_DETAIL><FeeType>AppraisalFee'), FIELDS);
ok(by(withPoints, 'newLoan.discountPct') === 1, 'ucd: discount points as a percent of the loan', by(withPoints, 'newLoan.discountPct'));
const prefixed = I.parse(xml.replace(/<(\/?)([A-Z_]+)([ >])/g, '<$1m:$2$3').replace('<m:MESSAGE xmlns=', '<m:MESSAGE xmlns:m='), FIELDS);
ok(by(prefixed, 'newLoan.loanAmount') === 304350, 'ucd: namespace prefixes ignored');
const yrs = I.parse(xml.replace('<LoanMaturityPeriodCount>360</LoanMaturityPeriodCount><LoanMaturityPeriodType>Month</LoanMaturityPeriodType>', '<LoanMaturityPeriodCount>25</LoanMaturityPeriodCount><LoanMaturityPeriodType>Year</LoanMaturityPeriodType>'), FIELDS);
ok(by(yrs, 'newLoan.termMonths') === 300, 'ucd: term in years');
const arm = I.parse(xml.replace('<AmortizationType>Fixed</AmortizationType>', '<AmortizationType>AdjustableRate</AmortizationType>'), FIELDS);
ok(by(arm, 'newLoan.rateType') === 'arm', 'ucd: ARM');

// apply: does not touch the input; fees replaced only when accepted; result runs in the engine
const base = E.blank();
base.fees = [{ cat: 'other', name: 'keep me', amount: 5, outside: false, invoice: false }];
const all = I.apply(base, u);
ok(base.newLoan.loanAmount !== 304350 && base.fees.length === 1, 'apply: input unchanged');
ok(all.newLoan.loanAmount === 304350 && all.fees.length === u.fees.length, 'apply: all');
ok(!('from' in all.fees[0]), 'apply: fee rows carry only desk keys');
const some = I.apply(base, u, new Set(['newLoan.noteRate']));
ok(some.newLoan.noteRate === 6.25 && some.newLoan.loanAmount !== 304350 && some.fees.length === 1, 'apply: only ticked, fees kept');
let ran = null; try { ran = E.run(E.merge(E.blank(), all)); } catch (e) { ran = e; }
ok(ran && ran.verdict && ran.findings.length > 0, 'apply: engine runs on the imported file', ran && ran.message);

// ---------- pasted tables
const tsv = 'Prior note rate (%)\t4.25\nFirst payment due date\t03/01/2022\nCurrent monthly P&I ($)\t$1,650.20\nprior.payments\t48\nLoan #\t\nNew Note Rate\t6.25%\nProperty County\tTravis\nLoan was modified\tN\nPrior rate type\tFixed\n';
const t = I.parse(tsv, FIELDS);
ok(t.kind === 'table', 'tsv: detected');
ok(by(t, 'prior.noteRate') === 4.25, 'tsv: desk label with (%)');
ok(by(t, 'prior.firstPaymentDue') === '2022-03-01', 'tsv: MM/DD/YYYY to ISO');
ok(by(t, 'prior.piPayment') === 1650.2, 'tsv: $ and commas');
ok(by(t, 'prior.payments') === 48, 'tsv: desk key as the name');
ok(by(t, 'newLoan.noteRate') === 6.25, 'tsv: label without units, value with %');
ok(by(t, 'prior.modified') === false, 'tsv: N is No');
ok(by(t, 'prior.rateType') === 'fixed', 'tsv: rate type');
ok(!t.changes.some(c => c.path === 'meta.file'), 'tsv: blank value skipped');
ok(t.skipped.some(s => /Property County/.test(s)), 'tsv: unknown field listed');
const csv = 'Loan Number,Loan Amount,Note Rate,Loan Term,Application Date,Existing Rate,"Existing P&I"\nTEST-001,"304,350.00",6.25,360,11/20/2026,7.5,"2,128.45"';
const c = I.parse(csv, FIELDS);
ok(by(c, 'meta.file') === 'TEST-001', 'csv: header row + values, loan number');
ok(by(c, 'newLoan.loanAmount') === 304350, 'csv: quoted amount with comma');
ok(by(c, 'newLoan.termMonths') === 360 && by(c, 'disclosures.application') === '2026-11-20', 'csv: term and date synonyms');
ok(by(c, 'prior.noteRate') === 7.5 && by(c, 'prior.piPayment') === 2128.45, 'csv: prior-loan synonyms');
const two = I.parse('Loan Amount\t304350\nNote Rate\t6.25', FIELDS);
ok(by(two, 'newLoan.loanAmount') === 304350 && by(two, 'newLoan.noteRate') === 6.25, 'tsv: two pair rows are pairs, not a header');
const bad = I.parse('First payment due date\tsoon\nLoan amount ($)\tlots', FIELDS);
ok(bad.changes.length === 0 && bad.warnings.length >= 2, 'tsv: bad values warned, not applied');
ok(I.parse('   ', FIELDS).kind === 'empty', 'empty input');
const junk = I.parse('hello world', FIELDS);
ok(junk.changes.length === 0 && junk.warnings.some(w => /Nothing in the paste matched/.test(w)), 'junk: told nothing matched');
const dup = I.parse('Note Rate\t6\nNew note rate (%)\t6.5', FIELDS);
ok(dup.changes.length === 1 && by(dup, 'newLoan.noteRate') === 6.5, 'repeat: last value wins');

console.log(`importer: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
