/* IRRRL Desk — dates.js (copied from Once Over, EL3-Creations/uw-tools delivery-desk/src/dates.js, 2026-12-18; kept independent)
 * Business-day calendar for Regulation Z timing rules.
 *
 * Two definitions of "business day" (12 CFR 1026.2(a)(6) and comment 2(a)(6)-1, -2):
 *   general  — a day on which the creditor's offices are open to the public for
 *              carrying on substantially all of its business functions. Used for:
 *              LE within 3 business days of application; revised LE within 3 business
 *              days of the changed circumstance.
 *   specific — all calendar days except Sundays and the legal public holidays in
 *              5 U.S.C. 6103(a). Used for: the 7-day LE wait, the 3-day CD wait, the
 *              mailbox rule, and rescission. Under this rule the holiday is the ACTUAL
 *              date (July 4 on a Saturday is the holiday; the observed Friday is a
 *              business day) — comment 2(a)(6)-2.
 *
 * Dates are ISO strings "YYYY-MM-DD". Arithmetic is done on UTC day numbers so local
 * time zones and DST never shift a date.
 *
 * Runs in the browser (window.DDDates) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  const DAY = 86400000;

  function parse(s) {
    if (s instanceof Date) return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
    if (typeof s !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return d;
  }
  function fmt(d) {
    if (!d) return null;
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }
  function valid(s) { return parse(s) !== null; }
  function addDays(s, n) { const d = parse(s); return d ? fmt(new Date(d.getTime() + n * DAY)) : null; }
  function diffDays(a, b) { const x = parse(a), y = parse(b); return (x && y) ? Math.round((y - x) / DAY) : null; }
  function weekday(s) { const d = parse(s); return d ? d.getUTCDay() : null; } // 0 = Sunday
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; } // ISO strings compare lexically

  // nth weekday of a month: nthWeekday(2026, 1, 1, 3) = third Monday of January 2026
  function nthWeekday(y, m, wd, n) {
    const first = new Date(Date.UTC(y, m - 1, 1));
    const offset = (wd - first.getUTCDay() + 7) % 7;
    return fmt(new Date(Date.UTC(y, m - 1, 1 + offset + (n - 1) * 7)));
  }
  function lastWeekday(y, m, wd) {
    const last = new Date(Date.UTC(y, m, 0));
    const offset = (last.getUTCDay() - wd + 7) % 7;
    return fmt(new Date(Date.UTC(y, m, 0 - offset)));
  }
  function iso(y, m, d) { return fmt(new Date(Date.UTC(y, m - 1, d))); }

  // The legal public holidays of 5 U.S.C. 6103(a), on their ACTUAL dates.
  // Inauguration Day is DC-only and is not in the list.
  function federalHolidays(y) {
    return [
      { date: iso(y, 1, 1), name: "New Year's Day" },
      { date: nthWeekday(y, 1, 1, 3), name: 'Birthday of Martin Luther King, Jr.' },
      { date: nthWeekday(y, 2, 1, 3), name: "Washington's Birthday" },
      { date: lastWeekday(y, 5, 1), name: 'Memorial Day' },
      { date: iso(y, 6, 19), name: 'Juneteenth National Independence Day' },
      { date: iso(y, 7, 4), name: 'Independence Day' },
      { date: nthWeekday(y, 9, 1, 1), name: 'Labor Day' },
      { date: nthWeekday(y, 10, 1, 2), name: 'Columbus Day' },
      { date: iso(y, 11, 11), name: 'Veterans Day' },
      { date: nthWeekday(y, 11, 4, 4), name: 'Thanksgiving Day' },
      { date: iso(y, 12, 25), name: 'Christmas Day' },
    ];
  }
  // Observed dates: Saturday holidays are observed Friday, Sunday holidays Monday.
  function observedHolidays(y) {
    return federalHolidays(y).map(h => {
      const wd = weekday(h.date);
      const date = wd === 6 ? addDays(h.date, -1) : wd === 0 ? addDays(h.date, 1) : h.date;
      return { date, name: h.name, actual: h.date };
    });
  }
  const _cache = {};
  function holidaySet(y, observed) {
    const k = y + (observed ? 'o' : 'a');
    if (!_cache[k]) _cache[k] = new Set((observed ? observedHolidays(y) : federalHolidays(y)).map(h => h.date));
    return _cache[k];
  }
  function federalHolidayName(s) {
    const d = parse(s); if (!d) return null;
    const h = federalHolidays(d.getUTCFullYear()).find(x => x.date === s);
    return h ? h.name : null;
  }

  // Specific business day: every day except Sundays and actual-date federal holidays.
  function isSpecificBusinessDay(s) {
    const d = parse(s); if (!d) return false;
    if (d.getUTCDay() === 0) return false;
    return !holidaySet(d.getUTCFullYear(), false).has(s);
  }

  // General business day: the lender's profile.
  //   profile = { openDays: [1,2,3,4,5], observesFederalHolidays: true, closures: ['YYYY-MM-DD', ...] }
  const DEFAULT_PROFILE = { openDays: [1, 2, 3, 4, 5], observesFederalHolidays: true, closures: [] };
  function normProfile(p) {
    p = p || {};
    return {
      openDays: Array.isArray(p.openDays) && p.openDays.length ? p.openDays.map(Number) : DEFAULT_PROFILE.openDays,
      observesFederalHolidays: p.observesFederalHolidays !== false,
      closures: Array.isArray(p.closures) ? p.closures.filter(valid) : [],
    };
  }
  function isGeneralBusinessDay(s, profile) {
    const d = parse(s); if (!d) return false;
    const p = normProfile(profile);
    if (!p.openDays.includes(d.getUTCDay())) return false;
    if (p.observesFederalHolidays && holidaySet(d.getUTCFullYear(), true).has(s)) return false;
    if (p.closures.includes(s)) return false;
    return true;
  }

  // The nth business day after (n>0) or before (n<0) date s, by predicate isBiz.
  function addBusinessDays(s, n, isBiz) {
    let d = parse(s); if (!d || !n) return s;
    const step = n > 0 ? 1 : -1;
    let left = Math.abs(n), cur = fmt(d), guard = 0;
    while (left > 0 && guard++ < 10000) {
      cur = addDays(cur, step);
      if (isBiz(cur)) left--;
    }
    return cur;
  }
  // Business days strictly after a, up to and including b (b >= a). Negative when b < a.
  function businessDaysBetween(a, b, isBiz) {
    if (!valid(a) || !valid(b)) return null;
    if (cmp(a, b) === 0) return 0;
    const sign = cmp(a, b) < 0 ? 1 : -1;
    let lo = sign > 0 ? a : b, hi = sign > 0 ? b : a, n = 0, cur = lo, guard = 0;
    while (cmp(cur, hi) < 0 && guard++ < 10000) { cur = addDays(cur, 1); if (isBiz(cur)) n++; }
    return n * sign;
  }

  const addSpecific = (s, n) => addBusinessDays(s, n, isSpecificBusinessDay);
  const addGeneral = (s, n, profile) => addBusinessDays(s, n, x => isGeneralBusinessDay(x, profile));
  const specificBetween = (a, b) => businessDaysBetween(a, b, isSpecificBusinessDay);
  const generalBetween = (a, b, profile) => businessDaysBetween(a, b, x => isGeneralBusinessDay(x, profile));

  // Mailbox rule, 1026.19(e)(1)(iv) and (f)(1)(iii): a disclosure that is mailed (or
  // delivered electronically without evidence of receipt) is considered received three
  // specific business days after it is placed in the mail / sent. In-person delivery is
  // received the same day. Any documented receipt date wins.
  //   disc = { issued: 'YYYY-MM-DD', method: 'inperson'|'mail'|'email'|'courier', received?: 'YYYY-MM-DD' }
  function presumedReceipt(disc) {
    if (!disc || !valid(disc.issued)) return { date: null, basis: 'missing' };
    if (valid(disc.received)) return { date: disc.received, basis: 'evidence' };
    if (disc.method === 'inperson') return { date: disc.issued, basis: 'inperson' };
    return { date: addSpecific(disc.issued, 3), basis: 'mailbox' };
  }

  const api = {
    parse, fmt, valid, addDays, diffDays, weekday, cmp,
    federalHolidays, observedHolidays, federalHolidayName,
    isSpecificBusinessDay, isGeneralBusinessDay, DEFAULT_PROFILE, normProfile,
    addBusinessDays, businessDaysBetween, addSpecific, addGeneral, specificBetween, generalBetween,
    presumedReceipt,
    WEEKDAYS: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DDDates = api;
})(typeof window !== 'undefined' ? window : globalThis);
