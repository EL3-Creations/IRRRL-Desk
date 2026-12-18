/* IRRRL Desk — print.js
 * The underwriter write-up as HTML. Pure: write(result, loan) returns a string, so the tests can
 * render it in Node. Prints black on white.
 */
(function (root) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function write(result, loan) {
    const m = (loan && loan.meta) || {};
    const rows = result.findings.map(f => '<tr><td>' + esc(f.id) + '</td><td>' + esc(f.title) + '</td><td><b>' + esc(f.status.toUpperCase()) + (f.stop && f.status === 'fail' ? ' (stop)' : '') + '</b></td><td>' + esc(f.detail) + (f.fix ? '<br><i>Fix: ' + esc(f.fix) + '</i>' : '') + '</td><td>' + esc(f.cite) + '</td></tr>').join('');
    const docs = result.checklist.map(c => '<tr><td>' + (c.present ? '&#9745;' : '&#9744;') + '</td><td>' + esc(c.label) + '</td><td>' + esc(c.why) + '</td></tr>').join('');
    const dec = result.decisions.map(d => '<li>' + esc(d.text) + '</li>').join('');
    return '<div class="writeup">'
      + '<h1>IRRRL underwriting write-up</h1>'
      + '<p>File: ' + esc(m.file || '\u2014') + ' &middot; Underwriter: ' + esc(m.underwriter || '\u2014') + ' &middot; Note date: ' + esc((loan && loan.newLoan && loan.newLoan.noteDate) || '\u2014') + '</p>'
      + '<p><b>Recommendation: ' + esc(result.verdict.label) + '.</b> ' + result.verdict.counts.stop + ' stop, ' + result.verdict.counts.review + ' to review, ' + result.verdict.counts.conditions + ' conditions, ' + result.verdict.counts.pass + ' passed.</p>'
      + '<table><thead><tr><th>ID</th><th>Check</th><th>Result</th><th>Detail</th><th>Rule</th></tr></thead><tbody>' + rows + '</tbody></table>'
      + '<h2>Documents</h2><table><tbody>' + docs + '</tbody></table>'
      + (dec ? '<h2>Readings applied where VA is silent</h2><ul>' + dec + '</ul>' : '')
      + '<p>Rules checked against official VA sources on ' + esc(result.checked) + '. The desk supports the underwriter\u2019s decision; it does not make it.</p>'
      + '<p class="sign">Underwriter signature ______________________________ &nbsp; Date ______________</p>'
      + '</div>';
  }

  const api = { write, esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IRRRLPrint = api;
})(typeof window !== 'undefined' ? window : globalThis);
