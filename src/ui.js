/* IRRRL Desk — ui.js
 * The screen: a stage rail, the stage's entries, and its findings. Every edit re-runs the engine.
 * window.IRRRLUI exposes get/set/run for the screen checks in test/ui-check.js.
 */
(function () {
  'use strict';
  const E = window.IRRRLEngine, R = window.IRRRLRules, P = window.IRRRLPrint, S = window.IRRRLSamples, I = window.IRRRLImport;
  const $ = s => document.querySelector(s);
  const esc = P.esc;
  const clone = o => JSON.parse(JSON.stringify(o));

  // Stage definitions: the fields each shows and the checks whose findings sit beside them.
  const YN = [['true', 'Yes'], ['false', 'No']];
  const STAGES = [
    { id: 'overview', label: 'Overview', checks: null },
    { id: 'import', label: 'Import from Encompass', checks: null, importer: true },
    { id: 'prior', label: 'Prior loan and history', checks: ['V1', 'V4'], lead: 'From the WebLGY IRRRL order screen, Status and History, the payoff statement and the payment history.', fields: [
      ['prior.isVA', 'Loan being refinanced is VA guaranteed', 'check'],
      ['prior.rateType', 'Prior rate type', 'select', [['fixed', 'Fixed'], ['arm', 'ARM']]],
      ['prior.noteRate', 'Prior note rate (%)', 'number'],
      ['prior.originalTermMonths', 'Original term (months)', 'number'],
      ['prior.firstPaymentDue', 'First payment due date', 'date'],
      ['prior.piPayment', 'Current monthly P&I ($)', 'number'],
      ['prior.payments', 'Consecutive monthly payments made', 'number', null, 'Since the modification, if the loan was modified.'],
      ['prior.sixthPaymentDate', 'Date the 6th consecutive payment was made', 'date', null, 'Optional. When later than the 210-day date, it sets the seasoning date.'],
      ['prior.modified', 'Loan was modified', 'check'],
      ['prior.modRate', 'Modified rate (%)', 'number'],
      ['prior.modFirstPaymentDue', 'Modified first payment due date', 'date'],
      ['prior.payoffPrincipal', 'Payoff principal ($)', 'number'],
      ['prior.accruedInterest', 'Accrued interest on payoff ($)', 'number'],
      ['prior.lateCharges', 'Late charges ($)', 'number'],
      ['liens.otherLiens', 'Another lien is on title', 'check'],
      ['liens.otherSubordinated', 'That lien is subordinated', 'check'],
      ['liens.partialClaim', 'VA partial claim lien on title', 'check'],
      ['liens.partialClaimResolved', 'Partial claim lien is', 'select', [['', 'Not resolved'], ['paid', 'Paid by the veteran'], ['subordinated', 'Subordinated']]],
    ] },
    { id: 'borrowers', label: 'Borrowers and occupancy', checks: ['V2', 'V3'], lead: 'Who is on the loan being refinanced, and who will be on the IRRRL (Handbook Ch. 6, Table 2).', fields: [
      ['borrowers.scenario', 'Obligor scenario', 'select', Object.entries(R.OBLIGORS).map(([k, v]) => [k, v.label]), null, 'wide'],
      ['occupancy.priorOccupancyCert', 'Prior-occupancy certification is in the file', 'check'],
    ] },
    { id: 'rate', label: 'Rate, points and term', checks: ['V5', 'V6', 'V12'], lead: 'From the rate lock and the Closing Disclosure.', fields: [
      ['newLoan.noteDate', 'Note date', 'date'],
      ['newLoan.rateType', 'New rate type', 'select', [['fixed', 'Fixed'], ['arm', 'ARM']]],
      ['newLoan.noteRate', 'New note rate (%)', 'number'],
      ['newLoan.termMonths', 'New term (months)', 'number'],
      ['newLoan.loanAmount', 'Loan amount ($)', 'number'],
      ['newLoan.piPayment', 'New monthly P&I ($)', 'number', null, 'Leave blank to compute it from the amount, rate and term.'],
      ['newLoan.discountPct', 'Discount points (%)', 'number'],
      ['newLoan.discountFinanced', 'Points are financed in the loan', 'check'],
      ['newLoan.dropOnlyFromPoints', 'The rate drop comes only from the points', 'check'],
      ['newLoan.ltv', 'LTV (%)', 'number', null, 'Needed only when the drop comes only from financed points.'],
      ['newLoan.appraisalInFile', 'Appraisal is in the file', 'check'],
      ['newLoan.appraisalsCharged', 'Appraisals charged to the veteran', 'number'],
    ] },
    { id: 'recoup', label: 'Recoupment', checks: ['V7', 'V8'], lead: 'Uses the fees on the Loan amount and fees stage. The 36-month test leaves out the funding fee, escrow, taxes and prepaid insurance, taxes and HOA dues.', fields: [
      ['lenderCredits', 'Lender credits ($)', 'number'],
    ] },
    { id: 'amount', label: 'Loan amount and fees', checks: ['V10', 'V11', 'V15'], lead: 'Enter each charge from the final Closing Disclosure. Mark charges paid outside closing (they count in recoupment, not in the loan).', fields: [
      ['cash.fromVeteran', 'Cash paid by the veteran at closing ($)', 'number'],
      ['cash.toVeteran', 'Cash to the veteran at closing ($)', 'number'],
      ['cash.energyCost', 'Energy improvements financed ($)', 'number'],
      ['cash.energyReimbursed', 'Energy reimbursement to the veteran ($)', 'number'],
      ['cash.energyCompleted', 'Energy work completed on', 'date'],
    ], fees: true },
    { id: 'disclosures', label: 'Comparison statement', checks: ['V9'], lead: 'Loan Comparison Statement dates from Encompass disclosure tracking (Circ. 26-19-22, 3.d).', fields: [
      ['disclosures.application', 'Application date', 'date'],
      ['disclosures.lcsInitial', 'Initial statement delivered', 'date'],
      ['disclosures.lcsFinal', 'Final statement delivered', 'date'],
      ['disclosures.certInitial', 'Veteran certified receipt of the initial statement', 'check'],
      ['disclosures.certFinal', 'Veteran certified receipt of the final statement', 'check'],
      ['disclosures.contentComplete', 'Statement shows LIN, amount, term, payment, rate, names and recoupment', 'check'],
      ['disclosures.statedRecoupMonths', 'Recoupment months shown on the statement', 'number'],
    ] },
    { id: 'shock', label: 'Payment shock and routing', checks: ['V13'], lead: 'PITI before and after, and the delinquency status at closing.', fields: [
      ['prior.piti', 'Current PITI ($)', 'number'],
      ['newLoan.piti', 'New PITI ($)', 'number'],
      ['prior.pastDue30', 'Loan is 30 or more days past due', 'check'],
    ] },
    { id: 'ff', label: 'Funding fee', checks: ['V14'], lead: 'IRRRL funding fee is 0.50% of the loan unless the veteran is exempt.', fields: [
      ['fundingFee.exempt', 'Veteran is exempt', 'check'],
      ['fundingFee.evidence', 'Exemption evidence', 'text', null, 'For example: COE shows exempt, VA Form 26-8937.'],
      ['fundingFee.pendingClaim', 'A disability claim is pending', 'check'],
      ['fundingFee.financed', 'Funding fee is financed', 'check'],
      ['fundingFee.amount', 'Funding fee in the file ($)', 'number'],
    ] },
    { id: 'docs', label: 'Documents', checks: null, docs: true },
  ];

  let loan = E.blank();
  let importText = '';
  let pending = null; // the last import read, waiting for Apply

  // Every desk field, for matching pasted labels.
  const FIELDS = () => STAGES.flatMap(s => s.fields || []).concat([['meta.file', 'File name or number', 'text'], ['meta.underwriter', 'Underwriter', 'text']]).map(([path, label, type]) => ({ path, label, type }));
  // Fields the UCD (Closing Disclosure) file does not carry; a report or pipeline export supplies these.
  const TEMPLATE_PATHS = ['meta.file', 'prior.noteRate', 'prior.rateType', 'prior.originalTermMonths', 'prior.firstPaymentDue', 'prior.piPayment', 'prior.payments', 'prior.piti', 'newLoan.noteDate', 'newLoan.noteRate', 'newLoan.rateType', 'newLoan.termMonths', 'newLoan.loanAmount', 'newLoan.piPayment', 'newLoan.piti', 'newLoan.discountPct', 'newLoan.ltv', 'disclosures.application', 'disclosures.lcsInitial', 'disclosures.lcsFinal', 'fundingFee.exempt', 'fundingFee.amount'];
  let result = null;
  let stage = 'overview';

  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function setPath(o, p, v) { const ks = p.split('.'); let a = o; for (let i = 0; i < ks.length - 1; i++) { if (a[ks[i]] == null || typeof a[ks[i]] !== 'object') a[ks[i]] = {}; a = a[ks[i]]; } a[ks[ks.length - 1]] = v; }

  function worst(ids) {
    if (!result || !ids) return { cls: '', stop: false };
    const fs = result.findings.filter(f => ids.includes(f.id));
    const rank = { fail: 4, review: 3, warn: 2, pass: 1, na: 0 };
    let w = 'na';
    for (const f of fs) if (rank[f.status] > rank[w]) w = f.status;
    return { cls: w === 'na' ? '' : w, stop: fs.some(f => f.status === 'fail' && f.stop) };
  }

  function renderRail() {
    $('#rail').innerHTML = STAGES.map(s => {
      let w = worst(s.checks);
      if (s.id === 'overview') { const c = result.verdict.code; w = { cls: c === 'eligible' ? 'pass' : c === 'conditions' ? 'warn' : c === 'review' ? 'review' : 'fail', stop: c === 'ineligible' }; }
      if (s.id === 'docs') { const miss = result.checklist.filter(c => !c.present).length; w = { cls: miss ? 'warn' : 'pass', stop: false }; }
      return '<button type="button" data-stage="' + s.id + '" class="' + (s.id === stage ? 'on' : '') + '"><span class="dot ' + w.cls + (w.stop ? ' stop' : '') + '"></span>' + esc(s.label) + '</button>';
    }).join('');
  }

  function fieldHTML(f) {
    const [path, label, type, opts, help, wide] = f;
    const v = getPath(loan, path);
    const id = 'f_' + path.replace(/\./g, '_');
    const h = help ? '<span class="help">' + esc(help) + '</span>' : '';
    if (type === 'check') return '<div class="field check' + (wide ? ' wide' : '') + '"><input type="checkbox" id="' + id + '" data-path="' + path + '"' + (v === true ? ' checked' : '') + '><label for="' + id + '">' + esc(label) + '</label>' + h + '</div>';
    if (type === 'select') return '<div class="field' + (wide ? ' wide' : '') + '"><label for="' + id + '">' + esc(label) + '</label><select id="' + id + '" data-path="' + path + '">' + opts.map(([k, t]) => '<option value="' + esc(k) + '"' + (String(v) === k ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>' + h + '</div>';
    return '<div class="field' + (wide ? ' wide' : '') + '"><label for="' + id + '">' + esc(label) + '</label><input type="' + type + '" id="' + id + '" data-path="' + path + '"' + (type === 'number' ? ' step="any"' : '') + ' value="' + esc(v == null ? '' : v) + '">' + h + '</div>';
  }

  function feesHTML() {
    const cats = Object.entries(R.FEES);
    const rows = (loan.fees || []).map((f, i) => '<tr>'
      + '<td><select data-fee="' + i + '" data-key="cat">' + cats.map(([k, c]) => '<option value="' + k + '"' + (f.cat === k ? ' selected' : '') + '>' + esc(c.label) + '</option>').join('') + '</select></td>'
      + '<td><input type="text" data-fee="' + i + '" data-key="name" value="' + esc(f.name || '') + '"></td>'
      + '<td><input type="number" step="any" data-fee="' + i + '" data-key="amount" value="' + esc(f.amount == null ? '' : f.amount) + '"></td>'
      + '<td class="c"><input type="checkbox" data-fee="' + i + '" data-key="outside"' + (f.outside ? ' checked' : '') + ' aria-label="Paid outside closing"></td>'
      + '<td class="c"><input type="checkbox" data-fee="' + i + '" data-key="invoice"' + (f.invoice ? ' checked' : '') + ' aria-label="Invoice in file"></td>'
      + '<td><button type="button" data-delfee="' + i + '" aria-label="Remove">Remove</button></td></tr>').join('');
    return '<h2>Fees from the Closing Disclosure</h2><table class="fees"><thead><tr><th>Kind</th><th>Name on the CD</th><th>Amount ($)</th><th>Outside closing</th><th>Invoice in file</th><th></th></tr></thead><tbody>' + rows + '</tbody></table><p><button type="button" id="btnAddFee">Add a fee</button></p>';
  }

  function renderForm() {
    const s = STAGES.find(x => x.id === stage);
    let h = '<h2>' + esc(s.label) + '</h2>';
    if (s.importer) {
      h += importHTML();
    } else if (s.id === 'overview') {
      const n = result.numbers;
      h += '<p class="lead">Load a made-up sample or open a loan file, then work through the stages on the left. Every change re-runs the checks.</p>';
      h += '<div class="grid">' + fieldHTML(['meta.file', 'File name or number', 'text']) + fieldHTML(['meta.underwriter', 'Underwriter', 'text']) + '</div>';
      h += '<h2 style="margin-top:16px">Key numbers</h2><table class="fees"><tbody>'
        + row('New P&I', usd(n.newPI))
        + row('Rate drop', n.rateDrop != null ? n.rateDrop.toFixed(3) + ' points' : '\u2014')
        + row('Recoupment, 36-month test', n.recoupElig && n.recoupElig.months != null ? n.recoupElig.months.toFixed(2) + ' months' : '\u2014')
        + row('Recoupment, comparison statement', n.recoupStatement && n.recoupStatement.months != null ? n.recoupStatement.months.toFixed(2) + ' months' : '\u2014')
        + row('Seasoned on', n.seasoning ? n.seasoning.seasonedOn : '\u2014')
        + row('Maximum loan', usd(n.maxLoan && n.maxLoan.max != null ? n.maxLoan.max / 100 : null))
        + row('Funding fee', usd(n.fundingFee != null ? n.fundingFee / 100 : null))
        + row('PITI change', n.piti ? n.piti.pct.toFixed(2) + '%' : '\u2014')
        + row('Statement due by', n.lcsDeadline ? n.lcsDeadline.specific : '\u2014')
        + '</tbody></table>';
    } else if (s.docs) {
      h += '<p class="lead">The list changes with the file. Tick each document once it is in the file.</p><div class="checklist">'
        + result.checklist.map(c => '<label><input type="checkbox" data-doc="' + c.id + '"' + (c.present ? ' checked' : '') + '><span>' + esc(c.label) + '<br><span class="why">' + esc(c.why) + (c.cite ? ' \u00b7 ' + esc(c.cite) : '') + '</span></span></label>').join('') + '</div>';
    } else {
      if (s.lead) h += '<p class="lead">' + esc(s.lead) + '</p>';
      h += '<div class="grid">' + s.fields.map(fieldHTML).join('') + '</div>';
      if (s.fees) h += feesHTML();
    }
    $('#form').innerHTML = h;
  }
  function showVal(v) { return v == null || v === '' ? '\u2014' : v === true ? 'Yes' : v === false ? 'No' : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : String(v); }
  function importHTML() {
    let h = '<p class="lead">Paste what you exported from Encompass, or open the file. Two kinds work: the UCD file (the Closing Disclosure as MISMO 3.3 XML, from Pipeline, GSE Services, Export UCD), and a report or pipeline export pasted as "Field&lt;Tab&gt;Value" rows or as a header row with one row of values. Nothing changes until you press Apply. Nothing leaves this page.</p>'
      + '<textarea id="importText" rows="9" spellcheck="false" aria-label="Encompass export" placeholder="Paste the UCD XML, or rows like:&#10;Prior note rate (%)&#9;4.25&#10;First payment due date&#9;03/01/2022">' + esc(importText) + '</textarea>'
      + '<p class="btnrow"><button type="button" class="primary" id="btnImportRead">Read it</button> <button type="button" id="btnImportFile">Open an export file</button> <button type="button" id="btnImportTemplate">Copy the field list</button> <button type="button" id="btnImportClear">Clear</button></p>'
      + '<p class="help">Copy the field list gives you the names this desk reads, one per line, ready to type values beside or to match to an Encompass report.</p>';
    if (!pending) return h;
    const p = pending;
    h += '<h2>What will change</h2><p class="lead">Read as ' + (p.kind === 'ucd' ? 'a UCD (Closing Disclosure) file' : p.kind === 'table' ? 'a pasted table' : 'unreadable input') + '. Untick anything you do not want, then Apply.</p>';
    if (p.warnings.length) h += '<div class="imp-warn"><b>Check these</b><ul>' + p.warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul></div>';
    if (p.changes.length) h += '<table class="fees imp"><thead><tr><th>Use</th><th>Desk field</th><th>Now</th><th>From the export</th><th>Source</th></tr></thead><tbody>'
      + p.changes.map(c => { const now = getPath(loan, c.path); const same = String(now) === String(c.value);
        return '<tr' + (same ? ' class="same"' : '') + '><td class="c"><input type="checkbox" data-imp="' + esc(c.path) + '"' + (same ? '' : ' checked') + ' aria-label="Use ' + esc(c.label) + '"></td><td>' + esc(c.label) + '</td><td>' + esc(showVal(now)) + '</td><td><b>' + esc(showVal(c.value)) + '</b></td><td class="src">' + esc(c.from) + (c.note ? '<br>' + esc(c.note) : '') + '</td></tr>'; }).join('')
      + '</tbody></table>';
    if (p.fees) {
      const tot = p.fees.reduce((a, f) => a + (Number(f.amount) || 0), 0);
      h += '<h2>Fees (' + p.fees.length + ', ' + usd(tot) + ')</h2><label class="imp-fees"><input type="checkbox" data-imp="fees" checked> Replace the fee table with these' + ((loan.fees || []).length ? ' (the ' + loan.fees.length + ' fees there now will be removed)' : '') + '</label>'
        + '<table class="fees imp"><thead><tr><th>Kind</th><th>Name</th><th>Amount</th><th>Outside closing</th><th>Source</th></tr></thead><tbody>'
        + p.fees.map(f => '<tr><td>' + esc((R.FEES[f.cat] || {}).label || f.cat) + '</td><td>' + esc(f.name) + '</td><td>' + esc(usd(f.amount)) + '</td><td class="c">' + (f.outside ? 'Yes' : '') + '</td><td class="src">' + esc(f.from || '') + '</td></tr>').join('') + '</tbody></table>'
        + '<p class="help">Tick "Invoice in file" on the fees stage once each third-party invoice is in the file (Circ. 26-24-19).</p>';
    }
    if (p.skipped.length) h += '<details><summary>Not used (' + p.skipped.length + ')</summary><ul>' + p.skipped.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul></details>';
    if (p.changes.length || p.fees) h += '<p class="btnrow"><button type="button" class="primary" id="btnImportApply">Apply</button></p>';
    return h;
  }
  function importRead(text) {
    importText = text;
    try { pending = I.parse(text, FIELDS()); }
    catch (e) { pending = { kind: 'error', changes: [], fees: null, skipped: [], warnings: ['Could not read that: ' + e.message] }; }
    stage = 'import'; run(true);
    return pending;
  }
  function importApply() {
    if (!pending) return;
    const acc = new Set(Array.from(document.querySelectorAll('[data-imp]')).filter(b => b.checked).map(b => b.dataset.imp));
    const n = pending.changes.filter(c => acc.has(c.path)).length, fees = !!(pending.fees && acc.has('fees'));
    loan = E.merge(E.blank(), I.apply(loan, pending, acc));
    pending = null; importText = '';
    go('overview');
    toast('Applied ' + n + ' field' + (n === 1 ? '' : 's') + (fees ? ' and the fees' : '') + '. Check each stage.');
  }
  function importTemplate() {
    const labels = Object.fromEntries(FIELDS().map(f => [f.path, f.label]));
    const text = TEMPLATE_PATHS.map(p => labels[p] + '\t').join('\n');
    const done = () => toast('Field list copied.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => { fallbackCopy(text); done(); });
    else { fallbackCopy(text); done(); }
    return text;
  }
  const usd = v => v == null ? '\u2014' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function row(a, b) { return '<tr><td>' + esc(a) + '</td><td><b>' + esc(b) + '</b></td></tr>'; }

  function card(f, jump) {
    const src = (f.src || []).map(k => R.SRC[k]).filter(Boolean).map(x => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + esc(x.name) + '</a>').join(' \u00b7 ');
    const st = STAGES.find(s => s.checks && s.checks.includes(f.id));
    return '<div class="card ' + f.status + '" data-finding="' + f.id + '"><div class="head"><div><span class="id">' + f.id + '</span><b>' + esc(f.title) + '</b></div><span class="st">' + esc(f.status === 'fail' && f.stop ? 'fail \u00b7 stop' : f.status) + '</span></div>'
      + '<p>' + esc(f.detail) + '</p>' + (f.fix ? '<p class="fix"><b>Fix:</b> ' + esc(f.fix) + '</p>' : '')
      + '<p class="cite">' + esc(f.cite) + (src ? ' \u00b7 ' + src : '') + '</p>'
      + (jump && st ? '<a href="#" class="jump" data-stage="' + st.id + '">Go to ' + esc(st.label) + '</a>' : '') + '</div>';
  }

  function renderFindings() {
    const s = STAGES.find(x => x.id === stage);
    let fs, title;
    if (s.checks) { fs = result.findings.filter(f => s.checks.includes(f.id)); title = 'Findings'; }
    else { fs = result.findings.filter(f => f.status !== 'pass' && f.status !== 'na'); title = fs.length ? 'Open findings' : 'No open findings'; }
    let h = '<h2>' + title + '</h2>' + fs.map(f => card(f, !s.checks)).join('');
    if (!s.checks && result.findings.some(f => f.status === 'pass')) h += '<details><summary>Passed checks (' + result.findings.filter(f => f.status === 'pass').length + ')</summary>' + result.findings.filter(f => f.status === 'pass').map(f => card(f, true)).join('') + '</details>';
    if (result.decisions.length) h += '<div class="decisions"><b>Readings applied where VA is silent</b> (approved defaults; stricter reading):<ul>' + result.decisions.map(d => '<li>' + esc(d.text) + '</li>').join('') + '</ul></div>';
    $('#findings').innerHTML = h;
  }

  function renderVerdict() {
    const v = result.verdict, c = v.counts;
    const el = $('#verdict');
    el.className = 'verdict ' + v.code;
    el.innerHTML = '<span class="label">' + esc(v.label) + '</span><span class="counts">' + c.stop + ' stop \u00b7 ' + c.review + ' to review \u00b7 ' + c.conditions + ' conditions \u00b7 ' + c.pass + ' passed</span>' + (loan.meta && loan.meta.file ? '<span class="counts">' + esc(loan.meta.file) + '</span>' : '');
  }

  function run(full) {
    result = E.run(loan);
    renderVerdict(); renderRail(); renderFindings();
    if (full) renderForm();
    return result;
  }
  function go(id) { stage = id; run(true); }

  function coerce(el) {
    if (el.type === 'checkbox') return el.checked;
    if (el.tagName === 'SELECT' && (el.value === 'true' || el.value === 'false')) return el.value === 'true';
    if (el.type === 'number') return el.value === '' ? '' : Number(el.value);
    return el.value;
  }

  function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2200); }

  function wire() {
    $('#checked').textContent = R.CHECKED;
    const sel = $('#sample');
    for (const [k, s] of Object.entries(S)) { const o = document.createElement('option'); o.value = k; o.textContent = s.meta.file; sel.appendChild(o); }
    $('#btnSample').addEventListener('click', () => { if (!sel.value) { toast('Choose a sample first.'); return; } loan = E.merge(E.blank(), clone(S[sel.value])); go('overview'); toast('Loaded ' + S[sel.value].meta.file + '.'); });
    $('#btnNew').addEventListener('click', () => { loan = E.blank(); go('overview'); toast('Started a new file.'); });
    $('#btnOpen').addEventListener('click', () => $('#fileInput').click());
    $('#fileInput').addEventListener('change', ev => {
      const f = ev.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => { try { const j = JSON.parse(rd.result); loan = E.merge(E.blank(), j.loan || j); go('overview'); toast('Opened ' + f.name + '.'); } catch (e) { toast('That file is not a loan file.'); } };
      rd.readAsText(f); ev.target.value = '';
    });
    $('#btnSave').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ desk: 'IRRRL Desk', rulesChecked: R.CHECKED, savedAt: new Date().toISOString(), loan, result }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (loan.meta.file || 'irrrl-file').replace(/[^\w.-]+/g, '_') + '.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast('Saved the loan file.');
    });
    $('#btnCopy').addEventListener('click', () => {
      const text = E.pasteBack(result, loan);
      const done = () => toast('Findings copied. Paste them into an Encompass condition or note.');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => { fallbackCopy(text); done(); });
      else { fallbackCopy(text); done(); }
    });
    $('#btnImport').addEventListener('click', () => go('import'));
    $('#importFile').addEventListener('change', ev => {
      const f = ev.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => { importRead(String(rd.result)); toast('Read ' + f.name + '. Check the preview, then Apply.'); };
      rd.readAsText(f); ev.target.value = '';
    });
    // Print: show the write-up on screen first, so it is usable where printing is blocked (the iPhone
    // and iPad Claude app preview, and other embedded viewers), then print or save it from there.
    $('#btnPrint').addEventListener('click', openWriteup);
    $('#btnCloseWriteup').addEventListener('click', closeWriteup);
    $('#writeupView').addEventListener('click', ev => { if (ev.target.id === 'writeupView') closeWriteup(); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !$('#writeupView').hidden) closeWriteup(); });
    $('#btnDoPrint').addEventListener('click', doPrint);
    $('#btnSaveWriteup').addEventListener('click', saveWriteup);

    $('#rail').addEventListener('click', ev => { const b = ev.target.closest('[data-stage]'); if (b) go(b.dataset.stage); });
    $('#findings').addEventListener('click', ev => { const a = ev.target.closest('a.jump'); if (a) { ev.preventDefault(); go(a.dataset.stage); } });

    const form = $('#form');
    const onEdit = ev => {
      const el = ev.target;
      if (el.dataset.path) { setPath(loan, el.dataset.path, coerce(el)); run(false); }
      else if (el.dataset.fee !== undefined) { const f = loan.fees[+el.dataset.fee]; f[el.dataset.key] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value; run(false); }
      else if (el.dataset.doc) { loan.docs = loan.docs || {}; loan.docs[el.dataset.doc] = el.checked; run(false); }
    };
    form.addEventListener('input', ev => { if (ev.target.id === 'importText') importText = ev.target.value; else if (!ev.target.dataset.imp) onEdit(ev); });
    form.addEventListener('change', ev => { if (ev.target.id !== 'importText' && !ev.target.dataset.imp) onEdit(ev); });
    form.addEventListener('click', ev => {
      if (ev.target.id === 'btnAddFee') { loan.fees = loan.fees || []; loan.fees.push({ cat: 'other', name: '', amount: '', outside: false, invoice: false }); run(true); }
      const d = ev.target.closest('[data-delfee]'); if (d) { loan.fees.splice(+d.dataset.delfee, 1); run(true); }
      if (ev.target.id === 'btnImportRead') importRead($('#importText').value);
      if (ev.target.id === 'btnImportApply') importApply();
      if (ev.target.id === 'btnImportClear') { importText = ''; pending = null; run(true); }
      if (ev.target.id === 'btnImportTemplate') importTemplate();
      if (ev.target.id === 'btnImportFile') $('#importFile').click();
    });
    document.addEventListener('keydown', ev => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') run(true); });
    run(true);
  }
  const embedded = () => { try { return window.self !== window.top; } catch (e) { return true; } };
  const iOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function printNote(text) { const n = $('#printNote'); n.textContent = text || ''; n.hidden = !text; }
  function openWriteup() {
    const html = P.write(result, loan);
    $('#print').innerHTML = html;
    $('#writeupBody').innerHTML = html;
    printNote(embedded() || iOS() ? 'If Print does nothing here (the iPhone or iPad app preview blocks printing), tap Save as a file, open the file in Safari, then use Share, Print.' : '');
    $('#writeupView').hidden = false;
    $('#btnDoPrint').focus();
  }
  function closeWriteup() { $('#writeupView').hidden = true; $('#btnPrint').focus(); }
  function doPrint() {
    $('#print').innerHTML = P.write(result, loan);
    if (typeof window.print !== 'function') { printNote('This viewer cannot print. Tap Save as a file, open it in Safari or a browser, then print.'); return; }
    try { window.print(); }
    catch (e) { printNote('This viewer blocked printing. Tap Save as a file, open it in Safari or a browser, then print.'); }
  }
  function writeupDoc() {
    const title = 'IRRRL write-up' + (loan.meta && loan.meta.file ? ' \u2014 ' + loan.meta.file : '');
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(title) + '</title><style>'
      + 'body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:11pt;color:#000;background:#fff;margin:24px}'
      + 'h1{font-size:16pt;margin:0 0 4pt}h2{font-size:13pt;margin:14pt 0 4pt}table{width:100%;border-collapse:collapse}'
      + 'th,td{border:1px solid #999;padding:3pt 5pt;vertical-align:top;text-align:left}.sign{margin-top:24pt}'
      + '@media print{body{margin:0}}</style></head><body>' + P.write(result, loan) + '</body></html>';
  }
  function saveWriteup() {
    const name = 'IRRRL-writeup-' + ((loan.meta && loan.meta.file) || 'file').replace(/[^\w.-]+/g, '_') + '.html';
    const blob = new Blob([writeupDoc()], { type: 'text/html' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Saved ' + name + '.');
  }
  function fallbackCopy(text) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e) { /* ignore */ } t.remove(); }

  window.IRRRLUI = { get: () => loan, set: l => { loan = E.merge(E.blank(), l); run(true); }, run: () => run(false), go, stages: STAGES, result: () => result, importRead, importApply, importTemplate, pending: () => pending, fields: FIELDS, writeupDoc };
  document.addEventListener('DOMContentLoaded', wire);
})();
