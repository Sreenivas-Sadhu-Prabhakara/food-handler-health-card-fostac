/* food-handler-health-card-fostac — THE data file.
 *
 * Every figure, window, record kind and printed-sheet row this tool knows about lives in
 * this one file and nowhere else. Two kinds of thing live here, and they are kept apart:
 *
 *   - STATUTORY figures (the supervisor ratio, how long a medical-fitness record stays
 *     good). These have been amended before and are NOT asserted by this tool. Each ships
 *     with `verified:false` and empty `source`/`effectiveDate`. Until an operator records a
 *     source and ticks confirm, every verdict that rests on the figure is stamped DRAFT and
 *     the printable board refuses to read clean (see roster.js: summarise).
 *
 *   - THIS TOOL'S OWN working choices (the reminder ladder, the layout of the printed
 *     compliance board). No regulator prescribes these. They are labelled as this tool's own
 *     in the UI, in docs and in the README, and they are never presented as a published spec.
 *
 * Loaded as a browser global (window.Params) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  var DATA_VERSION = "params-v1";

  /* ------------------------------------------------------------------ record kinds ----
     The documents a food handler may have to hold. The NAMES are real and are all that is
     asserted here — no validity period, fee, inoculation schedule or penalty is stated,
     because this tool will not state one from recall.

     `required` is the default for a market preset; the operator re-ticks it per business.
     Defaults lean towards "required" on purpose: a kind that is required-but-not-held shows
     up loudly, whereas a kind wrongly switched off shows nothing at all. Over-reporting is
     the safe direction for a compliance tool.

     `scope: "all"`  — every person who handles food must hold it.
     `scope: "supervisor"` — only a person marked as a trained food safety supervisor. */
  var KINDS = [
    {
      id: "fitness",
      label: "Medical fitness record",
      short: "Fitness",
      scope: "all",
      market: "IN",
      requiredByDefault: true,
      source:
        "Food Safety and Standards (Licensing and Registration of Food Businesses) " +
        "Regulations, 2011 — Schedule 4, which sets the sanitary and hygienic requirements " +
        "for food business operators, including medical examination and inoculation of food " +
        "handlers.",
      sourceNote:
        "Schedule 4 is real and is named here. How often the examination must be repeated, " +
        "and what inoculation is required, are NOT stated by this tool — set the review " +
        "period below from the current text of Schedule 4 as it applies to your kind of business.",
      hint: "The certificate or register reference your examining doctor issued, and the date of examination."
    },
    {
      id: "lgu",
      label: "LGU food-handler health certificate",
      short: "Health cert",
      scope: "all",
      market: "PH",
      requiredByDefault: true,
      source:
        "Health certificate issued to a food handler by the city or municipal health office " +
        "(the Local Government Unit) of the place the establishment operates in.",
      sourceNote:
        "City health offices issue these under their own local ordinances and sanitation " +
        "codes, so the validity period, the fee and the tests required differ from city to " +
        "city. This tool states none of them: record the expiry date printed on the card.",
      hint: "The card or OR number printed on the health certificate, and the expiry date printed on it."
    },
    {
      id: "inoculation",
      label: "Inoculation record",
      short: "Inoculation",
      scope: "all",
      market: "BOTH",
      requiredByDefault: false,
      source:
        "Schedule 4 of the Food Safety and Standards (Licensing and Registration of Food " +
        "Businesses) Regulations, 2011 refers to inoculation of food handlers; LGU health " +
        "offices may also require specified immunisations.",
      sourceNote:
        "This tool ships NO immunisation schedule and will not invent one. It holds a " +
        "reference and a date for whatever record your doctor or health office issued — " +
        "which vaccines, how many doses and at what interval is for them to say, not for " +
        "this tool. Off by default: switch it on only if your own rules require it.",
      hint: "The reference of the inoculation record or card, and the review date on it, if any."
    },
    {
      id: "fostac",
      label: "FoSTaC Food Safety Supervisor certificate",
      short: "FoSTaC",
      scope: "supervisor",
      market: "IN",
      requiredByDefault: true,
      source:
        "FoSTaC (Food Safety Training and Certification), the FSSAI training programme under " +
        "which a Food Safety Supervisor is trained and certified.",
      sourceNote:
        "The certificate's own validity period is printed on the certificate. This tool does " +
        "not state one — record the expiry date from the certificate itself.",
      hint: "The certificate number on the FoSTaC certificate, and its expiry date."
    }
  ];

  /* Market presets. Picking one only re-ticks the `required` boxes; nothing is hidden and
     no record is deleted, so switching market can never lose a recorded card. */
  var MARKETS = [
    { id: "IN", label: "India", kinds: ["fitness", "fostac"] },
    { id: "PH", label: "Philippines", kinds: ["lgu"] },
    { id: "BOTH", label: "Both", kinds: ["fitness", "fostac", "lgu"] }
  ];

  /* ------------------------------------------------------------- statutory figures ----
     Shipped unconfirmed. `value` is a STARTING FIGURE TO CHECK, not an assertion. */
  var FIGURES = [
    {
      id: "ratio",
      label: "Food handlers per trained Food Safety Supervisor",
      kind: "integer",
      value: 25,
      min: 1,
      verified: false,
      source: "",
      effectiveDate: "",
      lookFor:
        "How many food handlers one trained Food Safety Supervisor may cover. FoSTaC is " +
        "commonly cited as one supervisor per 25 food handlers, and 25 is pre-filled here as " +
        "a starting figure only. Confirm the figure, and whether it differs for your kind or " +
        "size of business, against FSSAI's current FoSTaC requirement before you rely on it.",
      affects: "Required supervisors = handlers ÷ this figure, rounded up."
    },
    {
      id: "fitnessMonths",
      label: "Medical-fitness review period (months)",
      kind: "integer",
      value: null,
      min: 1,
      verified: false,
      source: "",
      effectiveDate: "",
      lookFor:
        "How many months after an examination the next medical examination falls due under " +
        "Schedule 4 as it applies to you. Ships blank on purpose: this tool will not guess a " +
        "period. While it is blank, a fitness record with no expiry on it reads “no expiry " +
        "recorded” and is never reported as current.",
      affects:
        "A medical-fitness record with no expiry date of its own gets a review-due date " +
        "derived from its examination date plus this many months — and only once confirmed."
    }
  ];

  /* ------------------------------------------------- this tool's own reminder ladder ---
     Not a statutory deadline. Days before expiry at which this tool escalates. */
  var REMINDERS = {
    note:
      "This tool's own reminder ladder, not a deadline set by any regulator. Change the days " +
      "to suit how long renewal actually takes where you are.",
    steps: [
      { id: "notice", days: 60, label: "Notice", tone: "watch" },
      { id: "action", days: 30, label: "Action now", tone: "warn" },
      { id: "urgent", days: 7, label: "Urgent", tone: "bad" }
    ]
  };

  /* ---------------------------------------------------- the printed compliance board ---
     THIS TOOL'S OWN WORKING LAYOUT. No prescribed layout for a food-handler compliance
     board was available to this tool, so none is imitated. The disclosure string below is
     printed on the sheet itself, shown in the UI above it, and repeated in the README.
     If you find the prescribed layout for your State or city, change it HERE — this array
     is the only place the sheet's shape is defined. */
  var BOARD = {
    ownLayout: true,
    disclosure:
      "LAYOUT NOT PRESCRIBED — this sheet is this tool's own working layout, not a published " +
      "form. Check it against whatever your licensing authority or city health office " +
      "actually asks to see before you rely on it at an inspection.",
    columns: [
      { id: "n", label: "#", width: "5%" },
      { id: "name", label: "Food handler", width: "26%" },
      { id: "role", label: "Role", width: "14%" },
      { id: "kinds", label: "Records held — reference and expiry", width: "37%" },
      { id: "status", label: "Status", width: "18%" }
    ]
  };

  /* Health data this tool deliberately does NOT hold. Shown in the UI and the README so the
     omission reads as a decision rather than an oversight. */
  var NOT_STORED = [
    "a diagnosis, a suspected condition or a reason for being found unfit",
    "a test result, a reading or a lab value of any kind",
    "which vaccine was given, or any clinical detail of an examination",
    "a scan, photo or upload of a card or certificate"
  ];

  var api = {
    DATA_VERSION: DATA_VERSION,
    KINDS: KINDS,
    MARKETS: MARKETS,
    FIGURES: FIGURES,
    REMINDERS: REMINDERS,
    BOARD: BOARD,
    NOT_STORED: NOT_STORED,
    kindById: function (id) {
      for (var i = 0; i < KINDS.length; i++) if (KINDS[i].id === id) return KINDS[i];
      return null;
    },
    /* A fresh settings object: figures unconfirmed, required kinds from the market preset. */
    defaults: function (marketId) {
      var market = marketId || "BOTH", required = {}, figures = {};
      var preset = null;
      for (var m = 0; m < MARKETS.length; m++) if (MARKETS[m].id === market) preset = MARKETS[m];
      KINDS.forEach(function (k) {
        required[k.id] = preset ? preset.kinds.indexOf(k.id) >= 0 : k.requiredByDefault;
      });
      FIGURES.forEach(function (f) {
        figures[f.id] = { value: f.value, verified: false, source: "", effectiveDate: "" };
      });
      return {
        version: DATA_VERSION,
        market: market,
        required: required,
        figures: figures,
        reminders: REMINDERS.steps.map(function (s) { return { id: s.id, days: s.days }; }),
        lastReview: ""
      };
    }
  };

  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Params = api;
})(typeof self !== "undefined" ? self : this);
