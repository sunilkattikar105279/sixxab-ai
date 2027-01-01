# Workflow for every business

One engine (`core/workflow.ts`) takes a customer case through seven steps: enquiry, visit or call, quote, payment, work, feedback, next service. An agent drafts a step, a person approves it, then the next step starts. Design: the "SIXXAB AI workflow design and architecture" document.

**Who uses it.** SIXXAB admins run the twelve Homsaya packs in the home workspace. Small and medium businesses in Pune run their own work with one of eleven packs (`core/smb-packs.ts`: shop, salon, class, clinic front office, workshop, repair, food, gym, travel, events, professional office), each in its own workspace.

**Packs** (`core/packs.ts`): which of the seven steps apply (food takes four: enquiry, payment, work, feedback), steps, time limits, proof, what it must never do, AI budget. A pack changes only by a reviewed code change. Prices come from the Homsaya catalogue, or from the business's own price list. **Roles** (`core/pack-agents.ts`): eight shared agents with one tool, `recall`. None can send, publish or pay.

**Rules, all checked by the server, and again when the log is read**
- No step without a person's approval of the exact draft they saw, or their word that they did it themselves.
- Work cannot close without every proof. A Homsaya payment step needs the Razorpay payment; a small business ticks that the money arrived.
- Real Homsaya cases start only from a real order. Help and Care: practice cases only. Small businesses: practice only until the India launch checks are done.
- A business is let in by a SIXXAB admin, by its code. Asking to join switches nothing on.
- Stop switches: one pack, or every agent in the workspace (checked before each model call in `core/runtime.ts`). Budget: $5 a month for a Homsaya pack, $2 for a small business; at the limit only people can continue.
- No customer name, phone, email or message enters the engine, the log or the model. Cases are matched by number.

**Orders, dates and renewals** (small businesses). A case holds up to ten items with quantities, and may have a fixed day: work is then due by that day, not by the usual limit. A price-list item can run for some months (a membership, a course); the case shows when it ends and can start the next term. Renewing is one log row that closes the old case and opens the new one, with only the items that run for a term. Items with different terms need a case each. A case with a term always ends with the renewal step, even in a shorter flow.

**The AI works ahead.** When a person approves a step, the app asks for the next draft at once, for that case only (`prepare` with `auto: true`, which the server refuses when the setting is off). Each morning at about 6 am in India, `/api/cron-briefing?only=local` drafts real cases that are late or due within a day: at most ten for each business, inside its AI limit and stop switch (`server/flow-run.ts`). Practice cases are left out of the morning run. The AI does not try again by itself after a failure or three rejected drafts. It never approves and never sends.

**Draft language.** Each workspace picks English, Hindi or Marathi for its next drafts. Names of items, numbers and prices stay as given.

**Today** (`core/today.ts`). The first thing an owner sees: late cases, work for today, overdue invoices, renewals in the next seven days and drafts to check. Each case appears once. It uses no AI.

**Staff** (`core/staff.ts`). Up to 50 people, each a number and a kind of work. Attendance is marked per day (present, half day, absent, leave) for today and the six days before; the month downloads as a file for salaries. Names never reach the server. No pay is worked out or stored. A case can be given to one person.

**Advances** (`core/bills.ts`). An advance gets a receipt voucher (Rule 50) and is taken off the invoice. If no invoice is made, returning it gets a refund voucher (Rule 51). For a registered business that sells services, GST can be due when the advance arrives: ask the accountant.

**Invoices and payments due** (`core/bills.ts`, small businesses only). One invoice for each case once its quote is agreed, or after a credit note. Numbers run in order for each financial year (India time) and cannot repeat: the number decides the log row's id, and the database takes an id once. Nothing is edited; a credit note cancels the whole invoice. GST is worked out only for a registered business, from the rate and HSN/SAC code the owner set on each item. Composition and unregistered businesses charge none. The customer's name, address and GSTIN, and the owner's own, stay on the phone: the PDF is the record. Practice invoices have their own numbers and are left out of the accountant's file. Rules followed: CGST Rules 46 (tax invoice), 46A, 49 (bill of supply), 53 (credit note). An accountant still has to check the layout before real use.

Not covered: part credit notes, e-invoice (IRN) and e-way bills, reverse charge, cess, exports, refunds after an invoice, GST worked out on advances.

**Not built yet:** sending on WhatsApp, photo proof, websites, salary sums, phone alerts.

**API** `/api/flow` (`server/routes/flow.ts`). **App** `/local/app` (`src/entries/local-app.js`, `content/local/app.html`, `app-sw.js`): installs from the browser, in English, Hindi and Marathi. Offline it opens its empty shell only. Icons: `scripts/local-icons.mjs`.

Tests: `tests/workflow.test.ts`; the phone walk is in `tests/local-e2e.ts`.

**Cost and log guards.** Two agents at once in a workspace; a step is claimed first, and only the standing claim reaches the model. A working agent counts as $0.10 until its real cost is known. A business has one budget across every kind it picks, 300 changes and 5 join changes a day, and item names cannot hold a phone number or an email. The case agents cannot be run from `/api/agents`. Two claims written at the same instant on different servers could still both run, so the worst overrun is a few drafts.
