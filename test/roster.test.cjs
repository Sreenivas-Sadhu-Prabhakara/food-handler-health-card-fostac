/* node --test — the engine's logic, with no DOM and no storage.
 * Run from the repo root:  node --test
 */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");

const P = require("../assets/params.js");
const R = require("../assets/roster.js");

const TODAY = "2026-06-15";

/* A settings object with the ratio confirmed, so ratio tests are not entangled with the
   unconfirmed-figure machinery (which has its own tests below). */
function settings(over) {
  const s = P.defaults("IN");
  s.figures.ratio = { value: 25, verified: true, source: "FoSTaC requirement, checked 2026-06-01", effectiveDate: "2026-04-01" };
  return Object.assign(s, over || {});
}

function person(id, over) {
  return Object.assign({ id, name: "Worker " + id, handlesFood: true, supervisor: false, hiredOn: "2025-01-01", records: {} }, over || {});
}

/* A FoSTaC record that is comfortably current. */
function goodFostac() { return { ref: "FOSTAC/" + Math.random().toString(36).slice(2, 8), issuedOn: "2026-01-02", expiresOn: "2030-01-01" }; }
function goodFitness() { return { ref: "MF-1", issuedOn: "2026-01-02", expiresOn: "2027-01-02" }; }

/* ------------------------------------------------------------------- dates ---------- */

test("parseDate accepts YYYY-MM-DD and rejects anything else, loudly", () => {
  assert.equal(R.parseDate("2026-06-15").error, null);
  assert.equal(R.parseDate("").empty, true);
  assert.match(R.parseDate("15/06/2026").error, /YYYY-MM-DD/);
  assert.match(R.parseDate("2026-02-30").error, /not a real calendar date/);
  assert.match(R.parseDate("2026-13-01").error, /not a real calendar date/);
  assert.equal(R.parseDate("2024-02-29").error, null, "leap day is a real date");
});

test("daysBetween is whole days in UTC, signed", () => {
  assert.equal(R.daysBetween("2026-06-15", "2026-06-15"), 0);
  assert.equal(R.daysBetween("2026-06-15", "2026-06-16"), 1);
  assert.equal(R.daysBetween("2026-06-15", "2026-06-01"), -14);
  assert.equal(R.daysBetween("2026-02-28", "2026-03-01"), 1, "2026 is not a leap year");
  assert.equal(R.daysBetween("2024-02-28", "2024-03-01"), 2, "2024 is");
  assert.equal(R.daysBetween("2026-06-15", "nonsense"), null);
});

