# Food-handler health card & FoSTaC supervisor tracker

A single-page, browser-only roster for every food handler's **medical-fitness record, health
card and Food Safety Supervisor certificate** — with the trained-supervisor ratio worked out
live, escalating reminders before anything lapses, and a compliance board you can print for
an inspector. Part of the **Open MSME** family of free tools for micro and small businesses
in **India and the Philippines**.

**Live tool:** <https://sreenivas-sadhu-prabhakara.github.io/food-handler-health-card-fostac/>

## What it does

Add each person who touches food. Against each one you record the **minimum** about their
health paperwork — the date of the medical examination, the reference printed on the card or
certificate, and the expiry date printed on it — and the tool does four things with it:

1. **Reads every record as one of five states, kept distinct on purpose.**
   `Current` · `Inside the reminder window` · `Expired` · `No expiry recorded` ·
   `Not recorded`. An expired card reports days **elapsed** ("expired 26 days ago"), never
   "0 days left". A card captured without its expiry reads *no expiry recorded*, which is
   **not** the same as valid. Nothing captured at all reads *no record*, which is **not** the
   same as fit to work. Each of the three bad states has its own visible count, and **no
   summary on the page can read clean while any of them is above zero.**

2. **Works out the supervisor ratio — the one genuinely derivable figure here.**
   `required supervisors = ceil(food handlers ÷ handlers-per-supervisor)`. Twenty-five
   handlers at one per twenty-five needs one supervisor; twenty-six needs two. A person
   counts towards the trained total **only while their own FoSTaC certificate is current** —
   let a supervisor's certificate lapse and they stop counting, and the shortfall appears.
   The ratio is a **user-editable parameter, not a constant**: pre-filled at 25 as a starting
   figure to check, shipped unconfirmed, and every summary that rests on it is stamped
   **DRAFT** until you record where you checked it and confirm it.

3. **Queues the renewals in order** — most overdue first, then soonest — on an escalating
   ladder (notice / action / urgent) whose windows are **this tool's own working choice**, not
   a deadline set by any regulator, and which you can change.

4. **Prints a compliance board** showing every worker, the records held, and the state of
   each — stamped `NOT IN ORDER` or `DRAFT` whenever it is not clean, so a board that was
   printed on a bad day cannot be mistaken for a clean one.

Every status says **what it rests on** and **whether that is confirmed**: the expiry date read
off the document (confirmed), this tool's own reminder window (marked as its own), or a
statutory figure you entered (confirmed or unconfirmed, shown as a chip).

## Who it's for

Any food business employing food handlers — restaurants, caterers, cloud kitchens, canteens
and small processing units — in India or the Philippines, where this is kept on paper today
and routinely found lapsed at inspection.

## Health data: what this tool stores, and who can read it

A worker's medical-fitness paperwork is **health data about a named person** — the most
sensitive thing in this tool. The data model therefore holds **only**:

| Stored | Not stored — a deliberate decision |
|---|---|
| The worker's name and start date | A diagnosis, a suspected condition, or a reason for being found unfit |
| The date of the medical examination | A test result, a reading or a lab value of any kind |
| The reference printed on the card or certificate | Which vaccine was given, or any clinical detail of an examination |
| The expiry date printed on it | A scan, photo or upload of a card or certificate — there is no upload path at all |

That omission is a decision, not an oversight: a roster needs to know *whether* a worker has
a current fitness record, never *what the doctor found*. The clinical detail belongs with the
examining doctor.

**Who can read the store:** the roster lives in this browser's `localStorage`, scoped to the
page's own origin, under the key `fhhc-roster-v1`. It can be read by **anyone who can unlock
this computer and open this browser profile** — and by nobody else. It is **not** encrypted,
**not** password-protected, and **not** visible to other browsers, other profiles on the same
machine, other devices, the site's host, or the authors of this tool. There is no account, no
sync and no server. Treat the device the way you treat the paper file: lock it, and clear the
roster before handing the machine on.

**No outbound calls, enforced not just promised.** The page's Content-Security-Policy meta tag
sets `default-src 'self'` and `connect-src 'none'`, so the browser itself blocks any fetch,
XHR or beacon this page could attempt. There are no CDNs, no external fonts and no analytics.

**Exports carry no names in the filename.** A CSV saves as
`food-handler-compliance-YYYY-MM-DD.csv` and a backup as
`food-handler-roster-backup-YYYY-MM-DD.json`, so a file sitting in a downloads folder does not
announce whose health records it holds. The *contents* of both do name workers — keep them
where you keep the paper file.

## The named rules it implements

