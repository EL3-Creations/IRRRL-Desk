/* IRRRL Desk — importer.js
 * Reads loan data that comes out of Encompass and turns it into changes to the loan record, for the
 * underwriter to preview and apply. Nothing is applied without the preview.
 *
 * Two inputs:
 *   1. A UCD file (Uniform Closing Dataset, MISMO 3.3 XML) from Encompass: Pipeline > GSE Services >
 *      Export UCD. Carries the new loan terms and every Closing Disclosure charge.
 *   2. A table pasted from Excel (an Encompass report or Pipeline export): either "Field <tab> Value"
 *      rows, or a header row with one row of values. Headings are matched to the desk's own field names,
 *      the desk's keys (newLoan.noteRate), and common Encompass names.
 *
 * parse(text, fields) -> { kind, changes: [{ path, label, value, from, note }], fees: [...] | null,
 *                          skipped: [...], warnings: [...] }
 * apply(loan, parsed, accepted) -> new loan (the input is not changed)
 *
 * Runs in the browser (window.IRRRLImport) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  // ---------- a small XML reader (no DOM needed, so the tests run in Node)
  function parseXML(text) {
    const rootNode = { name: '#root', attrs: {}, children: [], text: '' };
    const stack = [rootNode];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text))) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) { top.text += m[1]; continue; }
      if (m[3]) {
        const local = m[3].includes(':') ? m[3].split(':').pop() : m[3];
        if (m[2] === '/') { if (stack.length > 1) stack.pop(); continue; }
        const attrs = {};
        (m[4] || '').replace(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { attrs[k.includes(':') ? k.split(':').pop() : k] = a != null ? a : b; return ''; });
        const node = { name: local, attrs, children: [], text: '', parent: top };
        top.children.push(node);
        if (!m[5]) stack.push(node);
        continue;
      }
      if (m[6] !== undefined) top.text += m[6];
    }
    return rootNode;
  }
  const decode = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
  function all(node, name, out) { out = out || []; for (const c of node.children) { if (c.name === name) out.push(c); all(c, name, out); } return out; }
  function first(node, name) { for (const c of node.children) { if (c.name === name) return c; const f = first(c, name); if (f) return f; } return null; }
  const val = (node, name) => { const n = node && first(node, name); return n ? decode(n.text) : null; };
  const numOf = s => { if (s == null || s === '') return null; const n = Number(String(s).replace(/[$,%\s]/g, '')); return Number.isFinite(n) ? n : null; };
  const truthy = s => /^(true|y|yes|x|1|checked)$/i.test(String(s == null ? '' : s).trim());

  // ---------- UCD fee types -> desk fee categories
  const FEE_MAP = [
    [/^(LoanOriginationFee|OriginationFee)$/i, 'origination'],
    [/^LoanDiscountPoints$/i, 'discount'],
    [/^(ProcessingFee|UnderwritingFee|DocumentPreparationFee|ApplicationFee|CommitmentFee|LenderCoveredFee|AdministrationFee|WireTransferFee|VerificationOf\w*Fee)$/i, 'lenderItemized'],
    [/^Appraisal(Fee|ManagementCompanyFee)?$/i, 'appraisal'],
    [/^CreditReportFee$/i, 'creditReport'],
    [/^Title(ClosingFee|SettlementFee|ClosingCoordinationFee|EscrowFee)$/i, 'stateDeviation'],
    [/^Title/i, 'title'],
    [/^(SettlementFee|ClosingFee|EscrowServiceFee|AttorneyFee)$/i, 'stateDeviation'],
    [/^Recording(Fee\w*)?$/i, 'recording'],
    [/(TransferTax|MortgageTax|IntangibleTax|StampTax)$/i, 'taxes'],
    [/^SurveyFee$/i, 'survey'],
    [/^Flood(Certification|Determination)\w*$/i, 'flood'],
    [/^TaxServiceFee$/i, 'other'],
  ];
  function feeCat(type) { for (const [re, c] of FEE_MAP) if (re.test(type || '')) return c; return 'other'; }
  const PREPAID_MAP = [[/Interest/i, 'prepaidInterest'], [/(Homeowners|Hazard|Flood|Windstorm)\w*Insurance/i, 'prepaidInsurance'], [/(Tax|Assessment)/i, 'prepaidTaxes'], [/(HomeownersAssociation|HOA|Condominium)/i, 'hoa']];
  const prepaidCat = t => { for (const [re, c] of PREPAID_MAP) if (re.test(t || '')) return c; return 'other'; };
  const words = t => String(t || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();

  // Sum the borrower-paid payments under a fee / prepaid / escrow item; note outside-of-closing.
  function borrowerPaid(item, payName, amtNames, byName, outsideName) {
    let amt = 0, any = false, outside = false;
    for (const p of all(item, payName)) {
      const by = val(p, byName);
      if (by && !/^(Buyer|Borrower)$/i.test(by)) continue;
      for (const a of amtNames) { const v = numOf(val(p, a)); if (v != null) { amt += v; any = true; break; } }
      if (truthy(val(p, outsideName))) outside = true;
    }
    return any ? { amount: Math.round(amt * 100) / 100, outside } : null;
  }

  function parseUCD(text) {
    const doc = parseXML(text);
    const changes = [], fees = [], warnings = [], skipped = [];
    const set = (path, value, from, note) => { if (value != null && value !== '') changes.push({ path, value, from, note: note || '' }); };
    const loan = first(doc, 'LOAN') || doc;

    set('newLoan.loanAmount', numOf(val(loan, 'NoteAmount')), 'NoteAmount');
    set('newLoan.noteRate', numOf(val(loan, 'NoteRatePercent')), 'NoteRatePercent');
    const am = val(loan, 'AmortizationType');
    if (am) set('newLoan.rateType', /Adjustable/i.test(am) ? 'arm' : 'fixed', 'AmortizationType', am);
    const mc = numOf(val(loan, 'LoanMaturityPeriodCount')), mt = val(loan, 'LoanMaturityPeriodType');
    if (mc != null) set('newLoan.termMonths', /Year/i.test(mt || '') ? mc * 12 : mc, 'LoanMaturityPeriodCount', mt || 'Month');
    set('newLoan.piPayment', numOf(val(loan, 'InitialPrincipalAndInterestPaymentAmount')), 'InitialPrincipalAndInterestPaymentAmount');
    const close = val(doc, 'ClosingDate') || val(doc, 'DisbursementDate');
    if (close) set('newLoan.noteDate', isoDate(close), val(doc, 'ClosingDate') ? 'ClosingDate' : 'DisbursementDate', 'Check it matches the note date.');
    const mtype = val(loan, 'MortgageType');
    if (mtype && !/^VA$/i.test(mtype)) warnings.push('The file says the mortgage type is ' + mtype + ', not VA.');
    const purpose = val(loan, 'LoanPurposeType');
    if (purpose && !/Refinance/i.test(purpose)) warnings.push('The file says the loan purpose is ' + purpose + ', not a refinance.');

    // first projected-payment period: the new PITI
    const pp = all(doc, 'PROJECTED_PAYMENT')[0];
    if (pp) set('newLoan.piti', numOf(val(pp, 'ProjectedPaymentEstimatedTotalMaximumPaymentAmount')), 'ProjectedPaymentEstimatedTotalMaximumPaymentAmount', 'First payment period.');

    // lender credits
    for (const s of all(doc, 'INTEGRATED_DISCLOSURE_SECTION_SUMMARY')) {
      if (/LenderCredits/i.test(val(s, 'IntegratedDisclosureSubsectionType') || '')) { const v = numOf(val(s, 'IntegratedDisclosureSubsectionTotalAmount')); if (v != null) set('lenderCredits', Math.abs(v), 'LenderCredits'); }
    }

    // payoff of the loan being refinanced
    let payoff = 0, havePayoff = false;
    for (const p of all(doc, 'PAYOFF')) { const v = numOf(val(p, 'PayoffAmount')); if (v != null) { payoff += v; havePayoff = true; } }
    if (havePayoff) set('prior.payoffPrincipal', Math.round(payoff * 100) / 100, 'PayoffAmount', 'Total payoff. If it includes accrued interest or late charges, split them out on the Prior loan stage.');

    // fees
    let discount = null;
    for (const f of all(doc, 'FEE')) {
      const type = val(f, 'FeeType'), other = val(f, 'FeeTypeOtherDescription');
      const paid = borrowerPaid(f, 'FEE_PAYMENT', ['FeeActualPaymentAmount', 'FeePaymentAmount'], 'FeePaymentPaidByType', 'FeePaymentPaidOutsideOfClosingIndicator');
      if (!paid || !(paid.amount > 0)) { skipped.push(words(other || type) + ' (not paid by the veteran)'); continue; }
      if (/VAFundingFee|FundingFee/i.test(type || '')) { set('fundingFee.amount', paid.amount, 'FeeType ' + type); continue; }
      const cat = feeCat(type);
      if (cat === 'discount') discount = (discount || 0) + paid.amount;
      fees.push({ cat, name: words(other || type), amount: paid.amount, outside: paid.outside, invoice: false, from: 'FeeType ' + (type || '') });
    }
    for (const p of all(doc, 'PREPAID_ITEM')) {
      const type = val(p, 'PrepaidItemType');
      const paid = borrowerPaid(p, 'PREPAID_ITEM_PAYMENT', ['PrepaidItemActualPaymentAmount', 'PrepaidItemPaymentAmount'], 'PrepaidItemPaymentPaidByType', 'PrepaidItemPaymentPaidOutsideOfClosingIndicator');
      if (!paid || !(paid.amount > 0)) continue;
      fees.push({ cat: prepaidCat(type), name: words(type), amount: paid.amount, outside: paid.outside, invoice: false, from: 'PrepaidItemType ' + (type || '') });
    }
    for (const e of all(doc, 'ESCROW_ITEM')) {
      const type = val(e, 'EscrowItemType');
      const paid = borrowerPaid(e, 'ESCROW_ITEM_PAYMENT', ['EscrowItemActualPaymentAmount', 'EscrowItemPaymentAmount'], 'EscrowItemPaymentPaidByType', 'EscrowItemPaymentPaidOutsideOfClosingIndicator');
      if (!paid || !(paid.amount > 0)) continue;
      fees.push({ cat: 'escrow', name: 'Escrow: ' + words(type), amount: paid.amount, outside: false, invoice: false, from: 'EscrowItemType ' + (type || '') });
    }
    const amt = changes.find(c => c.path === 'newLoan.loanAmount');
    if (discount && amt && amt.value > 0) set('newLoan.discountPct', Math.round(discount / amt.value * 100000) / 1000, 'LoanDiscountPoints', 'Computed from the discount charge and the loan amount.');
    if (fees.some(f => f.cat === 'other')) warnings.push('Some charges did not match a VA fee kind and are marked Other. Check each one on the Loan amount and fees stage.');
    warnings.push('Invoices are marked not in file. Tick each one once the invoice is there.');
    return { kind: 'ucd', changes, fees, skipped, warnings };
  }

  // ---------- pasted tables
  const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9.]+/g, ' ').trim();
  // Common Encompass and LOS names for the fields the desk reads. The desk's own labels and keys are
  // added at run time from the screen's field list.
  const SYNONYMS = {
    'newLoan.loanAmount': ['loan amount', 'total loan amount', 'note amount', 'loan amt'],
    'newLoan.noteRate': ['note rate', 'interest rate', 'rate'],
    'newLoan.termMonths': ['loan term', 'term', 'term months', 'amortization term'],
    'newLoan.noteDate': ['note date', 'closing date', 'est closing date', 'estimated closing date', 'funding date'],
    'newLoan.piPayment': ['p i', 'principal and interest', 'p i payment', 'monthly p i', 'first payment p i'],
    'newLoan.piti': ['new piti', 'proposed piti', 'total monthly payment', 'proposed housing payment'],
    'newLoan.rateType': ['amortization type', 'loan program type', 'rate type'],
    'newLoan.discountPct': ['discount points', 'discount', 'points'],
    'newLoan.ltv': ['ltv', 'loan to value'],
    'disclosures.application': ['application date', 'app date', 'initial application date'],
    'prior.noteRate': ['existing rate', 'current rate', 'prior rate', 'existing note rate'],
    'prior.piPayment': ['existing p i', 'current p i', 'prior p i', 'present p i'],
    'prior.piti': ['present housing payment', 'current piti', 'existing piti', 'present piti'],
    'prior.firstPaymentDue': ['existing first payment date', 'prior first payment date', 'original first payment date'],
    'prior.originalTermMonths': ['existing term', 'original term', 'prior term'],
    'prior.payoffPrincipal': ['payoff amount', 'payoff', 'existing loan balance', 'unpaid principal balance', 'upb'],
    'prior.payments': ['payments made', 'number of payments made'],
    'fundingFee.amount': ['funding fee', 'va funding fee'],
    'fundingFee.exempt': ['funding fee exempt', 'exempt from funding fee', 'va funding fee exempt'],
    'meta.file': ['loan number', 'loan #', 'loan no'],
    'meta.underwriter': ['underwriter', 'underwriter name'],
  };

  function isoDate(s) {
    s = String(s || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0'); }
    return null;
  }
  function coerce(raw, type, path) {
    const s = String(raw == null ? '' : raw).trim();
    if (s === '') return { skip: true };
    if (type === 'number') { const n = numOf(s); return n == null ? { error: 'not a number' } : { value: n }; }
    if (type === 'date') { const d = isoDate(s); return d ? { value: d } : { error: 'not a date' }; }
    if (type === 'check') return { value: truthy(s) };
    if (path === 'newLoan.rateType' || path === 'prior.rateType') return { value: /arm|adjust/i.test(s) ? 'arm' : 'fixed' };
    return { value: s };
  }

  function fieldIndex(fields) {
    const idx = new Map(), types = {}, labels = {};
    const add = (k, path) => { const n = norm(k); if (n && !idx.has(n)) idx.set(n, path); };
    for (const f of fields || []) { types[f.path] = f.type; labels[f.path] = f.label; add(f.path, f.path); add(f.label, f.path); }
    for (const [path, names] of Object.entries(SYNONYMS)) { if (!types[path]) types[path] = /Date|Due$|application/.test(path) ? 'date' : /exempt/.test(path) ? 'check' : /rateType|file|underwriter/.test(path) ? 'text' : 'number'; for (const n of names) add(n, path); }
    return { idx, types, labels };
  }

  function parseTable(text, fields) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
    const sep = lines.some(l => l.includes('\t')) ? '\t' : ',';
    const split = l => sep === '\t' ? l.split('\t') : splitCSV(l);
    const rows = lines.map(split);
    const F = fieldIndex(fields);
    let pairs;
    const narrow = rows.every(r => r.filter(c => c.trim() !== '').length <= 2);
    // "Field <tab> Value" rows, unless it is exactly a header row and one row of values
    const pairMode = rows.length !== 2 || (narrow && F.idx.has(norm(rows[1][0])));
    if (pairMode) pairs = rows.map(r => [r[0], r[1]]);
    else pairs = rows[0].map((h, i) => [h, rows[1][i]]);
    const changes = [], skipped = [], warnings = [];
    for (const [k, v] of pairs) {
      const path = F.idx.get(norm(k));
      if (!path) { if (String(k || '').trim()) skipped.push(String(k).trim() + ' (no matching desk field)'); continue; }
      const c = coerce(v, F.types[path], path);
      if (c.skip) continue;
      if (c.error) { warnings.push(String(k).trim() + ': "' + v + '" is ' + c.error + '.'); continue; }
      changes.push({ path, value: c.value, from: String(k).trim(), note: '' });
    }
    if (!changes.length) warnings.push('Nothing in the paste matched a desk field. Use "Field<Tab>Value" rows, or a header row with one row of values.');
    return { kind: 'table', changes, fees: null, skipped, warnings };
  }
  function splitCSV(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out;
  }

  function parse(text, fields) {
    const t = String(text || '').trim();
    if (!t) return { kind: 'empty', changes: [], fees: null, skipped: [], warnings: ['Nothing to read.'] };
    const r = t.startsWith('<') ? parseUCD(t) : parseTable(t, fields);
    const F = fieldIndex(fields);
    // last value wins for a repeated field; label each change for the preview
    const byPath = new Map(); for (const c of r.changes) byPath.set(c.path, c);
    r.changes = Array.from(byPath.values()).map(c => Object.assign(c, { label: F.labels[c.path] || c.path }));
    return r;
  }

  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function setPath(o, p, v) { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null || typeof a[ks[i]] !== 'object') a[ks[i]] = {}; a = a[ks[i]]; } a[ks[ks.length - 1]] = v; }

  // accepted: Set of paths to apply, plus 'fees' to replace the fee table. Undefined = apply all.
  function apply(loan, parsed, accepted) {
    const out = JSON.parse(JSON.stringify(loan));
    for (const c of parsed.changes) if (!accepted || accepted.has(c.path)) setPath(out, c.path, c.value);
    if (parsed.fees && (!accepted || accepted.has('fees'))) out.fees = parsed.fees.map(f => ({ cat: f.cat, name: f.name, amount: f.amount, outside: f.outside, invoice: f.invoice }));
    return out;
  }

  const api = { parse, apply, parseXML, parseUCD, parseTable, feeCat, isoDate, getPath, SYNONYMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IRRRLImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
