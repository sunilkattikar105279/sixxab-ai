# SIXXAB Brands supplier directory

`core/suppliers-data.ts` holds public supplier listings for every SIXXAB Brands category; `core/suppliers.ts` holds the
category list, labels and lookups. Pure data, no I/O, safe in the browser and in agent prompts.

## What it is, and what it is not

- **Public listings only.** Each row is what the supplier's own site, or its marketplace or directory page (mostly
  IndiaMART, also ExportersIndia, GlobalLinker, NABARD's portal and similar), said on the day it was read.
- **Not verified, not recommended.** SIXXAB has not visited, sampled or checked GST or licences for any of them. Any
  page that shows the list must show `SUPPLIER_DISCLAIMER` and must not use a "verified" badge for these rows.
- No phone numbers or emails are stored. Founders contact a supplier through its own page; agents only through an
  approved `send_message` to an address the supplier publishes.
- `listedMinOrder` is copied word for word from the listing and is often for one product only (the `note` says so).
  `null` means the page showed none. Prices, certifications and licence numbers are never recorded.
- `note` carries what to check first: a trader rather than a maker, conflicting details, an expired certificate.
- `check` is `page-read` when the page was fetched and showed the business, place and products, `unverified` when it
  was only seen in search results. The first pass (Dec 18, 2026) has 164 listings, all `page-read`. Some marketplace
  pages were served from a cached copy at the time of reading.

## Categories

32 product categories in 7 industries, plus 3 shared service categories (`packaging`, `labels`, `testing-lab`) that
every brand needs. Each category has aliases, so the brands page names (`Jewellery`, `Bags`) and the founder dashboard
names (`Jewelry`, `Bags & Leather`, `Body Care`, `Clothing`, `Pet Care`) resolve through `findSupplierCategory`.

## How it is used

- `suppliersFor(category, { kind, state, search })`: rows for a category name, id or alias; makers before traders.
- `sharedServiceSuppliers()`: packaging, label printers and testing labs.
- `supplierDirectoryForPrompt(category)`: the Supplier Scout's prompt block (wired in `core/runtime.ts` from the
  founder's brand start category). It tells the agent these are listings to re-check, never verified makers.
- The founder dashboard's Suppliers page should import from `core/suppliers.ts`, show `SUPPLIER_DISCLAIMER` above the
  list, link `url` with `rel="noopener noreferrer nofollow"`, and show `SOURCE_LABEL[source]` and `checkedOn` per row.

## Refresh

1. Re-read each row's `url` (not a guessed address). Update `makes`, `listedMinOrder` and `note` from what the page
   says now, and set `checkedOn` to that day. Remove a row whose page is gone or no longer matches.
2. To add a supplier: take the link from the supplier's own site or the listing page you read, never build or edit a
   URL, record a place, and add at least one category id and kind. Mark `unverified` if you could not read the page.
3. Run `npm test` (`tests/suppliers.test.ts` checks links, categories, counts and that no contact details or
   "verified" claims slip in). Aim to re-check every row each quarter; listings go stale.
