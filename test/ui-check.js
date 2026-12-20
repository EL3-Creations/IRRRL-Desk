#!/usr/bin/env node
/* IRRRL Desk: screen checks in headless Chromium (Playwright).
 * 1. smoke: the built page loads with no script error and shows a verdict.
 * 2. samples: each sample loads from the menu and the verdict matches the engine.
 * 3. fields: every entry on every stage moves the result from at least one sample (a short allow-list
 *    of labels-only fields is reported, not failed).
 * 4. buttons: every rail and toolbar button does something without an error.
 * 5. print: the write-up renders with every check.
 * Usage: node test/ui-check.js [path/to/IRRRL-Desk.html] [--shot out.png]
 */
'use strict';
const path = require('path');
const { chromium } = require('playwright');

const file = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, '..', 'dist', 'IRRRL-Desk.html'));
const shot = process.argv.includes('--shot') ? process.argv[process.argv.indexOf('--shot') + 1] : null;
const INERT_OK = new Set(['meta.file', 'meta.underwriter']);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let pass = 0, fail = 0; const fails = [];
  const ok = (cond, label) => { if (cond) pass++; else { fail++; fails.push(label); } };

  await page.goto('file://' + file);
  ok(await page.locator('#verdict .label').count() === 1, 'smoke: verdict shown');

  // samples
  const samples = await page.evaluate(() => Object.keys(window.IRRRLSamples));
  for (const k of samples) {
    await page.selectOption('#sample', k);
    await page.click('#btnSample');
    const v = await page.evaluate(k => ({ ui: window.IRRRLUI.result().verdict.code, engine: window.IRRRLEngine.run(window.IRRRLSamples[k]).verdict.code }), k);
    ok(v.ui === v.engine, 'sample ' + k + ': screen verdict ' + v.ui + ' vs engine ' + v.engine);
  }

  // fields: probe each input on each stage from each sample
  const report = await page.evaluate((inertOk) => {
    const U = window.IRRRLUI, S = window.IRRRLSamples;
    const sig = () => JSON.stringify(U.result().findings.map(f => [f.id, f.status, f.detail])) + JSON.stringify(U.result().checklist);
    const moved = new Set(), seen = new Set();
    const fire = el => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const mutate = el => {
      if (el.type === 'checkbox') { el.checked = !el.checked; return; }
      if (el.tagName === 'SELECT') { const o = Array.from(el.options).find(x => x.value !== el.value); if (o) el.value = o.value; return; }
      if (el.type === 'date') { const d = new Date((el.value || '2026-06-01') + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + (el.value ? 200 : 10)); el.value = d.toISOString().slice(0, 10); return; }
      if (el.type === 'number') { el.value = el.value === '' || Number(el.value) === 0 ? '777' : String(Number(el.value) * 3 + 1); return; }
      el.value = 'zz';
    };
    for (const k of Object.keys(S)) {
      for (const st of U.stages) {
        U.set(JSON.parse(JSON.stringify(S[k]))); U.go(st.id);
        const els = Array.from(document.querySelectorAll('#form [data-path], #form [data-fee], #form [data-doc]'));
        for (const el of els) {
          const key = el.dataset.path || (el.dataset.fee !== undefined ? 'fee.' + el.dataset.key : 'doc.' + el.dataset.doc);
          seen.add(key); if (moved.has(key)) continue;
          U.set(JSON.parse(JSON.stringify(S[k]))); U.go(st.id);
          const fresh = el.dataset.path ? document.querySelector('#form [data-path="' + el.dataset.path + '"]') : el.dataset.fee !== undefined ? document.querySelector('#form [data-fee="' + el.dataset.fee + '"][data-key="' + el.dataset.key + '"]') : document.querySelector('#form [data-doc="' + el.dataset.doc + '"]');
          if (!fresh) continue;
          const b = sig(); mutate(fresh); fire(fresh);
          if (sig() !== b) moved.add(key);
        }
      }
    }
    return { seen: Array.from(seen), inert: Array.from(seen).filter(k => !moved.has(k) && !inertOk.includes(k)), allowed: Array.from(seen).filter(k => !moved.has(k) && inertOk.includes(k)) };
  }, Array.from(INERT_OK));
  ok(report.inert.length === 0, 'fields: no effect from ' + report.inert.join(', '));

  // buttons
  await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  for (const id of ['btnNew', 'btnSave', 'btnCopy', 'btnPrint']) {
    const before = errors.length;
    await page.click('#' + id);
    ok(errors.length === before, 'button ' + id + ' raised an error');
  }
  ok(await page.isVisible('#writeupView'), 'print button shows the write-up on screen');
  ok(await page.locator('#writeupBody td', { hasText: 'V1' }).count() >= 1, 'write-up view lists the checks');
  await page.click('#btnDoPrint');
  ok(await page.evaluate(() => window.__printed === 1), 'Print in the write-up view calls window.print once');
  const dl = page.waitForEvent('download');
  await page.click('#btnSaveWriteup');
  const saved = await dl;
  const savedText = require('fs').readFileSync(await saved.path(), 'utf8');
  ok(/^<!DOCTYPE html>/.test(savedText) && savedText.includes('IRRRL underwriting write-up') && /IRRRL-writeup-.*\.html$/.test(saved.suggestedFilename()), 'save writes a standalone write-up file');
  await page.keyboard.press('Escape');
  ok(await page.isHidden('#writeupView'), 'Escape closes the write-up');
  await page.click('#btnPrint'); await page.click('#btnCloseWriteup');
  ok(await page.isHidden('#writeupView'), 'Close closes the write-up');
  // print media shows only the write-up
  await page.click('#btnPrint'); await page.emulateMedia({ media: 'print' });
  const pv = await page.evaluate(() => ({ w: getComputedStyle(document.querySelector('#print')).display, o: getComputedStyle(document.querySelector('#writeupView')).display, d: getComputedStyle(document.querySelector('main.desk')).display }));
  ok(pv.w === 'block' && pv.o === 'none' && pv.d === 'none', 'print media shows only the write-up ' + JSON.stringify(pv));
  await page.emulateMedia({ media: 'screen' }); await page.click('#btnCloseWriteup');
  // print blocked (as in an embedded viewer): the view says what to do instead
  await page.evaluate(() => { window.print = () => { throw new Error('blocked'); }; });
  await page.click('#btnPrint'); await page.click('#btnDoPrint');
  ok(/Save as a file/.test(await page.textContent('#printNote')) && await page.isVisible('#printNote'), 'blocked print explains the fallback');
  await page.click('#btnCloseWriteup');
  await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await page.selectOption('#sample', 'modShock'); await page.click('#btnSample');
  const stages = await page.evaluate(() => window.IRRRLUI.stages.map(s => s.id));
  for (const s of stages) {
    await page.click('#rail [data-stage="' + s + '"]');
    ok(await page.locator('#rail button.on').getAttribute('data-stage') === s, 'rail ' + s + ' did not open');
  }
  await page.click('#rail [data-stage="amount"]');
  const rows = await page.locator('table.fees tbody tr').count();
  await page.click('#btnAddFee');
  ok(await page.locator('table.fees tbody tr').count() === rows + 1, 'add fee adds a row');
  await page.click('table.fees tbody tr:last-child [data-delfee]');
  ok(await page.locator('table.fees tbody tr').count() === rows, 'remove fee removes the row');

  // import from Encompass: paste the UCD fixture, preview, untick one field, apply
  const fs = require('fs');
  const fixture = path.join(__dirname, 'fixtures', 'ucd-sample.xml');
  await page.click('#btnNew');
  await page.click('#btnImport');
  ok(await page.locator('#rail button.on').getAttribute('data-stage') === 'import', 'import: toolbar button opens the stage');
  await page.fill('#importText', fs.readFileSync(fixture, 'utf8'));
  await page.click('#btnImportRead');
  const nChanges = await page.evaluate(() => window.IRRRLUI.pending().changes.length);
  ok(nChanges >= 10 && await page.locator('[data-imp]:not([data-imp="fees"])').count() === nChanges, 'import: one preview row per change');
  ok(await page.locator('[data-imp="fees"]').count() === 1, 'import: fee table offered');
  await page.uncheck('[data-imp="newLoan.piti"]');
  await page.click('#btnImportApply');
  const got = await page.evaluate(() => { const l = window.IRRRLUI.get(); return { amt: l.newLoan.loanAmount, rate: l.newLoan.noteRate, piti: l.newLoan.piti, fees: l.fees.length, stage: document.querySelector('#rail button.on').dataset.stage, pending: window.IRRRLUI.pending() }; });
  ok(got.amt === 304350 && got.rate === 6.25, 'import: applied ticked fields');
  ok(got.piti !== 2495, 'import: unticked field left alone');
  ok(got.fees === 12, 'import: fees replaced (' + got.fees + ')');
  ok(got.stage === 'overview' && got.pending === null, 'import: back to overview, preview cleared');
  // open an export file (a pasted-table export saved as .txt)
  const tmp = path.join(require('os').tmpdir(), 'irrrl-import-test.txt');
  fs.writeFileSync(tmp, 'Prior note rate (%)\t7.5\nFirst payment due date\t03/01/2022\nProperty County\tNowhere\n');
  await page.setInputFiles('#importFile', tmp);
  await page.waitForFunction(() => window.IRRRLUI.pending() && window.IRRRLUI.pending().kind === 'table');
  ok(await page.locator('[data-imp]').count() === 2, 'import file: two matched rows');
  ok(await page.locator('#form details').count() === 1, 'import file: unmatched field listed');
  if (process.argv.includes('--shot-import')) await page.screenshot({ path: process.argv[process.argv.indexOf('--shot-import') + 1] });
  await page.click('#btnImportApply');
  ok(await page.evaluate(() => window.IRRRLUI.get().prior.firstPaymentDue) === '2022-03-01', 'import file: date applied');
  const tpl = await page.evaluate(() => window.IRRRLUI.importTemplate());
  ok(tpl.split('\n').length >= 20 && /First payment due date\t/.test(tpl), 'import: field list template');
  const roundTrip = await page.evaluate(t => window.IRRRLImport.parse(t.replace(/\t/g, '\t1'), window.IRRRLUI.fields()).skipped.length, tpl);
  ok(roundTrip === 0, 'import: every template name is read back');
  await page.click('#btnImport'); await page.click('#btnImportClear');
  ok(await page.inputValue('#importText') === '', 'import: clear empties the box');

  // print write-up
  const html = await page.evaluate(() => window.IRRRLPrint.write(window.IRRRLUI.result(), window.IRRRLUI.get()));
  for (let i = 1; i <= 15; i++) ok(html.includes('<td>V' + i + '</td>'), 'write-up shows V' + i);

  ok(errors.length === 0, 'script errors: ' + errors.join(' | '));
  if (shot) {
    await page.selectOption('#sample', 'clean'); await page.click('#btnSample');
    await page.selectOption('#sample', 'modShock'); await page.click('#btnSample');
    await page.screenshot({ path: shot, fullPage: false });
  }
  await browser.close();
  console.log('ui: ' + pass + ' passed, ' + fail + ' failed' + (report.allowed.length ? ' (labels only: ' + report.allowed.join(', ') + ')' : ''));
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(fail ? 1 : 0);
})();