| Rule, named in full | What this tool does with it | What it does **not** state |
|---|---|---|
| **Food Safety and Standards (Licensing and Registration of Food Businesses) Regulations, 2011 — Schedule 4**, which sets the sanitary and hygienic requirements for food business operators, including medical examination and inoculation of food handlers | Tracks a medical-fitness record per handler: examination date, reference, expiry | How often the examination must be repeated. The review period is a parameter you set from the current text of Schedule 4; it ships **blank** |
| **FoSTaC** (Food Safety Training and Certification), the FSSAI training programme under which a Food Safety Supervisor is trained and certified | Tracks each supervisor's certificate, and counts a supervisor towards the ratio only while it is current | The certificate's validity period — read it off the certificate. Nor the ratio itself: 25 is pre-filled as a figure **to check**, shipped unconfirmed |
| **LGU food-handler health certificate** — issued to a food handler by the city or municipal health office of the place the establishment operates in | Tracks the card reference and the expiry printed on it | The validity period, the fee or the tests required. City health offices set these under their own ordinances and they differ from city to city |
| **Inoculation record** (Schedule 4 refers to inoculation of food handlers; LGU health offices may also require immunisations) | Holds a reference and a date for whatever record your doctor or health office issued. **Off by default** | Any immunisation schedule whatsoever. This tool ships none and will not invent one — which vaccines, how many doses, at what interval is for your doctor to say |

**No rate, validity period, fee, inoculation requirement or penalty is asserted anywhere in
this tool.** Every figure it compares against lives in one file, [`assets/params.js`](assets/params.js),
carries its own source field and effective date, and is shown as *unconfirmed* in the UI —
not only in this README — until you confirm it. An unconfirmed figure is **structurally
blocking**: the summary and the printed board are stamped DRAFT and will not read clean.

### The printable board

No prescribed layout for a food-handler compliance board was available to this tool, so **none
is imitated and none is implied**. The board is **this tool's own working layout**, defined in
exactly one place — the `BOARD` object in `assets/params.js` — and the sheet itself, the UI
above it and this README all say so. Check it against whatever your licensing authority or
city health office actually asks to see before you rely on it at an inspection. If you find
the prescribed layout for your State or city, change `BOARD` and nothing else.

## Install and run

Static page, no build step, no dependencies, no network calls. Clone and serve the folder:

```sh
git clone https://github.com/Sreenivas-Sadhu-Prabhakara/food-handler-health-card-fostac.git
cd food-handler-health-card-fostac
python3 -m http.server 20625
```

Then open <http://127.0.0.1:20625/>, or just use the hosted page — it is the same set of
files and behaves identically, because nothing ever leaves the browser. Opening `index.html`
straight from disk also works, but some browsers refuse `localStorage` on a `file://` page, in
which case the tool says so in a banner at the top rather than silently losing your roster;
serve the folder instead.

Run the tests (Node 18+, no packages to install):

```sh
node --test
```

The suite exercises the engine in `assets/roster.js` on its own: date parsing and UTC day
arithmetic, the five record states, the ratio at exactly the ratio / one over / zero handlers
/ a supervisor whose own certificate has expired, the DRAFT-until-confirmed rule, and the
guarantee that a summary never reads clean while anything is unrecorded.

## Scope and accuracy — what it does **not** do

- **It does not make anyone compliant, certified or eligible**, and it says so on the page. It
  shows what it has been told, what it has not been told, and which figure each line rests on.
- **It states no statutory figure of its own.** Where a rate, period or ratio is needed, it is
  a parameter you set and confirm. An unconfirmed figure stamps the output DRAFT rather than
  quietly producing a confident answer.
- **It is a working roster, not a statutory register.** Entries can be edited and deleted,
  there is no hash chain, and this tool does **not** claim to be tamper-evident. For an
  append-only monitoring log, see the HACCP logbook tool linked below.
- **It does not book, file, pay for or remind anyone but you.** It sends no SMS, no WhatsApp
  and no email; it cannot, because it makes no network calls. The renewal queue is a list for
  you to work from.
- **It does not sync between devices.** There is no server, so two phones or two laptops hold
  two separate rosters. Use the JSON backup to move one deliberately.
- **It holds no clinical data** and ships **no immunisation schedule, no validity table and no
  fee table**. An authoritative-looking wrong value would be far worse than a field you fill in.
- **It treats a card as valid through the day printed on it.** Confirm that reading with the
  office that issued it.

## Related Open MSME tools

- [FSSAI licence tier & display kit](https://sreenivas-sadhu-prabhakara.github.io/fssai-licence-tier-display-kit/) — which licence tier the business falls in, and the board it must display.
- [PD 856 sanitary permit tracker](https://sreenivas-sadhu-prabhakara.github.io/pd-856-sanitary-permit-food/) — the Philippine sanitary permit side of the same inspection.
- [HACCP plan & CCP monitoring logbook](https://sreenivas-sadhu-prabhakara.github.io/haccp-plan-ccp-monitoring-logbook/) — the append-only monitoring log that sits beside this roster.
- [Food permit & licence renewal tracker](https://sreenivas-sadhu-prabhakara.github.io/food-permit-license-renewal-tracker/) — the licences of the business itself, rather than its people.
- [All Open MSME tools](https://sreenivas-sadhu-prabhakara.github.io/openmsme/)

MIT licensed.
