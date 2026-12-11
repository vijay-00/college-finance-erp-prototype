# College finance ERP · proof of concept

A clickable, frontend-only demo of a college finance and accounts system with four desks:
Accountant, Superintendent, Principal and Warden.

**Demo only.** Every person, vendor, reference number and amount is invented. Nothing is sent to a server;
the demo state lives in the browser and can be reset from the demo bar.

## What it shows

- Government sanction → budget (Superintendent) → approval (Principal) → bill → verification → approval → payment
- Hostel collections and expenses with Principal approval
- Double-entry ledger, day book, trial balance and bank reconciliation
- Purchases that always go through an open tender (need → tender → award → order → payment), documents, reports, notifications and an audit trail
- A demo bar to switch desk, move the date and reset the data, with live checks on the books

The demo starts with **opening balances only**: last year's balances brought forward in all 38 accounts
(34 college, 4 hostel), and no receipt, payment, budget, purchase or tender. Every desk starts from there.

## Run it

```
npm install
npm run dev
```

`npm run build` type-checks and builds the static site into `dist/`.
`npx tsx src/lib/engine.test.mjs` runs the accounting engine through its workflows. Its mid-year college and
hostel example data live in `src/lib/fixtures.ts`, which only the tests use.

Built with Vite, React, TypeScript, Tailwind CSS, Zustand, Framer Motion, Recharts and Three.js.
