/* food-handler-health-card-fostac — the engine. Pure functions: no DOM, no storage, no network.
 *
 * What it decides, and what it refuses to decide:
 *   - It derives dates and counts: days to expiry, required supervisors = ceil(handlers ÷ ratio).
 *   - It never states a statutory figure. Every figure it compares against comes from params.js,
 *     carries its own source and effective date, and is reported as unconfirmed until an operator
 *     says otherwise. A summary that rests on an unconfirmed figure is stamped DRAFT.
 *   - It never reports a missing record as a pass. "Not recorded", "no expiry recorded" and
 *     "expired" are three distinct states and every one of them blocks a clean summary.
 *
 * Health data: this engine only ever sees a date, a reference string and an expiry. It has no
 * field for a diagnosis, a test result or a condition, by design — see params.NOT_STORED.
 *
 * Loaded as a browser global (window.Roster) and as a CommonJS module for node --test.
 */
(function (root, Params) {
  "use strict";

  /* ------------------------------------------------------------------------ dates ----
     Dates are plain YYYY-MM-DD and are compared in UTC, so a user in IST or PHT never sees
     a card slide a day either way. Anything that is not a real calendar date is an error,
     reported loudly — never silently treated as blank. */

  function parseDate(s) {
    var t = String(s == null ? "" : s).trim();
    if (t === "") return { ms: null, empty: true, error: null };
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!m) return { ms: null, empty: false, error: "“" + t + "” is not a date in YYYY-MM-DD form." };
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var ms = Date.UTC(y, mo - 1, d);
    var back = new Date(ms);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
      return { ms: null, empty: false, error: "“" + t + "” is not a real calendar date." };
    }
    return { ms: ms, empty: false, error: null };
  }

  var DAY = 86400000;

  /* Whole days from `fromISO` to `toISO`. Negative means toISO is already past. */
  function daysBetween(fromISO, toISO) {
    var a = parseDate(fromISO), b = parseDate(toISO);
    if (a.ms == null || b.ms == null) return null;
    return Math.round((b.ms - a.ms) / DAY);
  }

  function toISO(ms) {
    var d = new Date(ms);
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate());
  }

  /* Calendar months, clamping the day of month: 2026-01-31 + 1 month = 2026-02-28. */
  function addMonths(iso, months) {
    var p = parseDate(iso);
    if (p.ms == null || !isFinite(months)) return null;
    var d = new Date(p.ms);
    var y = d.getUTCFullYear(), mo = d.getUTCMonth() + months, day = d.getUTCDate();
    var last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    return toISO(Date.UTC(y, mo, Math.min(day, last)));
  }

  function plural(n, one, many) { return n + " " + (Math.abs(n) === 1 ? one : many); }

  /* ------------------------------------------------------------------- settings ------
     Read helpers that never throw on a half-built or hand-edited settings object. */

  function figure(settings, id) {
    var f = (settings && settings.figures && settings.figures[id]) || {};
    var raw = f.value;
    var n = (raw === "" || raw == null) ? null : Number(raw);
    if (n != null && (!isFinite(n) || Math.floor(n) !== n || n < 1)) n = null;
    return {
      id: id,
      value: n,
      set: n != null,
      verified: !!f.verified && !!String(f.source || "").trim(),
      source: String(f.source || "").trim(),
      effectiveDate: String(f.effectiveDate || "").trim()
    };
  }

  function requiredKinds(settings) {
    var req = (settings && settings.required) || {};
    return Params.KINDS.filter(function (k) { return !!req[k.id]; });
  }

  function reminderSteps(settings) {
    var raw = (settings && settings.reminders) || Params.REMINDERS.steps;
    var byId = {};
    Params.REMINDERS.steps.forEach(function (s) { byId[s.id] = s; });
    var out = [];
    raw.forEach(function (s) {
      var base = byId[s.id];
      var days = Number(s.days);
      if (!base || !isFinite(days) || days < 0) return;
      out.push({ id: s.id, label: base.label, tone: base.tone, days: Math.floor(days) });
    });
    /* Widest window first, so the tightest matching step wins when they are read in order. */
    out.sort(function (a, b) { return b.days - a.days; });
    return out;
  }

  /* --------------------------------------------------------------- record status -----
     Five states, kept distinct on purpose:
       not-recorded  nothing captured at all                     (NOT "fit to work")
       bad-date      a date that will not parse                  (never silently blank)
       no-expiry     captured, but no expiry date on it          (NOT "valid")
       expired       past its expiry date                        (days ELAPSED, never "0 left")
       expiring      inside this tool's reminder ladder
       current       beyond the widest reminder window
     Every status names what it rests on, and whether that is confirmed. */

  var TONE = {
    "not-recorded": "bad", "bad-date": "bad", "no-expiry": "warn",
    expired: "bad", expiring: "warn", current: "ok"
  };

  function emptyRecord(rec) {
    if (!rec) return true;
    return !String(rec.ref || "").trim() && !String(rec.issuedOn || "").trim() &&
      !String(rec.expiresOn || "").trim();
  }

  function recordStatus(rec, kindId, settings, today) {
    var kind = Params.kindById(kindId);
    var st = {
      kind: kindId,
      kindLabel: kind ? kind.label : kindId,
      code: "not-recorded",
      label: "No record",
      detail: "",
      days: null,
      step: null,
      tone: "bad",
      valid: false,
      expiresOn: "",
      derived: false,
      basis: []
    };

    if (emptyRecord(rec)) {
      st.detail = "Nothing recorded for this worker. Not recorded is not the same as fit to work.";
      st.basis.push({ what: "No card, certificate or examination date has been entered.", confirmed: true });
      return st;
    }

    var issued = parseDate(rec.issuedOn);
    var expiry = parseDate(rec.expiresOn);
    if (issued.error || expiry.error) {
      st.code = "bad-date";
      st.label = "Date will not read";
      st.detail = issued.error || expiry.error;
      st.basis.push({ what: "A date on this record could not be read, so no status was worked out.", confirmed: true });
      return st;
    }

    var useExpiry = rec.expiresOn ? String(rec.expiresOn).trim() : null;

    /* A medical-fitness record with no expiry printed on it can still have a review date
       DERIVED from the examination date — but only from a confirmed review period, and the
       derivation is labelled wherever the status is shown. */
    if (!useExpiry && kindId === "fitness" && !issued.empty) {
      var months = figure(settings, "fitnessMonths");
      if (months.set && months.verified) {
        useExpiry = addMonths(rec.issuedOn, months.value);
        st.derived = true;
        st.basis.push({
          what: "Review due = examination date + " + plural(months.value, "month", "months") +
            " (no expiry is printed on this record).",
          confirmed: true,
          source: months.source, effectiveDate: months.effectiveDate
        });
      } else if (months.set && !months.verified) {
        st.basis.push({
          what: "A review period of " + plural(months.value, "month", "months") +
            " is entered but not confirmed, so no review date was derived from the examination date.",
          confirmed: false
        });
      }
    }

    if (!useExpiry) {
      st.code = "no-expiry";
      st.label = "No expiry recorded";
      st.tone = TONE["no-expiry"];
      st.detail = issued.empty
        ? "A reference is held but no date at all. No expiry recorded is not the same as valid."
        : "Examined " + rec.issuedOn + ", but no expiry date was captured. No expiry recorded is not the same as valid.";
      st.basis.push({
        what: "No expiry date was entered for this record, so none was checked.",
        confirmed: true
      });
      return st;
    }

    st.expiresOn = useExpiry;
    var days = daysBetween(today, useExpiry);
    if (days == null) {
      st.code = "bad-date";
      st.label = "Date will not read";
      st.detail = "Today's date or the expiry date could not be read, so no status was worked out.";
      return st;
    }
    st.days = days;
    st.basis.push({
      what: st.derived
        ? "Derived review date " + useExpiry + ", compared with " + today + "."
        : "The expiry date recorded from the document: " + useExpiry + ", compared with " + today + ".",
      confirmed: true
    });

    if (days < 0) {
      st.code = "expired";
      st.label = "Expired";
      st.tone = TONE.expired;
      st.detail = (st.derived ? "Review was due " : "Expired ") + plural(-days, "day", "days") + " ago, on " + useExpiry + ".";
      return st;
    }

    var steps = reminderSteps(settings), hit = null;
    for (var i = 0; i < steps.length; i++) if (days <= steps[i].days) hit = steps[i];

    st.valid = true;
    if (hit) {
      st.code = "expiring";
      st.label = hit.label;
      st.tone = hit.tone;
      st.step = hit.id;
      st.detail = days === 0
        ? (st.derived ? "Review due today" : "Expires today") + " (" + useExpiry +
          "). This tool treats a card as valid through the day printed on it — confirm that with the issuing office."
        : plural(days, "day", "days") + " left — " + (st.derived ? "review due " : "expires ") + useExpiry + ".";
      st.basis.push({
        what: "Reminder step “" + hit.label + "” at " + plural(hit.days, "day", "days") +
          " before expiry — this tool's own reminder ladder, not a deadline set by any regulator.",
        confirmed: true, own: true
      });
    } else {
      st.code = "current";
      st.label = "Current";
      st.tone = TONE.current;
      st.detail = plural(days, "day", "days") + " left — " + (st.derived ? "review due " : "expires ") + useExpiry + ".";
    }
    return st;
  }

  /* ---------------------------------------------------------------- one person -------
     Statuses for every record kind that is switched on and in scope for this person. */

  function personStatuses(person, settings, today) {
    var out = [];
    requiredKinds(settings).forEach(function (kind) {
      if (kind.scope === "supervisor" && !(person && person.supervisor)) return;
      if (kind.scope === "all" && !(person && person.handlesFood)) return;
      out.push(recordStatus((person.records || {})[kind.id], kind.id, settings, today));
    });
    return out;
  }

  function worstOf(statuses) {
    var order = ["not-recorded", "bad-date", "expired", "no-expiry", "expiring", "current"];
    var best = null;
    statuses.forEach(function (s) {
      if (best == null || order.indexOf(s.code) < order.indexOf(best.code)) best = s;
    });
    return best;
  }

  /* --------------------------------------------------------------- supervisor ratio --
     The one genuinely derivable thing here: required = ceil(handlers ÷ ratio).

     A supervisor counts towards the ratio only while their OWN FoSTaC certificate is
     current or inside the reminder window. Expired, undated or unrecorded — they stop
     counting, and the shortfall rises. That is the defect this check exists to catch.

     A person who both supervises and handles food counts in BOTH the handler count and the
     trained count; untick "handles food" for a supervisor who does not. */

  function ratioSummary(people, settings, today) {
    people = people || [];
    var fig = figure(settings, "ratio");
    var active = !!((settings && settings.required) || {}).fostac;
    var handlers = 0, marked = 0, trained = 0, lapsed = [];

    people.forEach(function (p) {
      if (p.handlesFood) handlers++;
      if (!p.supervisor) return;
      marked++;
      var st = recordStatus((p.records || {})[Params.kindById("fostac").id], "fostac", settings, today);
      if (st.code === "current" || st.code === "expiring") trained++;
      else lapsed.push({ id: p.id, name: p.name, code: st.code, label: st.label, detail: st.detail });
    });

    var s = {
      active: active,
      handlers: handlers,
      supervisorsMarked: marked,
      trained: trained,
      lapsed: lapsed,
      ratio: fig.value,
      ratioSet: fig.set,
      ratioConfirmed: fig.verified,
      ratioSource: fig.source,
      ratioEffective: fig.effectiveDate,
      required: null,
      shortfall: null,
      meets: null,
      reason: "",
      basis: []
    };

    if (!active) {
      s.reason = "The FoSTaC supervisor certificate is switched off for this business, so no ratio is being checked.";
      return s;
    }
    if (!fig.set) {
      s.reason = "No handlers-per-supervisor figure has been entered, so the number of supervisors required was NOT worked out.";
      s.basis.push({ what: s.reason, confirmed: false });
      return s;
    }

    s.required = handlers === 0 ? 0 : Math.ceil(handlers / fig.value);
    s.shortfall = Math.max(0, s.required - trained);
    s.meets = s.shortfall === 0;
    s.basis.push({
      what: "Required supervisors = " + handlers + " food " + (handlers === 1 ? "handler" : "handlers") +
        " ÷ " + fig.value + " per supervisor, rounded up = " + s.required + ".",
      confirmed: fig.verified,
      source: fig.source, effectiveDate: fig.effectiveDate
    });
    if (!fig.verified) {
      s.basis.push({
        what: "The figure of " + fig.value + " handlers per supervisor is NOT confirmed against a source, " +
          "so this count is a draft, not a determination.",
        confirmed: false
      });
    }
    if (lapsed.length) {
      s.basis.push({
        what: plural(lapsed.length, "marked supervisor is", "marked supervisors are") +
          " not counted towards the ratio because their own FoSTaC certificate is not current.",
        confirmed: true
      });
    }
    return s;
  }

  /* ------------------------------------------------------------------- summary -------
     A compliance summary may never read clean while anything is unrecorded, expired,
     undated or unreadable, nor while a figure it rests on is unconfirmed. */

  function summarise(people, settings, today) {
    people = people || [];
    var kinds = requiredKinds(settings);
    var counts = { current: 0, expiring: 0, expired: 0, "no-expiry": 0, "not-recorded": 0, "bad-date": 0 };
    var rows = [], unconfirmed = [], peopleUnrecorded = 0;

    people.forEach(function (p) {
      var sts = personStatuses(p, settings, today);
      sts.forEach(function (s) { counts[s.code]++; });
      var anyMissing = sts.some(function (s) { return s.code === "not-recorded"; });
      if (anyMissing) peopleUnrecorded++;
      rows.push({ person: p, statuses: sts, worst: worstOf(sts) });
    });

    var ratio = ratioSummary(people, settings, today);
    var review = reviewGap(people, settings);

    if (ratio.active && ratio.ratioSet && !ratio.ratioConfirmed) {
      unconfirmed.push({ id: "ratio", label: "Handlers per trained supervisor (" + ratio.ratio + ")" });
    }
    var fm = figure(settings, "fitnessMonths");
    var usedFitnessMonths = rows.some(function (r) {
      return r.statuses.some(function (s) { return s.kind === "fitness" && s.derived; });
    });
    if (usedFitnessMonths && !fm.verified) {
      unconfirmed.push({ id: "fitnessMonths", label: "Medical-fitness review period (" + fm.value + " months)" });
    }

    var blockers = [];
    if (!kinds.length) {
      blockers.push("No record kind is switched on, so this tool is checking nothing at all.");
    }
    if (counts["not-recorded"]) {
      blockers.push(plural(counts["not-recorded"], "required record is", "required records are") +
        " not recorded, across " + plural(peopleUnrecorded, "worker", "workers") +
        ". Not recorded is not fit to work.");
    }
    if (counts["bad-date"]) {
      blockers.push(plural(counts["bad-date"], "record has", "records have") +
        " a date this tool could not read, so " + (counts["bad-date"] === 1 ? "it was" : "they were") + " not checked.");
    }
    if (counts.expired) {
      blockers.push(plural(counts.expired, "record has", "records have") + " expired.");
    }
    if (counts["no-expiry"]) {
      blockers.push(plural(counts["no-expiry"], "record has", "records have") +
        " no expiry date recorded, so " + (counts["no-expiry"] === 1 ? "it is" : "they are") + " not reported as valid.");
    }
    if (ratio.active && ratio.required == null) {
      blockers.push("The number of trained supervisors required was not worked out: " + ratio.reason);
    } else if (ratio.active && ratio.shortfall > 0) {
      blockers.push("Short of " + plural(ratio.shortfall, "trained supervisor", "trained supervisors") +
        " with a current FoSTaC certificate: " + ratio.required + " required for " + ratio.handlers +
        " food " + (ratio.handlers === 1 ? "handler" : "handlers") + ", " + ratio.trained + " counted.");
    }

    var s = {
      today: today,
      people: people.length,
      handlers: ratio.handlers,
      kinds: kinds.map(function (k) { return k.id; }),
      counts: counts,
      peopleUnrecorded: peopleUnrecorded,
      rows: rows,
      ratio: ratio,
      review: review,
      unconfirmed: unconfirmed,
      blockers: blockers,
      status: "clear",
      headline: ""
    };

    if (!people.length) {
      s.status = "empty";
      s.headline = "No food handlers on the roster — this tool is not checking anything yet.";
      return s;
    }
    if (blockers.length) {
      s.status = "blocked";
      s.headline = plural(blockers.length, "thing needs", "things need") + " attention before this roster is in order.";
      return s;
    }
    if (counts.expiring) {
      s.status = "watch";
      s.headline = plural(counts.expiring, "record is", "records are") + " inside the renewal reminder window.";
      if (unconfirmed.length) s.headline += " Figures behind this summary are unconfirmed.";
      return s;
    }
    if (unconfirmed.length) {
      s.status = "draft";
      s.headline = "DRAFT — nothing is unrecorded, expired or close to expiry, but " +
        plural(unconfirmed.length, "figure this rests on is", "figures this rests on are") +
        " not confirmed against a source.";
      return s;
    }
    s.status = "clear";
    s.headline = "Every required record on the roster is recorded and current, and the supervisor " +
      "ratio is met, on the figures you have confirmed.";
    return s;
  }

  /* People taken on since the last roster review, and whether a review was recorded at all. */
  function reviewGap(people, settings) {
    var last = String((settings && settings.lastReview) || "").trim();
    var p = parseDate(last);
    var out = { lastReview: last, recorded: !p.empty && !p.error, error: p.error, since: [], undated: [] };
    (people || []).forEach(function (person) {
      var h = parseDate(person.hiredOn);
      if (h.empty || h.error) { out.undated.push({ id: person.id, name: person.name }); return; }
      if (!out.recorded || h.ms > p.ms) out.since.push({ id: person.id, name: person.name, hiredOn: person.hiredOn });
    });
    return out;
  }

  /* ------------------------------------------------------------- reminder queue ------
     Everything inside a reminder window or already past it, soonest first, so the operator
     has one list to work from. Expired items sort first (most negative days). */

  function reminderQueue(people, settings, today) {
    var out = [];
    (people || []).forEach(function (p) {
      personStatuses(p, settings, today).forEach(function (st) {
        if (st.code !== "expiring" && st.code !== "expired") return;
        out.push({ id: p.id, name: p.name, status: st });
      });
    });
    out.sort(function (a, b) { return a.status.days - b.status.days; });
    return out;
  }

  /* --------------------------------------------------------------- printed board -----
     Rows for the compliance board. The board's SHAPE lives in params.BOARD and nowhere
     else; it is this tool's own working layout, not a prescribed form. */

  function boardRows(people, settings, today) {
    return (people || []).map(function (p, i) {
      var sts = personStatuses(p, settings, today);
      return {
        n: i + 1,
        id: p.id,
        records: p.records || {},
        name: String(p.name || "").trim() || "(no name entered)",
        role: [p.handlesFood ? "Food handler" : "", p.supervisor ? "Food Safety Supervisor" : ""]
          .filter(Boolean).join(" · ") || "(role not set)",
        statuses: sts,
        worst: worstOf(sts)
      };
    });
  }

  var api = {
    parseDate: parseDate, daysBetween: daysBetween, addMonths: addMonths, toISO: toISO,
    figure: figure, requiredKinds: requiredKinds, reminderSteps: reminderSteps,
    recordStatus: recordStatus, personStatuses: personStatuses, worstOf: worstOf,
    ratioSummary: ratioSummary, summarise: summarise, reviewGap: reviewGap,
    reminderQueue: reminderQueue, boardRows: boardRows
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Roster = api;
})(
  typeof self !== "undefined" ? self : this,
  (typeof module === "object" && module.exports) ? require("./params.js") : (typeof self !== "undefined" ? self.Params : null)
);
