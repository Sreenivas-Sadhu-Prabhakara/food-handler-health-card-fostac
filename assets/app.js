/* food-handler-health-card-fostac — the browser wiring. All logic lives in roster.js;
 * all figures live in params.js. This file only moves values between the DOM, localStorage
 * and those two. No network calls — the page's CSP blocks them outright (connect-src 'none').
 *
 * The store holds names and card references: health data about named people. It never leaves
 * this browser profile, and nothing here reads or writes anything but localStorage.
 */
(function () {
  "use strict";

  var P = window.Params, R = window.Roster;
  var KEY = "fhhc-roster-v1";
  var S = null;        /* { settings, people[] } */
  var saveFailed = false;

  /* ------------------------------------------------------------------ store -------- */

  function blank() { return { settings: P.defaults("BOTH"), people: [] }; }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      var o = JSON.parse(raw);
      if (!o || typeof o !== "object" || !Array.isArray(o.people)) return blank();
      var base = blank();
      o.settings = Object.assign(base.settings, o.settings || {});
      o.settings.required = Object.assign(base.settings.required, o.settings.required || {});
      o.settings.figures = Object.assign(base.settings.figures, o.settings.figures || {});
      o.people = o.people.map(function (p) {
        return {
          id: String(p.id || rid()), name: String(p.name || ""), hiredOn: String(p.hiredOn || ""),
          handlesFood: !!p.handlesFood, supervisor: !!p.supervisor,
          records: (p.records && typeof p.records === "object") ? p.records : {}
        };
      });
      return o;
    } catch (e) {
      return blank(); /* a corrupt store must not take the page down with it */
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; }
    catch (e) { saveFailed = true; } /* private mode / quota: keep working, warn loudly */
  }

  function rid() { return "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function today() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  /* ------------------------------------------------------------------ helpers ----- */

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function set(id, v) { var n = el(id); if (n) n.textContent = v; }
  function personById(id) {
    for (var i = 0; i < S.people.length; i++) if (S.people[i].id === id) return S.people[i];
    return null;
  }
  function basisList(basis) {
    if (!basis || !basis.length) return "";
    return '<ul class="basis">' + basis.map(function (b) {
      var tag = b.own ? '<span class="chip">this tool\'s own</span>'
        : (b.confirmed ? '<span class="chip ok">confirmed</span>' : '<span class="chip bad">unconfirmed</span>');
      var src = b.source ? '<span class="src"> — ' + esc(b.source) + (b.effectiveDate ? " (effective " + esc(b.effectiveDate) + ")" : "") + "</span>" : "";
      return "<li>" + tag + " " + esc(b.what) + src + "</li>";
    }).join("") + "</ul>";
  }

  /* ---------------------------------------------------------------- the roster ---- */

  function recordFields(p, kind, st) {
    var rec = p.records[kind.id] || {};
    var base = 'data-id="' + esc(p.id) + '" data-kind="' + esc(kind.id) + '"';
    return '<fieldset class="rec" data-tone="' + st.tone + '">' +
      "<legend>" + esc(kind.label) + "</legend>" +
      '<p class="fine">' + esc(kind.hint) + "</p>" +
      '<div class="row3">' +
        '<div class="field"><label>Reference on the document</label><div class="inp">' +
          '<input type="text" autocomplete="off" ' + base + ' data-f="ref" value="' + esc(rec.ref || "") + '"></div></div>' +
        '<div class="field"><label>' + (kind.id === "fitness" ? "Examined on" : "Issued on") + '</label><div class="inp">' +
          '<input type="date" ' + base + ' data-f="issuedOn" value="' + esc(rec.issuedOn || "") + '"></div></div>' +
        '<div class="field"><label>Expires on <span class="hint">as printed</span></label><div class="inp">' +
          '<input type="date" ' + base + ' data-f="expiresOn" value="' + esc(rec.expiresOn || "") + '"></div></div>' +
      "</div>" +
      '<div class="recstat" data-status-for="' + esc(p.id) + ":" + esc(kind.id) + '">' + statusHTML(st) + "</div>" +
      "</fieldset>";
  }

  /* The engine's `detail` is a self-contained sentence and sometimes opens with the label
     itself ("Expired 26 days ago…"), so don't print the label twice. */
  function sentence(st) {
    var d = String(st.detail || "");
    return d.indexOf(st.label) === 0 ? d : (d ? st.label + " — " + d : st.label);
  }

  function statusInline(st) {
    var d = String(st.detail || "");
    var rest = d.indexOf(st.label) === 0 ? d.slice(st.label.length) : (d ? " " + d : "");
    return "<strong>" + esc(st.label) + "</strong>" + esc(rest);
  }

  function statusHTML(st) {
    return '<p class="stat tone-' + st.tone + '">' + statusInline(st) + "</p>" + basisList(st.basis);
  }

  function chipHTML(worst) {
    if (!worst) return '<span class="chip">no record required</span>';
    return '<span class="chip ' + (worst.tone === "ok" ? "ok" : worst.tone === "warn" ? "warn" : "bad") + '">' + esc(worst.label) + "</span>";
  }

  function renderRoster() {
    var host = el("roster"), t = today();
    set("roster-count", S.people.length ? "(" + S.people.length + ")" : "");
    if (!S.people.length) {
      host.innerHTML = '<p class="fine">Nobody on the roster yet. Until you add people, this tool is checking nothing — an empty roster is never reported as compliant.</p>';
      return;
    }
    var kinds = R.requiredKinds(S.settings);
    host.innerHTML = S.people.map(function (p) {
      var sts = R.personStatuses(p, S.settings, t);
      var inScope = kinds.filter(function (k) {
        return (k.scope === "supervisor") ? p.supervisor : p.handlesFood;
      });
      var recs = inScope.length
        ? inScope.map(function (k, i) { return recordFields(p, k, sts[i]); }).join("")
        : '<p class="fine warn">This person neither handles food nor supervises, so no record is required of them here. Tick one of the boxes above if that is wrong.</p>';
      return '<details class="pcard" data-id="' + esc(p.id) + '">' +
        "<summary>" +
          '<span class="pname">' + (esc(p.name).trim() || "<em>(no name entered)</em>") + "</span>" +
          '<span class="prole">' + esc([p.handlesFood ? "handler" : "", p.supervisor ? "supervisor" : ""].filter(Boolean).join(" · ") || "no role set") + "</span>" +
          '<span class="chipwrap" data-chip-for="' + esc(p.id) + '">' + chipHTML(R.worstOf(sts)) + "</span>" +
        "</summary>" +
        '<div class="pbody">' +
          '<div class="row2">' +
            '<div class="field"><label>Name</label><div class="inp"><input type="text" autocomplete="off" data-id="' + esc(p.id) + '" data-f="name" value="' + esc(p.name) + '"></div></div>' +
            '<div class="field"><label>Hired / started on</label><div class="inp"><input type="date" data-id="' + esc(p.id) + '" data-f="hiredOn" value="' + esc(p.hiredOn) + '"></div></div>' +
          "</div>" +
          '<div class="field">' +
            '<label class="tick"><input type="checkbox" data-id="' + esc(p.id) + '" data-f="handlesFood"' + (p.handlesFood ? " checked" : "") + "> <span>Handles food</span></label>" +
            '<label class="tick"><input type="checkbox" data-id="' + esc(p.id) + '" data-f="supervisor"' + (p.supervisor ? " checked" : "") + "> <span>Trained Food Safety Supervisor</span></label>" +
          "</div>" +
          recs +
          '<div class="btnrow"><button class="btn del" type="button" data-remove="' + esc(p.id) + '">Remove from roster</button></div>' +
        "</div></details>";
    }).join("");
  }

  /* Rebuild the roster but leave open cards open — used when a change alters which records
     a person needs, which the in-place refresh below cannot cover. */
  function rerenderRoster() {
    var open = {};
    document.querySelectorAll(".pcard[open]").forEach(function (d) { open[d.getAttribute("data-id")] = true; });
    renderRoster();
    document.querySelectorAll(".pcard").forEach(function (d) { if (open[d.getAttribute("data-id")]) d.open = true; });
  }

  /* Update one person's chips and status lines in place, so typing never collapses a card. */
  function refreshPerson(p) {
    var t = today(), sts = R.personStatuses(p, S.settings, t);
    var chip = document.querySelector('[data-chip-for="' + CSS.escape(p.id) + '"]');
    if (chip) chip.innerHTML = chipHTML(R.worstOf(sts));
    sts.forEach(function (st) {
      var box = document.querySelector('[data-status-for="' + CSS.escape(p.id + ":" + st.kind) + '"]');
      if (box) {
        box.innerHTML = statusHTML(st);
        var fs = box.closest("fieldset");
        if (fs) fs.setAttribute("data-tone", st.tone);
      }
    });
  }

  /* ------------------------------------------------------------------- ratio ------ */

  function renderRatio(sum) {
    var r = sum.ratio, card = el("ratio-card");
    set("r-handlers", r.handlers);
    set("r-ratio", r.ratioSet ? "1 : " + r.ratio : "not set");
    set("r-required", r.required == null ? "not computed" : r.required);
    set("r-trained", r.trained);
    set("r-lapsed", r.lapsed.length);
    set("r-shortfall", r.shortfall == null ? "—" : r.shortfall);

    if (!r.active) {
      card.setAttribute("data-status", "none");
      set("ratio-k", "Not checked"); set("ratio-v", "—"); set("ratio-sub", r.reason);
    } else if (r.required == null) {
      card.setAttribute("data-status", "blocked");
      set("ratio-k", "Not computed"); set("ratio-v", "—"); set("ratio-sub", r.reason);
    } else if (r.shortfall > 0) {
      card.setAttribute("data-status", "blocked");
      set("ratio-k", "Short");
      set("ratio-v", r.trained + " of " + r.required);
      set("ratio-sub", "Short of " + r.shortfall + " trained supervisor" + (r.shortfall === 1 ? "" : "s") +
        " with a current FoSTaC certificate, for " + r.handlers + " food handler" + (r.handlers === 1 ? "" : "s") + ".");
    } else {
      card.setAttribute("data-status", r.ratioConfirmed ? "ok" : "draft");
      set("ratio-k", r.ratioConfirmed ? "Met" : "Met — DRAFT");
      set("ratio-v", r.trained + " of " + r.required);
      set("ratio-sub", r.ratioConfirmed
        ? r.handlers + " food handler" + (r.handlers === 1 ? "" : "s") + " at 1 : " + r.ratio + "."
        : "On an unconfirmed ratio of 1 : " + r.ratio + ". Confirm it in section 4 before relying on this.");
    }

    var out = basisList(r.basis);
    if (r.lapsed.length) {
      out += '<div class="note bad"><strong>Marked as a supervisor, but not counted:</strong><ul>' +
        r.lapsed.map(function (l) {
          return "<li>" + (esc(l.name).trim() || "(no name entered)") + " — " + esc(l.label) + ". " + esc(l.detail) + "</li>";
        }).join("") + "</ul></div>";
    }
    el("ratio-basis").innerHTML = out;
  }

  /* ----------------------------------------------------------------- summary ----- */

  var SUM_WORD = {
    empty: "Nothing checked", blocked: "Action needed", watch: "Renewals due",
    draft: "DRAFT", clear: "In order"
  };

  function renderSummary(sum) {
    var c = sum.counts;
    set("c-current", c.current); set("c-expiring", c.expiring); set("c-expired", c.expired);
    set("c-noexpiry", c["no-expiry"]); set("c-notrecorded", c["not-recorded"]);
    set("c-baddate", c["bad-date"]); set("c-since", sum.review.since.length);

    var card = el("sum-card");
    card.setAttribute("data-status", sum.status === "clear" ? "ok" : sum.status === "watch" ? "draft" : sum.status === "draft" ? "draft" : sum.status === "empty" ? "none" : "blocked");
    set("sum-k", "Status"); set("sum-v", SUM_WORD[sum.status]); set("sum-sub", sum.headline);

    var out = "";
    if (sum.blockers.length) {
      out += '<div class="note bad"><strong>Before this roster is in order:</strong><ul>' +
        sum.blockers.map(function (b) { return "<li>" + esc(b) + "</li>"; }).join("") + "</ul></div>";
    }
    if (sum.unconfirmed.length) {
      out += '<div class="note"><strong>Stamped DRAFT because these figures are unconfirmed:</strong><ul>' +
        sum.unconfirmed.map(function (u) { return "<li>" + esc(u.label) + "</li>"; }).join("") +
        "</ul>Record where you checked each one in section 4, and tick confirm.</div>";
    }
    if (sum.review.since.length) {
      out += '<div class="note"><strong>Hired since the last roster review' +
        (sum.review.recorded ? " on " + esc(sum.review.lastReview) : " (no review has ever been recorded)") +
        ":</strong><ul>" + sum.review.since.slice(0, 10).map(function (p) {
          return "<li>" + (esc(p.name).trim() || "(no name entered)") + (p.hiredOn ? " — hired " + esc(p.hiredOn) : "") + "</li>";
        }).join("") +
        (sum.review.since.length > 10 ? "<li>… and " + (sum.review.since.length - 10) + " more</li>" : "") +
        "</ul>Check these cards yourself: nobody has signed the roster off since they started.</div>";
    }
    if (sum.review.undated.length) {
      out += '<div class="note"><strong>No start date recorded, so this tool cannot tell whether they were reviewed:</strong> ' +
        sum.review.undated.map(function (p) { return esc(p.name).trim() || "(no name entered)"; }).join(", ") + ".</div>";
    }
    el("sum-blockers").innerHTML = out;

    var warn = el("top-warning");
    if (sum.status === "blocked") {
      warn.className = "topwarn bad";
      warn.innerHTML = "<strong>" + sum.blockers.length + " thing" + (sum.blockers.length === 1 ? "" : "s") +
        " on this roster " + (sum.blockers.length === 1 ? "needs" : "need") + " attention.</strong> " + esc(sum.blockers[0]);
    } else if (sum.status === "watch") {
      warn.className = "topwarn warn";
      warn.innerHTML = "<strong>Renewals due.</strong> " + esc(sum.headline);
    } else if (sum.status === "draft") {
      warn.className = "topwarn warn";
      warn.innerHTML = "<strong>DRAFT.</strong> " + esc(sum.headline);
    } else if (sum.status === "clear") {
      warn.className = "topwarn ok";
      warn.innerHTML = "<strong>In order.</strong> " + esc(sum.headline);
    } else {
      warn.className = "topwarn";
      warn.innerHTML = esc(sum.headline);
    }
    if (saveFailed) {
      warn.className = "topwarn bad";
      warn.innerHTML = "<strong>This browser is not saving the roster.</strong> Private browsing or a full storage quota — anything you type here will be gone when you close the tab. Back up with the JSON button in section 5.";
    }
  }

  /* ------------------------------------------------------------------- queue ----- */

  function renderQueue(sum) {
    var q = R.reminderQueue(S.people, S.settings, today());
    if (!S.people.length) { el("queue").innerHTML = '<p class="fine">Nothing to chase — the roster is empty.</p>'; return; }
    if (!q.length) {
      el("queue").innerHTML = '<p class="fine">Nothing is expired or inside the reminder window. ' +
        (sum.counts["not-recorded"] || sum.counts["no-expiry"] || sum.counts["bad-date"]
          ? "<strong>That is not the same as all clear:</strong> " + (sum.counts["not-recorded"] + sum.counts["no-expiry"] + sum.counts["bad-date"]) +
            " record(s) have nothing to chase <em>because no usable expiry date was ever recorded for them</em>. See the summary above."
          : "") + "</p>";
      return;
    }
    el("queue").innerHTML = '<table class="breakdown queue"><thead><tr><th>Worker</th><th>Record</th><th>Status</th><th class="num">Days</th></tr></thead><tbody>' +
      q.map(function (x) {
        return '<tr class="tone-' + x.status.tone + '"><td>' + (esc(x.name).trim() || "(no name entered)") + "</td>" +
          "<td>" + esc(x.status.kindLabel) + "</td>" +
          "<td>" + statusInline(x.status) + "</td>" +
          '<td class="num">' + (x.status.days < 0 ? x.status.days + " (past)" : x.status.days) + "</td></tr>";
      }).join("") + "</tbody></table>";
  }

  /* ---------------------------------------------------------------- settings ----- */

  function renderKinds() {
    el("kinds").innerHTML = P.KINDS.map(function (k) {
      var on = !!S.settings.required[k.id];
      return '<div class="crit">' +
        '<div class="crit-head"><h3>' + esc(k.label) + "</h3>" +
          '<span class="chip' + (on ? " ok" : "") + '">' + (on ? "required here" : "not required here") + "</span>" +
          '<span class="chip">' + esc(k.scope === "supervisor" ? "supervisors only" : "every food handler") + "</span></div>" +
        '<label class="tick"><input type="checkbox" data-kind-req="' + esc(k.id) + '"' + (on ? " checked" : "") +
          "> <span>Require this of " + (k.scope === "supervisor" ? "every trained supervisor" : "every food handler") + " on the roster</span></label>" +
        '<p class="fine"><strong>Named source:</strong> ' + esc(k.source) + "</p>" +
        '<p class="fine warn"><strong>Not asserted by this tool:</strong> ' + esc(k.sourceNote) + "</p>" +
        "</div>";
    }).join("");
  }

  function renderFigures() {
    el("figures").innerHTML = P.FIGURES.map(function (f) {
      var cur = S.settings.figures[f.id] || {};
      var ok = !!cur.verified && !!String(cur.source || "").trim();
      return '<div class="crit">' +
        '<div class="crit-head"><h3>' + esc(f.label) + "</h3>" +
          '<span class="chip ' + (ok ? "ok" : "bad") + '">' + (ok ? "confirmed" : "unconfirmed") + "</span></div>" +
        '<p class="fine"><strong>What to look for:</strong> ' + esc(f.lookFor) + "</p>" +
        '<p class="fine"><strong>What it changes:</strong> ' + esc(f.affects) + "</p>" +
        '<div class="row3">' +
          '<div class="field"><label>Figure</label><div class="inp"><input type="number" min="' + f.min +
            '" step="1" inputmode="numeric" data-fig="' + esc(f.id) + '" data-f="value" value="' + esc(cur.value == null ? "" : cur.value) + '"></div></div>' +
          '<div class="field wide2"><label>Where you checked it <span class="hint">circular, notification or page</span></label><div class="inp">' +
            '<input type="text" autocomplete="off" data-fig="' + esc(f.id) + '" data-f="source" value="' + esc(cur.source || "") + '"></div></div>' +
          '<div class="field"><label>Effective from</label><div class="inp"><input type="date" data-fig="' + esc(f.id) +
            '" data-f="effectiveDate" value="' + esc(cur.effectiveDate || "") + '"></div></div>' +
        "</div>" +
        '<label class="tick"><input type="checkbox" data-fig="' + esc(f.id) + '" data-f="verified"' + (cur.verified ? " checked" : "") +
          (String(cur.source || "").trim() ? "" : " disabled") +
          "> <span>I have checked this figure against the source above and confirm it</span></label>" +
        '<p class="fine confirm-hint"' + (String(cur.source || "").trim() ? " hidden" : "") +
          ">Record where you checked it before you can confirm it.</p>" +
        "</div>";
    }).join("");
  }

  function renderReminders() {
    el("reminders").innerHTML = R.reminderSteps(S.settings).map(function (s) {
      return '<div class="field"><label>' + esc(s.label) + ' <span class="hint">days before expiry</span></label><div class="inp has-suf">' +
        '<input type="number" min="0" step="1" inputmode="numeric" data-rem="' + esc(s.id) + '" value="' + s.days + '">' +
        '<span class="suf">days</span></div></div>';
    }).join("");
  }

  /* ------------------------------------------------------------------- board ----- */

  function renderBoard(sum) {
    var rows = R.boardRows(S.people, S.settings, today());
    var cols = P.BOARD.columns;
    var stamp = sum.status === "clear" ? "" :
      '<div class="board-stamp">' + (sum.status === "empty" ? "NOTHING RECORDED — this board checks nothing yet"
        : sum.status === "draft" ? "DRAFT — figures behind this board are unconfirmed"
        : sum.status === "watch" ? "RENEWALS DUE — " + sum.counts.expiring + " record(s) inside the reminder window"
        : "NOT IN ORDER — " + sum.blockers.length + " item(s) outstanding") + "</div>";

    el("board-warning").textContent = P.BOARD.disclosure;

    var body = rows.length ? rows.map(function (r) {
      var kinds = r.statuses.length
        ? r.statuses.map(function (s) {
            var rec = r.records[s.kind] || {};
            return "<div><b>" + esc(P.kindById(s.kind).short) + ":</b> " +
              (String(rec.ref || "").trim() ? '<span class="mono">' + esc(rec.ref) + "</span>" : '<span class="blank">no reference</span>') +
              " · " + (s.expiresOn ? "exp " + esc(s.expiresOn) + (s.derived ? " (derived)" : "")
                : '<span class="blank">no expiry recorded</span>') + "</div>";
          }).join("")
        : '<span class="blank">no record required</span>';
      return "<tr><td>" + r.n + "</td><td>" + esc(r.name) + "</td><td>" + esc(r.role) + "</td><td>" + kinds +
        '</td><td class="b-' + (r.worst ? r.worst.tone : "none") + '">' + esc(r.worst ? r.worst.label : "—") + "</td></tr>";
    }).join("") : '<tr><td colspan="' + cols.length + '"><span class="blank">No food handlers on the roster.</span></td></tr>';

    var ratio = sum.ratio;
    el("board").innerHTML =
      "<h2>Food-handler health card &amp; supervisor board</h2>" + stamp +
      '<table class="board-table"><tbody>' +
        "<tr><th>Date of this board</th><td class=\"mono\">" + esc(sum.today) + "</td></tr>" +
        "<tr><th>Food handlers on the roster</th><td>" + ratio.handlers + "</td></tr>" +
        "<tr><th>Trained Food Safety Supervisors required</th><td>" +
          (ratio.required == null ? '<span class="blank">not computed — ' + esc(ratio.reason) + "</span>"
            : ratio.required + " (at 1 : " + ratio.ratio + (ratio.ratioConfirmed ? ", confirmed " + esc(ratio.ratioSource || "") : ", UNCONFIRMED") + ")") +
        "</td></tr>" +
        "<tr><th>Supervisors with a current FoSTaC certificate</th><td>" + ratio.trained +
          (ratio.lapsed.length ? " — " + ratio.lapsed.length + " marked supervisor(s) not counted" : "") + "</td></tr>" +
        "<tr><th>Last whole-roster review</th><td>" + (sum.review.recorded ? esc(sum.review.lastReview) : '<span class="blank">never recorded</span>') + "</td></tr>" +
      "</tbody></table>" +
      '<table class="board-table"><colgroup>' + cols.map(function () { return "<col>"; }).join("") + "</colgroup><thead><tr>" +
        cols.map(function (c) { return "<th>" + esc(c.label) + "</th>"; }).join("") +
      "</tr></thead><tbody>" + body + "</tbody></table>" +
      '<ul class="board-notes">' +
        "<li>“No record” means nothing has been captured for that worker in this tool. It is <b>not</b> a statement that the worker is fit to work.</li>" +
        "<li>“No expiry recorded” means the document was captured without its expiry date. It is <b>not</b> a statement that the document is valid.</li>" +
        "<li>Reminder windows on this board are this tool's own working ladder, not a deadline set by any authority.</li>" +
        "<li>This tool holds no diagnosis, test result or medical condition for any worker — only a date, a reference and an expiry.</li>" +
      "</ul>" +
      '<p class="board-foot">' + esc(P.BOARD.disclosure) +
        " Produced by the Open MSME food-handler health card &amp; FoSTaC tracker, in the operator's own browser.</p>";

    /* Column widths come from params.BOARD, the only place the board's shape is defined.
       They go on through the CSSOM because the page's CSP forbids style attributes. */
    var colEls = el("board").querySelectorAll("colgroup col");
    for (var i = 0; i < colEls.length && i < cols.length; i++) colEls[i].style.width = cols[i].width;
  }

  /* ------------------------------------------------------------------ static ----- */

  function renderStatic() {
    el("not-stored").innerHTML = P.NOT_STORED.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("");
    el("rule-table").innerHTML = '<table class="breakdown"><thead><tr><th>Named rule</th><th>What this tool does with it</th></tr></thead><tbody>' +
      P.KINDS.map(function (k) {
        return "<tr><td>" + esc(k.source) + "</td><td>" + esc(k.sourceNote) + "</td></tr>";
      }).join("") + "</tbody></table>";
    el("closing-note").textContent =
      "A roster to stop cards lapsing between inspections — not a determination that you are compliant, " +
      "certified or in order. This tool cannot make anyone compliant: it shows what it has been told, what " +
      "it has not been told, and which figure each line rests on. Check every figure against the current rule.";
  }

  /* ---------------------------------------------------------------- render all --- */

  function renderDerived() {
    var sum = R.summarise(S.people, S.settings, today());
    renderRatio(sum);
    renderSummary(sum);
    renderQueue(sum);
    renderBoard(sum);
    var u = el("unconfirmed-banner");
    if (sum.unconfirmed.length) {
      u.hidden = false;
      u.textContent = "Unconfirmed: " + sum.unconfirmed.map(function (x) { return x.label; }).join("; ") +
        ". Until each is confirmed below, the summary and the printed board are stamped DRAFT.";
    } else { u.hidden = true; }
    var rn = el("review-note");
    rn.textContent = sum.review.recorded
      ? "Last reviewed " + sum.review.lastReview + ". " + sum.review.since.length + " person(s) joined since then."
      : "No whole-roster review has been recorded, so everyone counts as not yet reviewed.";
  }

  function renderAll() {
    renderRoster();
    renderKinds();
    renderFigures();
    renderReminders();
    el("market").value = S.settings.market;
    el("last-review").value = S.settings.lastReview || "";
    renderDerived();
  }

  /* ----------------------------------------------------------------- events ----- */

  el("add").addEventListener("click", function () {
    var name = el("p-name").value.trim();
    var err = el("add-error");
    if (!name) {
      err.hidden = false;
      err.textContent = "Enter the worker's name as it appears on their card, so the board can be matched to the paperwork.";
      el("p-name").focus();
      return;
    }
    err.hidden = true;
    S.people.push({
      id: rid(), name: name, hiredOn: el("p-hired").value || "",
      handlesFood: el("p-handles").checked, supervisor: el("p-sup").checked, records: {}
    });
    save();
    el("p-name").value = ""; el("p-hired").value = "";
    el("p-handles").checked = true; el("p-sup").checked = false;
    renderAll();
  });

  el("p-name").addEventListener("keydown", function (e) { if (e.key === "Enter") el("add").click(); });

  /* One delegated handler for every field inside a person card. */
  function onPersonField(e) {
    var n = e.target;
    var id = n.getAttribute && n.getAttribute("data-id");
    if (!id) return;
    var p = personById(id);
    if (!p) return;
    var f = n.getAttribute("data-f"), kind = n.getAttribute("data-kind");
    var structural = false;

    if (kind) {
      p.records[kind] = p.records[kind] || {};
      p.records[kind][f] = n.value;
    } else if (f === "handlesFood" || f === "supervisor") {
      p[f] = n.checked;
      structural = true; /* changes which records are required of this person */
    } else {
      p[f] = n.value;
    }
    save();
    if (structural) {
      rerenderRoster();
    } else {
      refreshPerson(p);
      if (f === "name") {
        var s = document.querySelector('.pcard[data-id="' + CSS.escape(id) + '"] .pname');
        if (s) s.textContent = p.name.trim() || "(no name entered)";
      }
    }
    renderDerived();
  }
  el("roster").addEventListener("input", onPersonField);
  el("roster").addEventListener("change", onPersonField);

  el("roster").addEventListener("click", function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-remove");
    if (!id) return;
    var p = personById(id);
    if (!p) return;
    if (!window.confirm("Remove " + (p.name.trim() || "this person") + " and their card references from this roster? This cannot be undone.")) return;
    S.people = S.people.filter(function (x) { return x.id !== id; });
    save();
    renderAll();
  });

  el("market").addEventListener("change", function () {
    var m = el("market").value;
    var preset = null;
    P.MARKETS.forEach(function (x) { if (x.id === m) preset = x; });
    if (!preset) return; /* unknown selection: change nothing */
    S.settings.market = m;
    P.KINDS.forEach(function (k) { S.settings.required[k.id] = preset.kinds.indexOf(k.id) >= 0; });
    save();
    renderAll();
  });

  el("kinds").addEventListener("change", function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-kind-req");
    if (!id || !P.kindById(id)) return;
    S.settings.required[id] = e.target.checked;
    save();
    renderAll();
  });

  el("figures").addEventListener("input", onFigure);
  el("figures").addEventListener("change", onFigure);
  function onFigure(e) {
    var n = e.target, id = n.getAttribute && n.getAttribute("data-fig");
    if (!id) return;
    var f = n.getAttribute("data-f");
    var cur = S.settings.figures[id] || (S.settings.figures[id] = { value: null, verified: false, source: "", effectiveDate: "" });
    if (f === "verified") cur.verified = n.checked;
    else if (f === "value") { cur.value = n.value === "" ? null : Number(n.value); cur.verified = false; }
    else {
      cur[f] = n.value;
      if (f === "source" && !n.value.trim()) cur.verified = false;
    }
    save();

    /* Update this block's chip, confirm tick and hint in place. Re-rendering the section
       would steal focus from the very field being typed in. */
    var block = n.closest(".crit"), hasSource = !!String(cur.source || "").trim(), ok = !!cur.verified && hasSource;
    if (block) {
      var tick = block.querySelector('[data-f="verified"]');
      if (tick) { tick.disabled = !hasSource; tick.checked = !!cur.verified; }
      var chip = block.querySelector(".crit-head .chip");
      if (chip) { chip.className = "chip " + (ok ? "ok" : "bad"); chip.textContent = ok ? "confirmed" : "unconfirmed"; }
      var hint = block.querySelector(".confirm-hint");
      if (hint) hint.hidden = hasSource;
    }
    /* Only the fitness review period changes a record's status. */
    if (id === "fitnessMonths") rerenderRoster();
    renderDerived();
  }

  el("reminders").addEventListener("input", function (e) {
    var id = e.target.getAttribute && e.target.getAttribute("data-rem");
    if (!id) return;
    var v = Number(e.target.value);
    S.settings.reminders = R.reminderSteps(S.settings).map(function (s) {
      return { id: s.id, days: s.id === id ? (isFinite(v) && v >= 0 ? Math.floor(v) : s.days) : s.days };
    });
    save();
    renderRoster();
    renderDerived();
  });

  el("last-review").addEventListener("change", function () {
    S.settings.lastReview = el("last-review").value || "";
    save();
    renderDerived();
  });

  el("review-now").addEventListener("click", function () {
    S.settings.lastReview = today();
    el("last-review").value = S.settings.lastReview;
    save();
    renderDerived();
  });

  /* ---------------------------------------------------------------- print / io -- */

  el("print-board").addEventListener("click", function () {
    document.body.setAttribute("data-print", "board");
    window.print();
  });
  window.addEventListener("afterprint", function () { document.body.removeAttribute("data-print"); });

  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }

  function csvCell(v) { return '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"'; }

  el("export-csv").addEventListener("click", function () {
    var t = today();
    var head = ["worker", "handles_food", "supervisor", "hired_on", "record", "reference", "issued_on", "expires_on", "status", "days", "rests_on_confirmed_figures"];
    var lines = [head.map(csvCell).join(",")];
    S.people.forEach(function (p) {
      var sts = R.personStatuses(p, S.settings, t);
      if (!sts.length) {
        lines.push([p.name, p.handlesFood, p.supervisor, p.hiredOn, "(none required)", "", "", "", "no record required", "", ""].map(csvCell).join(","));
        return;
      }
      sts.forEach(function (s) {
        var rec = (p.records || {})[s.kind] || {};
        lines.push([
          p.name, p.handlesFood, p.supervisor, p.hiredOn, P.kindById(s.kind).label,
          rec.ref || "", rec.issuedOn || "", s.expiresOn || rec.expiresOn || "",
          sentence(s), s.days == null ? "" : s.days,
          s.basis.every(function (b) { return b.confirmed; }) ? "yes" : "no"
        ].map(csvCell).join(","));
      });
    });
    /* No worker name in the filename: a file in a downloads folder must not announce whose
       health records it holds. */
    download("food-handler-compliance-" + t + ".csv", lines.join("\r\n") + "\r\n", "text/csv;charset=utf-8");
    el("io-note").textContent = "CSV saved. The filename carries no worker names, but the file's contents do — keep it where you keep the paper file.";
  });

  el("export-json").addEventListener("click", function () {
    download("food-handler-roster-backup-" + today() + ".json", JSON.stringify(S, null, 2), "application/json");
    el("io-note").textContent = "Backup saved. It contains worker names and card references — keep it where you keep the paper file.";
  });

  el("import-json").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      var o;
      try { o = JSON.parse(String(r.result)); } catch (err) { o = null; }
      if (!o || typeof o !== "object" || !Array.isArray(o.people)) {
        el("io-note").textContent = "That file could not be read as a roster backup from this tool. Nothing was changed.";
        e.target.value = "";
        return;
      }
      if (!window.confirm("Replace the roster in this browser (" + S.people.length + " people) with the " + o.people.length + " in this backup?")) {
        e.target.value = "";
        return;
      }
      localStorage.setItem(KEY, JSON.stringify(o));
      S = load();
      e.target.value = "";
      renderAll();
      el("io-note").textContent = "Restored " + S.people.length + " people from the backup.";
    };
    r.onerror = function () { el("io-note").textContent = "That file could not be read. Nothing was changed."; };
    r.readAsText(file);
  });

  /* ------------------------------------------------------------------- start ---- */

  S = load();
  renderStatic();
  renderAll();
})();