test("addMonths clamps the day of month", () => {
  assert.equal(R.addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(R.addMonths("2024-01-31", 1), "2024-02-29");
  assert.equal(R.addMonths("2026-01-15", 12), "2027-01-15");
  assert.equal(R.addMonths("2026-12-01", 1), "2027-01-01");
});

/* -------------------------------------------------------- record status states ------ */

test("no card recorded reads 'No record', never fit to work", () => {
  const st = R.recordStatus(undefined, "lgu", settings(), TODAY);
  assert.equal(st.code, "not-recorded");
  assert.equal(st.valid, false);
  assert.match(st.detail, /not the same as fit to work/i);
  assert.notEqual(st.days, 0, "a missing card must never report a day count");
});

test("an empty record object is not-recorded, not a pass", () => {
  const st = R.recordStatus({ ref: "", issuedOn: "", expiresOn: "" }, "lgu", settings(), TODAY);
  assert.equal(st.code, "not-recorded");
});

test("an already-expired card reads expired with days ELAPSED, never '0 days left'", () => {
  const st = R.recordStatus({ ref: "HC-9", issuedOn: "2025-06-01", expiresOn: "2026-05-20" }, "lgu", settings(), TODAY);
  assert.equal(st.code, "expired");
  assert.equal(st.valid, false);
  assert.equal(st.days, -26);
  assert.match(st.detail, /Expired 26 days ago, on 2026-05-20/);
  assert.doesNotMatch(st.detail, /0 days left/);
  assert.doesNotMatch(st.detail, /left/);
});

test("a card expiring inside the reminder window escalates by step", () => {
  const s = settings();
  const notice = R.recordStatus({ ref: "A", expiresOn: "2026-08-01" }, "lgu", s, TODAY); // 47 days
  assert.equal(notice.code, "expiring");
  assert.equal(notice.step, "notice");
  assert.equal(notice.days, 47);
  assert.equal(notice.valid, true, "still valid, just inside the window");

  const action = R.recordStatus({ ref: "A", expiresOn: "2026-07-05" }, "lgu", s, TODAY); // 20 days
  assert.equal(action.step, "action");

  const urgent = R.recordStatus({ ref: "A", expiresOn: "2026-06-19" }, "lgu", s, TODAY); // 4 days
  assert.equal(urgent.step, "urgent");
  assert.match(urgent.detail, /4 days left/);

  const clear = R.recordStatus({ ref: "A", expiresOn: "2027-01-01" }, "lgu", s, TODAY);
  assert.equal(clear.code, "current");
  assert.equal(clear.step, null);
});

test("a card expiring today is valid through the day printed on it, and says so", () => {
  const st = R.recordStatus({ ref: "A", expiresOn: TODAY }, "lgu", settings(), TODAY);
  assert.equal(st.code, "expiring");
  assert.equal(st.days, 0);
  assert.equal(st.valid, true);
  assert.match(st.detail, /Expires today/);
  assert.match(st.detail, /confirm that with the issuing office/i);
});

test("a certificate with no expiry captured reads 'No expiry recorded', not valid", () => {
  const st = R.recordStatus({ ref: "FOSTAC-7", issuedOn: "2026-01-02", expiresOn: "" }, "fostac", settings(), TODAY);
  assert.equal(st.code, "no-expiry");
  assert.equal(st.valid, false);
  assert.match(st.label, /No expiry recorded/);
  assert.match(st.detail, /not the same as valid/i);
  assert.equal(st.days, null);
});

test("an unreadable date is reported, never treated as blank", () => {
  const st = R.recordStatus({ ref: "X", expiresOn: "31-12-2026" }, "lgu", settings(), TODAY);
  assert.equal(st.code, "bad-date");
  assert.equal(st.valid, false);
  assert.match(st.detail, /not a date in YYYY-MM-DD form/);
});

/* ------------------------------------------------- every status names its basis ----- */

test("every status names what it rests on, and whether that is confirmed", () => {
  const s = settings();
  const cases = [
    R.recordStatus(undefined, "lgu", s, TODAY),
    R.recordStatus({ ref: "A", expiresOn: "2026-05-01" }, "lgu", s, TODAY),
    R.recordStatus({ ref: "A", expiresOn: "2026-07-01" }, "lgu", s, TODAY),
    R.recordStatus({ ref: "A", expiresOn: "2027-07-01" }, "lgu", s, TODAY),
    R.recordStatus({ ref: "A", issuedOn: "2026-01-01" }, "lgu", s, TODAY)
  ];
  for (const st of cases) {
    assert.ok(st.basis.length > 0, st.code + " must state its basis");
    for (const b of st.basis) {
      assert.equal(typeof b.what, "string");
      assert.ok(b.what.length > 10);
      assert.equal(typeof b.confirmed, "boolean", st.code + " basis must say whether it is confirmed");
    }
  }
});

test("the reminder ladder is disclosed as this tool's own, not a regulator's deadline", () => {
  const st = R.recordStatus({ ref: "A", expiresOn: "2026-07-05" }, "lgu", settings(), TODAY);
  const own = st.basis.filter((b) => b.own);
  assert.equal(own.length, 1);
  assert.match(own[0].what, /this tool's own reminder ladder/i);
});

/* ----------------------------------------- fitness review period is a parameter ----- */

test("an unconfirmed review period derives nothing; a confirmed one derives a review date", () => {
  const unconfirmed = settings();
  unconfirmed.figures.fitnessMonths = { value: 12, verified: false, source: "", effectiveDate: "" };
  const a = R.recordStatus({ ref: "MF", issuedOn: "2025-01-10" }, "fitness", unconfirmed, TODAY);
  assert.equal(a.code, "no-expiry", "an unconfirmed period must not manufacture an expiry");
  assert.ok(a.basis.some((b) => b.confirmed === false && /not confirmed/i.test(b.what)));

  const confirmed = settings();
  confirmed.figures.fitnessMonths = { value: 12, verified: true, source: "Schedule 4 as read on 2026-06-01", effectiveDate: "2011-08-05" };
  const b = R.recordStatus({ ref: "MF", issuedOn: "2025-01-10" }, "fitness", confirmed, TODAY);
  assert.equal(b.code, "expired", "exam 2025-01-10 + 12 months was due 2026-01-10");
  assert.equal(b.derived, true);
  assert.match(b.detail, /Review was due 156 days ago/);
});

/* --------------------------------------------------------- the supervisor ratio ----- */

test("required supervisors = ceil(handlers / ratio) — exactly at the ratio", () => {
  const people = Array.from({ length: 25 }, (_, i) => person("h" + i));
  const sum = R.ratioSummary(people, settings(), TODAY);
  assert.equal(sum.handlers, 25);
  assert.equal(sum.required, 1);
});

test("one handler over the ratio needs a second supervisor", () => {
  const people = Array.from({ length: 26 }, (_, i) => person("h" + i));
  assert.equal(R.ratioSummary(people, settings(), TODAY).required, 2);
  assert.equal(R.ratioSummary(Array.from({ length: 50 }, (_, i) => person("h" + i)), settings(), TODAY).required, 2);
  assert.equal(R.ratioSummary(Array.from({ length: 51 }, (_, i) => person("h" + i)), settings(), TODAY).required, 3);
  assert.equal(R.ratioSummary([person("a")], settings(), TODAY).required, 1);
});

test("zero handlers requires zero supervisors, and the roster is not called clean", () => {
  const sum = R.ratioSummary([], settings(), TODAY);
  assert.equal(sum.handlers, 0);
  assert.equal(sum.required, 0);
  assert.equal(sum.shortfall, 0);
  assert.equal(sum.meets, true);
  assert.equal(R.summarise([], settings(), TODAY).status, "empty", "an empty roster is not a pass");
});

test("the ratio is a parameter, not a constant", () => {
  const people = Array.from({ length: 30 }, (_, i) => person("h" + i));
  const s10 = settings(); s10.figures.ratio = { value: 10, verified: true, source: "x", effectiveDate: "" };
  assert.equal(R.ratioSummary(people, s10, TODAY).required, 3);
  const s40 = settings(); s40.figures.ratio = { value: 40, verified: true, source: "x", effectiveDate: "" };
  assert.equal(R.ratioSummary(people, s40, TODAY).required, 1);
});

test("with no ratio entered, nothing is computed — it never falls back to zero required", () => {
  const s = settings();
  s.figures.ratio = { value: null, verified: false, source: "", effectiveDate: "" };
  const sum = R.ratioSummary(Array.from({ length: 30 }, (_, i) => person("h" + i)), s, TODAY);
  assert.equal(sum.required, null);
  assert.equal(sum.meets, null);
  assert.match(sum.reason, /NOT worked out/);
  const overall = R.summarise([person("a", { records: { fitness: goodFitness() } })], s, TODAY);
  assert.equal(overall.status, "blocked");
  assert.ok(overall.blockers.some((b) => /not worked out/i.test(b)));
});

test("a nonsense ratio (zero, negative, fractional) is refused, not used", () => {
  for (const bad of [0, -5, 2.5, "abc", ""]) {
    const s = settings();
    s.figures.ratio = { value: bad, verified: true, source: "x", effectiveDate: "" };
    assert.equal(R.ratioSummary([person("a")], s, TODAY).required, null, "ratio " + bad + " must not compute");
  }
});

test("a trained supervisor whose own FoSTaC certificate has expired stops counting", () => {
  const s = settings();
  const people = Array.from({ length: 25 }, (_, i) => person("h" + i));
  people.push(person("sup", { supervisor: true, records: { fostac: { ref: "F-1", issuedOn: "2022-01-01", expiresOn: "2026-05-01" } } }));

  const sum = R.ratioSummary(people, s, TODAY);
  assert.equal(sum.handlers, 26, "the supervisor also handles food here");
  assert.equal(sum.required, 2);
  assert.equal(sum.supervisorsMarked, 1);
  assert.equal(sum.trained, 0, "an expired certificate does not count towards the ratio");
  assert.equal(sum.shortfall, 2);
  assert.equal(sum.meets, false);
  assert.equal(sum.lapsed.length, 1);
  assert.equal(sum.lapsed[0].code, "expired");
});

test("a supervisor with no FoSTaC certificate recorded also does not count", () => {
  const people = [person("a"), person("sup", { supervisor: true })];
  const sum = R.ratioSummary(people, settings(), TODAY);
  assert.equal(sum.trained, 0);
  assert.equal(sum.lapsed[0].code, "not-recorded");
  assert.equal(sum.meets, false);
});

test("a supervisor whose certificate has no expiry recorded does not count either", () => {
  const people = [person("sup", { supervisor: true, records: { fostac: { ref: "F", issuedOn: "2026-01-01" } } })];
  const sum = R.ratioSummary(people, settings(), TODAY);
  assert.equal(sum.trained, 0);
  assert.equal(sum.lapsed[0].code, "no-expiry");
});

test("a supervisor inside the reminder window still counts — the card has not lapsed", () => {
  const people = [person("sup", { supervisor: true, records: { fostac: { ref: "F", expiresOn: "2026-07-01" } } })];
  const sum = R.ratioSummary(people, settings(), TODAY);
  assert.equal(sum.trained, 1);
  assert.equal(sum.meets, true);
});

test("a supervisor who does not handle food is not counted as a handler", () => {
  const people = [person("sup", { supervisor: true, handlesFood: false, records: { fostac: goodFostac() } })];
  const sum = R.ratioSummary(people, settings(), TODAY);
  assert.equal(sum.handlers, 0);
  assert.equal(sum.trained, 1);
});

test("the ratio check is not run when FoSTaC is switched off for the business", () => {
  const s = settings();
  s.required.fostac = false;
  const sum = R.ratioSummary(Array.from({ length: 30 }, (_, i) => person("h" + i)), s, TODAY);
  assert.equal(sum.active, false);
  assert.equal(sum.required, null);
  assert.match(sum.reason, /switched off/);
});

/* ------------------------------------------------------------- the summary ---------- */

test("a summary never reads clean while any handler is unrecorded", () => {
  const s = settings();
  const people = [
    person("a", { records: { fitness: goodFitness() } }),
    person("b"), // nothing recorded
    person("sup", { supervisor: true, records: { fitness: goodFitness(), fostac: goodFostac() } })
  ];
  const sum = R.summarise(people, s, TODAY);
  assert.equal(sum.status, "blocked");
  assert.equal(sum.counts["not-recorded"], 1);
  assert.equal(sum.peopleUnrecorded, 1);
  assert.ok(sum.blockers.some((b) => /not recorded is not fit to work/i.test(b)));
  assert.doesNotMatch(sum.headline, /clear|compliant|in order\b.*✓/i);
});

test("not-recorded, expired and no-expiry are counted separately", () => {
  const s = settings();
  s.required.lgu = true;
  const people = [
    person("a", { records: { fitness: goodFitness(), lgu: { ref: "1", expiresOn: "2026-01-01" } } }),       // expired
    person("b", { records: { fitness: goodFitness(), lgu: { ref: "2", issuedOn: "2026-01-01" } } }),        // no expiry
    person("c", { records: { fitness: goodFitness() } })                                                    // lgu not recorded
  ];
  const sum = R.summarise(people, s, TODAY);
  assert.equal(sum.counts.expired, 1);
  assert.equal(sum.counts["no-expiry"], 1);
  assert.equal(sum.counts["not-recorded"], 1);
  assert.equal(sum.counts.current, 3);
  assert.equal(sum.blockers.length, 4, "three record problems plus the missing supervisor");
});

test("with no record kind switched on, the summary says so instead of reading clean", () => {
  const s = settings();
  Object.keys(s.required).forEach((k) => { s.required[k] = false; });
  const sum = R.summarise([person("a")], s, TODAY);
  assert.equal(sum.status, "blocked");
  assert.ok(sum.blockers.some((b) => /checking nothing at all/i.test(b)));
});

test("a clean roster on an UNCONFIRMED ratio is stamped DRAFT, not clear", () => {
  const s = P.defaults("IN"); // ratio pre-filled at 25 but unconfirmed
  const people = [person("sup", { supervisor: true, records: { fitness: goodFitness(), fostac: goodFostac() } })];
  const sum = R.summarise(people, s, TODAY);
  assert.equal(sum.ratio.ratioConfirmed, false);
  assert.equal(sum.ratio.meets, true);
  assert.equal(sum.blockers.length, 0);
  assert.equal(sum.status, "draft");
  assert.match(sum.headline, /^DRAFT/);
  assert.equal(sum.unconfirmed.length, 1);
  assert.equal(sum.unconfirmed[0].id, "ratio");
});

test("only a confirmed figure lets the summary read clear", () => {
  const s = settings();
  const people = [person("sup", { supervisor: true, records: { fitness: goodFitness(), fostac: goodFostac() } })];
  const sum = R.summarise(people, s, TODAY);
  assert.equal(sum.status, "clear");
  assert.equal(sum.unconfirmed.length, 0);
  assert.match(sum.headline, /on the figures you have confirmed/);
});

test("a record inside the reminder window puts the summary on watch, not clear", () => {
  const s = settings();
  const people = [person("sup", { supervisor: true, records: { fitness: { ref: "MF", expiresOn: "2026-07-10" }, fostac: goodFostac() } })];
  const sum = R.summarise(people, s, TODAY);
  assert.equal(sum.status, "watch");
  assert.equal(sum.counts.expiring, 1);
});

/* ---------------------------------------------------------- roster review gap ------- */

test("a handler hired after the last roster review is flagged", () => {
  const s = settings();
  s.lastReview = "2026-05-01";
  const people = [
    person("old", { hiredOn: "2026-01-02" }),
    person("new", { hiredOn: "2026-06-01" }),
    person("undated", { hiredOn: "" })
  ];
  const gap = R.reviewGap(people, s);
  assert.equal(gap.recorded, true);
  assert.deepEqual(gap.since.map((p) => p.id), ["new"]);
  assert.deepEqual(gap.undated.map((p) => p.id), ["undated"]);
});

test("hired exactly on the review date counts as reviewed; one day later does not", () => {
  const s = settings();
  s.lastReview = "2026-05-01";
  assert.equal(R.reviewGap([person("x", { hiredOn: "2026-05-01" })], s).since.length, 0);
  assert.equal(R.reviewGap([person("x", { hiredOn: "2026-05-02" })], s).since.length, 1);
});

test("with no review ever recorded, everyone counts as not yet reviewed", () => {
  const gap = R.reviewGap([person("a"), person("b")], settings());
  assert.equal(gap.recorded, false);
  assert.equal(gap.since.length, 2);
});

/* ------------------------------------------------------------ reminder queue -------- */

test("the reminder queue puts the most overdue first, then the soonest", () => {
  const s = settings();
  s.required.lgu = true;
  const people = [
    person("a", { name: "A", records: { fitness: goodFitness(), lgu: { ref: "1", expiresOn: "2026-07-10" } } }), // 25 days
    person("b", { name: "B", records: { fitness: { ref: "2", expiresOn: "2026-03-01" }, lgu: { ref: "3", expiresOn: "2026-06-20" } } })
  ];
  const q = R.reminderQueue(people, s, TODAY);
  assert.deepEqual(q.map((x) => x.status.days), [-106, 5, 25]);
  assert.equal(q[0].status.code, "expired");
});

/* ---------------------------------------------------------------- the board --------- */

test("board rows carry a status per person and never invent a name or role", () => {
  const s = settings();
  const rows = R.boardRows([person("a", { name: "", handlesFood: false, supervisor: false })], s, TODAY);
  assert.equal(rows[0].name, "(no name entered)");
  assert.equal(rows[0].role, "(role not set)");
  assert.equal(rows[0].statuses.length, 0, "a person who neither handles food nor supervises has no required record");
});

test("the printed board discloses that its layout is this tool's own", () => {
  assert.equal(P.BOARD.ownLayout, true);
  assert.match(P.BOARD.disclosure, /this tool's own working layout/i);
  assert.match(P.BOARD.disclosure, /LAYOUT NOT PRESCRIBED/);
});

/* ------------------------------------------------------------------ params ---------- */

test("the shipped figures are unconfirmed and the fitness period ships blank", () => {
  const d = P.defaults("BOTH");
  assert.equal(d.figures.ratio.verified, false);
  assert.equal(d.figures.fitnessMonths.value, null, "no review period is asserted from recall");
  assert.equal(d.figures.fitnessMonths.verified, false);
  for (const f of P.FIGURES) {
    assert.equal(f.verified, false);
    assert.equal(f.source, "");
    assert.ok(f.lookFor.length > 40, f.id + " must say what to look for");
  }
});

test("market presets only re-tick which records are required", () => {
  assert.deepEqual(Object.keys(P.defaults("IN").required).filter((k) => P.defaults("IN").required[k]).sort(), ["fitness", "fostac"]);
  assert.deepEqual(Object.keys(P.defaults("PH").required).filter((k) => P.defaults("PH").required[k]).sort(), ["lgu"]);
  assert.deepEqual(Object.keys(P.defaults("BOTH").required).filter((k) => P.defaults("BOTH").required[k]).sort(), ["fitness", "fostac", "lgu"]);
});

test("no record kind claims a validity period, fee or penalty of its own", () => {
  for (const k of P.KINDS) {
    assert.ok(k.source.length > 30, k.id + " must name its source");
    assert.ok(k.sourceNote.length > 30, k.id + " must say what it does not assert");
    assert.equal(k.validityMonths, undefined, k.id + " must not ship a validity period");
    assert.equal(k.fee, undefined, k.id + " must not ship a fee");
  }
  assert.equal(P.kindById("inoculation").requiredByDefault, false);
  assert.match(P.kindById("inoculation").sourceNote, /ships NO immunisation schedule/);
});

test("the reminder ladder is editable and the engine honours edited days", () => {
  const s = settings();
  s.reminders = [{ id: "notice", days: 5 }, { id: "action", days: 3 }, { id: "urgent", days: 1 }];
  const st = R.recordStatus({ ref: "A", expiresOn: "2026-07-01" }, "lgu", s, TODAY); // 16 days
  assert.equal(st.code, "current", "16 days is outside a 5-day widest window");
  const near = R.recordStatus({ ref: "A", expiresOn: "2026-06-18" }, "lgu", s, TODAY); // 3 days
  assert.equal(near.step, "action");
});
