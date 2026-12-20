/* IRRRL Desk — engine.js
 * Runs checks V1 to V15 on one loan record and returns the findings, the numbers behind them, the
 * verdict, and the document checklist. Pure: the same loan always gives the same result.
 *
 * Status words: pass, fail, warn, review (VA is silent or an input is missing), na.
 * A fail on a rule marked stop means VA cannot guarantee the loan as structured.
 *
 * Runs in the browser (window.IRRRLEngine) and in Node (module.exports).
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./dates.js') : root.DDDates;
  const C = node ? require('./calc.js') : root.IRRRLCalc;
  const R = node ? require('./rules.js') : root.IRRRLRules;

  const num = v => (v === '' || v == null || !Number.isFinite(Number(v))) ? null : Number(v);
  const money = c => c == null ? '\u2014' : '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (v, d) => v == null ? '\u2014' : Number(v).toFixed(d == null ? 3 : d) + '%';
  const yes = v => v === true || v === 'yes';

  function finding(id, status, detail, fix, numbers, extra) {
    const r = R.RULES[id];
    return Object.assign({ id, title: r.title, cite: r.cite, src: r.src, stop: r.stop, status, detail, fix: status === 'pass' || status === 'na' ? '' : (fix || ''), numbers: numbers || {} }, extra || {});
  }

  // Default loan record: every field the desk reads, empty.
  function blank() {
    return {
      meta: { file: '', underwriter: '' },
      prior: { isVA: true, rateType: 'fixed', noteRate: '', originalTermMonths: 360, firstPaymentDue: '', modified: false, modRate: '', modFirstPaymentDue: '', piPayment: '', payoffPrincipal: '', accruedInterest: '', lateCharges: '', payments: '', sixthPaymentDate: '', pastDue30: false, piti: '' },
      borrowers: { scenario: 'same' },
      occupancy: { priorOccupancyCert: false },
      liens: { otherLiens: false, otherSubordinated: false, partialClaim: false, partialClaimResolved: '' },
      newLoan: { noteDate: '', rateType: 'fixed', noteRate: '', termMonths: 360, loanAmount: '', piPayment: '', discountPct: 0, discountFinanced: true, dropOnlyFromPoints: false, ltv: '', appraisalInFile: false, appraisalsCharged: 0, piti: '' },
      disclosures: { application: '', lcsInitial: '', lcsFinal: '', certInitial: false, certFinal: false, contentComplete: false, statedRecoupMonths: '' },
      fees: [],
      lenderCredits: '',
      fundingFee: { exempt: false, evidence: '', pendingClaim: false, financed: true, amount: '' },
      cash: { fromVeteran: '', toVeteran: '', energyCost: '', energyCompleted: '', energyReimbursed: '' },
      overlays: {},
    };
  }

  function merge(base, over) {
    if (Array.isArray(over) || over === null || typeof over !== 'object') return over === undefined ? base : over;
    const out = Object.assign({}, base || {});
    for (const k of Object.keys(over)) out[k] = (base && typeof base[k] === 'object' && !Array.isArray(base[k]) && base[k] !== null) ? merge(base[k], over[k]) : over[k];
    return out;
  }

  function run(input) {
    const L = merge(blank(), input || {});
    const p = L.prior, n = L.newLoan, dis = L.disclosures, ff = L.fundingFee, cash = L.cash;
    const fees = (L.fees || []).filter(f => f && cents(f.amount) > 0);
    const out = [];
    const decisions = new Set();
    const nums = {};

    // ---- shared numbers
    const loanC = C.cents(n.loanAmount);
    const newPI = num(n.piPayment) != null ? num(n.piPayment) : C.pi(n.loanAmount, n.noteRate, n.termMonths);
    const computedPI = C.pi(n.loanAmount, n.noteRate, n.termMonths);
    nums.newPI = newPI; nums.computedPI = computedPI;
    const priorRate = yes(p.modified) && num(p.modRate) != null ? num(p.modRate) : num(p.noteRate);
    const ffPct = yes(ff.exempt) ? 0 : R.FUNDING_FEE[0].irrrlPct;
    const ffCents = loanC == null ? null : Math.round(loanC * ffPct / 100);
    nums.fundingFee = ffCents;

    // ---- V1 VA to VA, first lien
    {
      const ld = L.liens;
      let st = 'pass', det = 'The loan being refinanced is VA guaranteed and the IRRRL will be the first lien.', fix = '';
      if (!yes(p.isVA)) { st = 'fail'; det = 'The loan being refinanced is not VA guaranteed; an IRRRL refinances only a VA loan.'; fix = 'Use a cash-out refinance instead.'; }
      else if (yes(ld.otherLiens) && !yes(ld.otherSubordinated)) { st = 'fail'; det = 'Another lien is on title and is not subordinated, so the IRRRL would not be the first lien.'; fix = 'Get the subordination agreement or pay the lien off with the veteran\u2019s own funds.'; }
      else if (yes(ld.partialClaim)) {
        decisions.add('D5');
        if (ld.partialClaimResolved === 'paid' || ld.partialClaimResolved === 'subordinated') { st = 'review'; det = 'A VA partial claim lien is on title and is ' + ld.partialClaimResolved + '. VA has issued no guidance on partial claims and IRRRLs.'; fix = 'Confirm the treatment with your VA Regional Loan Center before closing.'; }
        else { st = 'fail'; det = 'A VA partial claim lien is on title and is neither paid nor subordinated. An IRRRL can pay off only the VA loan being refinanced.'; fix = 'Resolve the partial claim lien (paid by the veteran or subordinated) and confirm with VA.'; }
      }
      out.push(finding('V1', st, det, fix));
    }

    // ---- V2 obligors
    {
      const s = R.OBLIGORS[L.borrowers.scenario] || null;
      if (!s) out.push(finding('V2', 'review', 'The obligor scenario is not set.', 'Choose who is on the loan being refinanced and on the IRRRL.'));
      else if (s.ok) out.push(finding('V2', 'pass', s.label + ': allowed by Handbook Table 2. No new entitlement is charged.'));
      else out.push(finding('V2', 'fail', s.label + ': not allowed by Handbook Table 2.', 'The new obligor needs their own eligibility: a purchase or cash-out loan, not an IRRRL.'));
    }

    // ---- V3 occupancy
    out.push(yes(L.occupancy.priorOccupancyCert)
      ? finding('V3', 'pass', 'Prior-occupancy certification is in the file.')
      : finding('V3', 'fail', 'No prior-occupancy certification yet.', 'Get the veteran\u2019s certification: "I have previously occupied the property securing this loan as my home." An active-duty member\u2019s spouse may certify.'));

    // ---- V4 seasoning
    {
      const mod = yes(p.modified);
      const first = mod ? p.modFirstPaymentDue : p.firstPaymentDue;
      const s = C.seasoning(first, n.noteDate, p.payments, p.sixthPaymentDate);
      if (mod) decisions.add('D4');
      if (!s) out.push(finding('V4', 'review', 'Seasoning needs the ' + (mod ? 'modified loan\u2019s ' : '') + 'first payment due date and the note date.', 'Enter both dates; use the WebLGY Status and History screen for the first payment date.'));
      else {
        nums.seasoning = s;
        const words = 'First payment due ' + first + '; 210 days later is ' + s.date210 + '. ' + s.payments + ' consecutive payments' + (mod ? ' since the modification' : '') + '. Seasoned on ' + s.seasonedOn + '; note date ' + n.noteDate + ' (' + s.daysFromFirstDue + ' days after the first due date).';
        if (!s.ok) {
          const why = s.payments < 6 ? 'Fewer than 6 consecutive payments made.' : 'The note date is before ' + s.seasonedOn + '.';
          out.push(finding('V4', 'fail', why + ' ' + words, 'Close on or after ' + s.seasonedOn + (s.payments < 6 ? ', once 6 consecutive payments are made' : '') + '. Seasoning cannot be cured after closing.', s));
        } else if (mod) out.push(finding('V4', 'warn', words + ' Measured from the modification (stricter reading; the 2024 proposed rule would restart seasoning on a modification).', 'Keep the WebLGY Status and History screenshot showing the modification.', s));
        else out.push(finding('V4', 'pass', words, '', s));
      }
    }

    // ---- V5 rate drop
    {
      const pt = p.rateType, nt = n.rateType;
      const drop = C.rateDrop(priorRate, n.noteRate);
      nums.rateDrop = drop;
      const words = 'Prior rate ' + pct(priorRate) + (yes(p.modified) ? ' (modified)' : '') + ', new rate ' + pct(num(n.noteRate)) + ', drop ' + (drop == null ? '\u2014' : drop.toFixed(3)) + ' points.';
      if (drop == null) out.push(finding('V5', 'review', 'Both note rates are needed.', 'Enter the prior and new note rates.'));
      else if (pt === 'fixed' && nt === 'fixed') out.push(C.dropAtLeast(priorRate, n.noteRate, 0.5) ? finding('V5', 'pass', 'Fixed to fixed needs at least 0.50 points. ' + words) : finding('V5', 'fail', 'Fixed to fixed needs at least 0.50 points. ' + words, 'Lower the new rate to ' + pct((Math.round(priorRate * 1000) - 500) / 1000) + ' or less.'));
      else if (pt === 'fixed' && nt === 'arm') out.push(C.dropAtLeast(priorRate, n.noteRate, 2) ? finding('V5', 'pass', 'Fixed to ARM needs at least 2.00 points on the initial rate. ' + words) : finding('V5', 'fail', 'Fixed to ARM needs at least 2.00 points on the initial rate. ' + words, 'Lower the initial rate to ' + pct((Math.round(priorRate * 1000) - 2000) / 1000) + ' or less.'));
      else if (pt === 'arm' && nt === 'fixed') out.push(finding('V5', 'pass', 'ARM to fixed: the rate may go up. ' + words));
      else { decisions.add('D6'); out.push(finding('V5', 'review', 'ARM to ARM: VA sets no minimum drop. ' + words, 'Document why the refinance benefits the veteran.')); }
    }

    // ---- V6 discount points
    {
      const d = num(n.discountPct) || 0;
      const fin = yes(n.discountFinanced);
      const ltv = num(n.ltv);
      const parts = [];
      let st = 'pass', fix = '';
      if (fin && d > 2) { st = 'fail'; parts.push(d + ' discount points are financed; at most 2 may be.'); fix = 'Reduce financed points to 2 or less, or have the veteran pay the excess at closing.'; }
      if (yes(n.dropOnlyFromPoints) && fin && d > 0) {
        const cap = d <= 1 ? 100 : 90;
        if (ltv == null) { if (st === 'pass') st = 'review'; parts.push('The rate drop comes only from points, so LTV must be ' + cap + '% or less; LTV is not entered.'); fix = fix || 'Get an appraisal and enter the LTV.'; }
        else if (ltv > cap) { st = 'fail'; parts.push('The rate drop comes only from points; with ' + d + ' points financed LTV must be ' + cap + '% or less, and it is ' + ltv + '%.'); fix = fix || 'Have the veteran pay the points at closing, or reduce them.'; }
        else parts.push('Rate drop comes only from points; LTV ' + ltv + '% is within ' + cap + '%.');
        if (!yes(n.appraisalInFile)) { if (st === 'pass') st = 'fail'; parts.push('The appraisal that supports the LTV is not in the file.'); fix = fix || 'Add the appraisal report and its invoice.'; }
      }
      if ((num(n.appraisalsCharged) || 0) > 1) { st = 'fail'; parts.push('The veteran was charged for ' + n.appraisalsCharged + ' appraisals; only one may be charged.'); fix = fix || 'Refund the extra appraisal charge.'; }
      if (!parts.length) parts.push(d ? d + ' discount points, within the 2-point limit.' : 'No discount points.');
      out.push(finding('V6', st, parts.join(' '), fix, { discountPct: d }));
    }

    // ---- V7 / V8 recoupment
    {
      decisions.add('D2'); decisions.add('D3');
      const cat = f => R.FEES[f.cat] || R.FEES.other;
      const recoupCost = C.sumFees(fees, f => cat(f).recoup) - (C.cents(L.lenderCredits) || 0);
      const allCost = C.sumFees(fees) + (ffCents || 0) - (C.cents(L.lenderCredits) || 0);
      const m3 = C.recoup(recoupCost, p.piPayment, newPI);
      const m4 = C.recoup(allCost, p.piPayment, newPI);
      nums.recoupElig = m3; nums.recoupStatement = m4;
      if (m3.drop == null) {
        out.push(finding('V7', 'review', 'Recoupment needs the prior P&I and the new loan terms.', 'Enter the prior P&I payment and the new loan amount, rate and term.'));
        out.push(finding('V8', 'na', 'Not reached.'));
      } else if (m3.drop > 0) {
        const words = 'Costs ' + money(m3.cost) + ' (funding fee, escrow, taxes and prepaid insurance, taxes and HOA left out; lender credits subtracted) \u00f7 P&I drop ' + money(m3.drop) + ' = ' + m3.months.toFixed(2) + ' months.';
        out.push(m3.within36 ? finding('V7', 'pass', words, '', m3) : finding('V7', 'fail', words + ' Over 36 months.', 'Cut costs to ' + money(36 * m3.drop) + ' or less, add a lender credit, or lower the rate.', m3));
        out.push(finding('V8', 'na', 'P&I drops by ' + money(m3.drop) + '.'));
      } else {
        out.push(finding('V7', 'na', 'P&I does not drop (' + money(C.cents(p.piPayment)) + ' to ' + money(C.cents(newPI)) + '); see V8.'));
        // Handbook Ch. 6, 1.c: P&I must go down unless the loan refinanced is an ARM, the term is shorter,
        // or energy efficiency improvements are added.
        const why = [];
        if (p.rateType === 'arm') why.push('the loan being refinanced is an ARM');
        const ot = num(p.originalTermMonths), nt = num(n.termMonths);
        if (ot != null && nt != null && nt < ot) why.push('the term is shorter (' + nt + ' months, was ' + ot + ')');
        if ((num(cash.energyCost) || 0) > 0) why.push('energy efficiency improvements are added');
        const moves = 'P&I does not drop (' + money(C.cents(p.piPayment)) + ' to ' + money(C.cents(newPI)) + ').';
        if (!why.length) out.push(finding('V8', 'fail', moves + ' The P&I must be lower unless the loan being refinanced is an ARM, the term is shorter, or energy improvements are added; none applies.', 'Lower the rate or the loan amount so the P&I drops, or restructure the loan.', m3));
        else out.push(m3.cost === 0
          ? finding('V8', 'pass', moves + ' Allowed because ' + why.join(' and ') + ', and the veteran pays no fees beyond the excluded items.')
          : finding('V8', 'fail', moves + ' Allowed because ' + why.join(' and ') + ', but the veteran pays ' + money(m3.cost) + ' in fees that cannot be recouped through a lower payment.', 'Remove the fees or cover them with a lender credit; only taxes, escrow, prepaids and the funding fee may be charged.', m3));
      }
    }

    // ---- V9 Loan Comparison Statement
    {
      decisions.add('D1');
      const parts = [], fixes = [];
      let st = 'pass';
      const dl = C.lcsDeadline(dis.application);
      nums.lcsDeadline = dl;
      if (!dl) { st = 'review'; parts.push('The application date is not entered, so the 3-business-day deadline cannot be set.'); fixes.push('Enter the application date (VA OIG could not verify timing on 32% of files for this reason).'); }
      else if (!D.valid(dis.lcsInitial)) { st = 'fail'; parts.push('No initial statement date. It was due by ' + dl.specific + '.'); fixes.push('Deliver the initial statement and record its date.'); }
      else if (D.cmp(dis.lcsInitial, dl.specific) <= 0) parts.push('Initial statement ' + dis.lcsInitial + ', on time (due by ' + dl.specific + ').');
      else if (D.cmp(dis.lcsInitial, dl.general) <= 0) { st = 'review'; parts.push('Initial statement ' + dis.lcsInitial + ' is after ' + dl.specific + ' (counting all days but Sundays and holidays) but within ' + dl.general + ' (Monday to Friday).'); fixes.push('Confirm which business-day count your VA reviewer applies.'); }
      else { st = 'fail'; parts.push('Initial statement ' + dis.lcsInitial + ' is late; it was due by ' + dl.specific + '.'); fixes.push('Late delivery cannot be undone; document it and deliver the final statement correctly.'); }
      if (!D.valid(dis.lcsFinal)) { st = 'fail'; parts.push('No final statement at closing.'); fixes.push('Deliver the final statement with the closing package.'); }
      else if (D.valid(n.noteDate) && D.cmp(dis.lcsFinal, n.noteDate) > 0) { st = 'fail'; parts.push('Final statement ' + dis.lcsFinal + ' is after the note date.'); fixes.push('The final statement is given at closing.'); }
      if (!yes(dis.certInitial) || !yes(dis.certFinal)) { if (st === 'pass') st = 'fail'; parts.push('The veteran\u2019s certification of receipt is missing for the ' + [!yes(dis.certInitial) && 'initial', !yes(dis.certFinal) && 'final'].filter(Boolean).join(' and ') + ' statement.'); fixes.push('Get the certification (letter, e-signature or time-stamped system record).'); }
      if (!yes(dis.contentComplete)) { if (st === 'pass') st = 'fail'; parts.push('Content not confirmed (VA LIN, amount, term, payment, rate, names, recoupment months).'); fixes.push('Check the statement shows every required item.'); }
      const m4 = nums.recoupStatement, stated = num(dis.statedRecoupMonths);
      if (m4 && m4.months != null) {
        parts.push('Statement recoupment (all costs including taxes, escrow and the funding fee) is ' + m4.months.toFixed(2) + ' months.');
        if (stated != null && Math.abs(stated - m4.months) > 0.05) { if (st === 'pass') st = 'warn'; parts.push('The statement shows ' + stated + ' months.'); fixes.push('Correct the statement\u2019s recoupment figure.'); }
      }
      out.push(finding('V9', st, parts.join(' '), fixes.join(' ')));
    }

    // ---- V10 maximum loan
    {
      const cat = f => R.FEES[f.cat] || R.FEES.other;
      const financed = C.sumFees(fees, f => !yes(f.outside) && f.cat !== 'discount' && cat(f).allowed !== false);
      const ml = C.maxLoan({ payoffPrincipal: p.payoffPrincipal, accruedInterest: p.accruedInterest, lateCharges: p.lateCharges, energyCost: Math.min(num(cash.energyCost) || 0, 6000), cashFromVeteran: cash.fromVeteran, financedCostsCents: financed, discountPct: yes(n.discountFinanced) ? Math.min(num(n.discountPct) || 0, 2) : 0, fundingFeePct: yes(ff.financed) ? ffPct : 0 });
      nums.maxLoan = ml;
      if (ml.max == null || loanC == null) out.push(finding('V10', 'review', 'The maximum loan needs the payoff and the new loan amount.', 'Enter the payoff principal and the loan amount.'));
      else {
        const words = 'Base ' + money(ml.base) + ' (payoff, accrued interest, late charges, energy improvements, financed allowable costs, less cash from the veteran); with ' + (yes(n.discountFinanced) ? Math.min(num(n.discountPct) || 0, 2) : 0) + ' points and a ' + (yes(ff.financed) ? ffPct : 0) + '% funding fee financed, the maximum is ' + money(ml.max) + '. Loan amount ' + money(loanC) + '.';
        out.push(loanC <= ml.max ? finding('V10', 'pass', words, '', ml) : finding('V10', 'fail', words + ' Over by ' + money(loanC - ml.max) + '.', 'Reduce the loan amount to ' + money(ml.max) + ' or less (always round down).', ml));
      }
    }

    // ---- V11 cash to the veteran
    {
      const to = C.cents(cash.toVeteran) || 0, eem = C.cents(cash.energyReimbursed) || 0;
      const parts = []; let st = 'pass', fix = '';
      if (eem > 600000) { st = 'fail'; parts.push('Energy reimbursement ' + money(eem) + ' is over $6,000.'); fix = 'Cap the reimbursement at $6,000.'; }
      if (eem > 0 && D.valid(cash.energyCompleted) && D.valid(n.noteDate) && (D.diffDays(cash.energyCompleted, n.noteDate) > 90 || D.diffDays(cash.energyCompleted, n.noteDate) < 0)) { st = 'fail'; parts.push('Energy work completed ' + cash.energyCompleted + ' is not within the 90 days before closing.'); fix = fix || 'Only work completed in the 90 days before closing may be reimbursed.'; }
      const other = Math.max(0, to - eem);
      if (other > 50000) { if (st === 'pass') st = 'warn'; parts.push(money(other) + ' to the veteran beyond energy reimbursement; over $500 VA must be consulted.'); fix = fix || 'Round the loan down, or consult VA before closing.'; }
      else if (other > 0) parts.push(money(other) + ' to the veteran (payoff or computation adjustment, within $500).');
      if (!parts.length) parts.push('No cash to the veteran.');
      out.push(finding('V11', st, parts.join(' '), fix));
    }

    // ---- V12 term
    {
      const o = num(p.originalTermMonths), t = num(n.termMonths);
      if (o == null || t == null) out.push(finding('V12', 'review', 'Both terms are needed.', 'Enter the original and new terms in months.'));
      else {
        const cap = Math.min(o + 120, 360);
        out.push(t <= cap ? finding('V12', 'pass', 'New term ' + t + ' months; the limit is ' + cap + ' (original ' + o + ' + 120, at most 30 years).') : finding('V12', 'fail', 'New term ' + t + ' months is over the ' + cap + '-month limit (original ' + o + ' + 120, at most 30 years).', 'Shorten the term to ' + cap + ' months or less.'));
      }
    }

    // ---- V13 payment shock and delinquency
    {
      const pc = C.pitiChange(p.piti, n.piti);
      nums.piti = pc;
      const parts = []; let st = 'pass', fix = '';
      const route = { creditRequired: false, priorApproval: false };
      if (yes(p.pastDue30)) { st = 'warn'; route.priorApproval = true; parts.push('The loan is 30 or more days past due: the IRRRL must go to VA for prior approval with a full credit package.'); fix = 'Submit for prior approval.'; }
      if ((num(p.lateCharges) || 0) > 0) { st = 'warn'; route.priorApproval = true; parts.push('Late charges (' + money(C.cents(p.lateCharges)) + ') are included in the loan: an IRRRL that includes delinquent payments needs VA prior approval, even for an automatic lender.'); fix = fix || 'Submit for prior approval, or have the veteran pay the late charges and bring the loan current before closing.'; }
      if (pc == null) { if (st === 'pass') st = 'review'; parts.push('PITI before and after is needed for the 20% test.'); fix = fix || 'Enter both PITI payments.'; }
      else if (pc.shock) { st = 'warn'; route.creditRequired = true; parts.push('PITI rises ' + pc.pct.toFixed(2) + '%: the lender must underwrite credit, confirm the veteran qualifies, and certify it. 38 CFR 36.4340 applies.'); fix = fix || 'Complete credit underwriting and VA Form 26-6393, and sign the 20% certification.'; }
      else parts.push('PITI changes ' + pc.pct.toFixed(2) + '% (under 20%): no credit underwriting required by VA.');
      out.push(finding('V13', st, parts.join(' '), fix, route));
      nums.route = route;
    }

    // ---- V14 funding fee
    {
      const parts = []; let st = 'pass', fix = '';
      if (yes(ff.exempt)) {
        parts.push('Veteran is exempt from the funding fee.');
        if (!ff.evidence) { st = 'fail'; parts.push('No exemption evidence recorded.'); fix = 'Keep the COE showing exempt status or VA Form 26-8937.'; }
        else parts.push('Evidence: ' + ff.evidence + '.');
      } else {
        parts.push('Funding fee ' + ffPct + '% of ' + money(loanC) + ' = ' + money(ffCents) + '.');
        const amt = C.cents(ff.amount);
        if (amt != null && ffCents != null && Math.abs(amt - ffCents) > 100) { st = 'fail'; parts.push('The file shows ' + money(amt) + '.'); fix = 'Correct the funding fee to ' + money(ffCents) + '.'; }
        if (yes(ff.pendingClaim)) { if (st === 'pass') st = 'warn'; parts.push('A disability claim is pending. The fee is charged; a refund is due only if compensation is later awarded retroactive to before closing. A rating issued after closing earns no refund.'); fix = fix || 'Tell the veteran how a refund works; check for a proposed or memorandum rating before closing.'; }
      }
      out.push(finding('V14', st, parts.join(' '), fix));
    }

    // ---- V15 fees and invoices
    {
      const parts = [], fixes = []; let st = 'pass';
      const bad = fees.filter(f => (R.FEES[f.cat] || R.FEES.other).allowed === false);
      if (bad.length) { st = 'fail'; parts.push('Not permitted for the veteran to pay: ' + bad.map(f => (f.name || R.FEES.other.label) + ' ' + money(C.cents(f.amount))).join(', ') + '.'); fixes.push('Remove these charges or have the lender pay them.'); }
      const onePct = C.sumFees(fees, f => (R.FEES[f.cat] || {}).onePct);
      if (loanC != null) {
        const cap = Math.floor(loanC / 100);
        if (onePct > cap) { st = 'fail'; parts.push('Lender charges ' + money(onePct) + ' are over the 1% flat charge of ' + money(cap) + '; itemized lender fees count against it.'); fixes.push('Cut lender charges to ' + money(cap) + ' or less.'); }
        else if (onePct) parts.push('Lender charges ' + money(onePct) + ' are within the 1% flat charge of ' + money(cap) + '.');
      }
      const st8 = fees.filter(f => f.cat === 'stateDeviation');
      if (st8.length) { if (st === 'pass') st = 'review'; parts.push('Confirm on VA\u2019s state deviations list: ' + st8.map(f => f.name || 'state fee').join(', ') + '.'); fixes.push('Check the state deviations list for the property\u2019s state.'); }
      const noInv = fees.filter(f => (R.FEES[f.cat] || R.FEES.other).invoice && !yes(f.invoice));
      if (noInv.length) { if (st === 'pass') st = 'fail'; parts.push('Invoice not in the file: ' + noInv.map(f => f.name || (R.FEES[f.cat] || {}).label).join(', ') + '.'); fixes.push('Add each provider invoice to the file (Circ. 26-24-19 Chg. 1); VA can ask for them at any time.'); }
      if (!parts.length) parts.push(fees.length ? 'All fees are on VA\u2019s list and supported.' : 'No fees entered.');
      out.push(finding('V15', st, parts.join(' '), fixes.join(' ')));
    }

    const order = Object.keys(R.RULES);
    out.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const verdict = verdictOf(out);
    const checklist = buildChecklist(L, nums);
    return { verdict, findings: out, numbers: nums, checklist, decisions: Array.from(decisions).sort().map(k => ({ id: k, text: R.DECISIONS[k] })), checked: R.CHECKED };
  }

  function cents(v) { return C.cents(v); }

  function verdictOf(findings) {
    const stop = findings.filter(f => f.status === 'fail' && f.stop);
    const review = findings.filter(f => f.status === 'review');
    const cond = findings.filter(f => (f.status === 'fail' && !f.stop) || f.status === 'warn');
    let code, label;
    if (stop.length) { code = 'ineligible'; label = 'Not eligible as structured'; }
    else if (review.length) { code = 'review'; label = 'Needs review'; }
    else if (cond.length) { code = 'conditions'; label = 'Eligible with conditions'; }
    else { code = 'eligible'; label = 'Eligible'; }
    return { code, label, counts: { stop: stop.length, review: review.length, conditions: cond.length, pass: findings.filter(f => f.status === 'pass').length } };
  }

  // Document checklist: always-required items plus what the file triggers.
  function buildChecklist(L, nums) {
    const has = (L.docs || {});
    const items = [];
    const add = (id, label, why, cite) => items.push({ id, label, why, cite, present: !!has[id] });
    add('payoff', 'Payoff statement', 'Loan amount, late charges', 'Handbook 1.g');
    add('history', 'Payment history or credit supplement', 'Seasoning (V4)', 'Circ. 26-19-22, 3.c(3)');
    add('weblgy', 'WebLGY Status and History screenshot', 'Prior loan data, modifications (V4)', 'WebLGY');
    add('f8923', 'VA Form 26-8923, IRRRL Worksheet (Nov 2024)', 'Maximum loan (V10)', 'Form 26-8923');
    add('recoupCalc', 'Recoupment calculation (both figures)', 'V7 and V9', 'Circ. 26-19-22, 3.a(2)');
    add('lcsInitial', 'Initial Loan Comparison Statement', 'V9', 'Circ. 26-19-22, 3.d');
    add('lcsFinal', 'Final Loan Comparison Statement', 'V9', 'Circ. 26-19-22, 3.d');
    add('lcsCert', 'Veteran\u2019s certification of receipt (both statements)', 'V9', 'Circ. 26-19-22, 3.d(3)');
    add('application', 'Initial application with its date', 'Statement timing (V9)', 'Circ. 26-19-22, 3.d(1)');
    add('occupancy', 'Prior-occupancy certification', 'V3', 'Handbook 1.m');
    add('cd', 'Closing Disclosure', 'Fees and recoupment', '');
    add('ffReceipt', yes(L.fundingFee.exempt) ? 'Funding fee exemption evidence (COE or VA Form 26-8937)' : 'Funding fee payment receipt', 'V14', '38 CFR 36.4313(e)');
    const inv = (L.fees || []).filter(f => cents(f.amount) > 0 && (R.FEES[f.cat] || R.FEES.other).invoice);
    if (inv.length) add('invoices', 'Provider invoices: ' + inv.map(f => f.name || (R.FEES[f.cat] || {}).label).join(', '), 'V15', 'Circ. 26-24-19 Chg. 1');
    if (yes(L.newLoan.dropOnlyFromPoints) && yes(L.newLoan.discountFinanced) && (num(L.newLoan.discountPct) || 0) > 0) add('appraisal', 'Appraisal report and invoice', 'LTV for financed points (V6)', 'Circ. 26-19-22, 3.b(2)(b)');
    if (nums.route && nums.route.creditRequired) { add('credit', 'Credit report and income documentation', 'PITI up 20% or more (V13)', 'Handbook 1.c'); add('f6393', 'VA Form 26-6393, Loan Analysis', 'V13', '38 CFR 36.4340'); add('cert20', 'Lender certification that the veteran qualifies', 'V13', 'Handbook 1.c, 1.d'); }
    if (nums.route && nums.route.priorApproval) add('priorApproval', 'Prior approval package to VA', 'Loan 30+ days past due (V13)', 'Handbook 2.a');
    if (yes(L.liens.otherLiens) || yes(L.liens.partialClaim)) add('subordination', 'Subordination agreement or payoff of the other lien', 'First lien (V1)', 'Handbook 1.j');
    if ((num(L.cash.energyReimbursed) || 0) > 0 || (num(L.cash.energyCost) || 0) > 0) add('energy', 'Energy improvement invoices and completion date', 'V10, V11', 'Handbook 1.f');
    if (yes(L.prior.modified)) add('modDocs', 'Loan modification agreement', 'Seasoning and prior rate (V4, V5)', '');
    return items;
  }

  // Plain-text findings for an Encompass condition or note.
  function pasteBack(result, L) {
    const lines = ['IRRRL Desk \u2014 ' + result.verdict.label + (L && L.meta && L.meta.file ? ' \u2014 ' + L.meta.file : '')];
    for (const f of result.findings) if (f.status !== 'pass' && f.status !== 'na') lines.push('[' + f.status.toUpperCase() + (f.stop && f.status === 'fail' ? ', STOP' : '') + '] ' + f.id + ' ' + f.title + ': ' + f.detail + (f.fix ? ' Fix: ' + f.fix : '') + ' (' + f.cite + ')');
    const missing = result.checklist.filter(c => !c.present);
    if (missing.length) lines.push('Documents still needed: ' + missing.map(c => c.label).join('; ') + '.');
    return lines.join('\n');
  }

  const api = { run, blank, merge, verdictOf, pasteBack };
  if (node) module.exports = api;
  else root.IRRRLEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
