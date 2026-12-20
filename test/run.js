#!/usr/bin/env node
/* IRRRL Desk: Node test runner. Usage: node test/run.js [--json]  (exit 1 on any failure)
 * --json writes test/out/results.json for the Python parity check. */
'use strict';
const path = require('path');
const fs = require('fs');
const C = require('../src/calc.js');
const E = require('../src/engine.js');
const S = require('../src/samples.js');
const P = require('../src/print.js');

const read = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
let pass = 0, fail = 0; const failures = [];
const out = { calc: {}, engine: {}, fees: require('../src/rules.js').FEES };
function check(id, label, got, exp) {
  if (JSON.stringify(got) === JSON.stringify(exp)) pass++;
  else { fail++; failures.push(id + ' ' + label + ': expected ' + JSON.stringify(exp) + ', got ' + JSON.stringify(got)); }
}
function pick(obj, keys) { const o = {}; for (const k of keys) o[k] = obj == null ? undefined : obj[k]; return o; }

for (const c of read('golden-calc.json').cases) {
  const got = C[c.fn](...c.args);
  out.calc[c.id] = got;
  if (c.expect !== null && typeof c.expect === 'object') check(c.id, c.fn, pick(got, Object.keys(c.expect)), c.expect);
  else check(c.id, c.fn, got, c.expect);
}

for (const c of read('golden-engine.json').cases) {
  const loan = E.merge(E.merge(E.blank(), JSON.parse(JSON.stringify(S[c.sample]))), c.patch);
  const r = E.run(loan);
  const st = {}; for (const f of r.findings) st[f.id] = f.status;
  out.engine[c.id] = { loan, statuses: st, verdict: r.verdict.code, numbers: r.numbers };
  check(c.id, 'verdict', r.verdict.code, c.verdict);
  for (const [k, v] of Object.entries(c.expect)) check(c.id, k, st[k], v);
  // every finding carries a citation and a source
  for (const f of r.findings) { if (!f.cite || !f.src || !f.src.length) { fail++; failures.push(c.id + ' ' + f.id + ': no citation'); } }
  // the write-up renders and names every check
  const html = P.write(r, loan);
  for (const f of r.findings) if (!html.includes('<td>' + f.id + '</td>')) { fail++; failures.push(c.id + ' write-up misses ' + f.id); }
  // the paste-back text lists every open finding
  const txt = E.pasteBack(r, loan);
  for (const f of r.findings) if (f.status !== 'pass' && f.status !== 'na' && !txt.includes(' ' + f.id + ' ')) { fail++; failures.push(c.id + ' paste-back misses ' + f.id); }
}

// purity: the same loan twice gives the same result
{ const a = JSON.stringify(E.run(S.clean)), b = JSON.stringify(E.run(S.clean)); check('purity', 'same input same output', a === b, true); }
// the engine does not change its input
{ const l = JSON.parse(JSON.stringify(S.modShock)); const before = JSON.stringify(l); E.run(l); check('no-mutation', 'input untouched', JSON.stringify(l) === before, true); }

if (process.argv.includes('--json')) { fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'out', 'results.json'), JSON.stringify(out)); }
console.log('node: ' + pass + ' passed, ' + fail + ' failed');
for (const f of failures) console.log('  FAIL ' + f);
process.exit(fail ? 1 : 0);
