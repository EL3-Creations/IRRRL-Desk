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
  ok(await page.evaluate(() => window.__printed === 1), 'print button calls window.print once');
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
