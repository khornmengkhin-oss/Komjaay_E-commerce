# Manual test checklist

## Customer
- [ ] Browse the product catalog.
- [ ] Add and remove items in the cart.
- [ ] Review totals and delivery fees at checkout.
- [ ] Place an order and view it in My Orders.

## Admin
- [ ] Create or update products and stock.
- [ ] Review incoming orders.
- [ ] Review B2B account approval requests.

## Authentication
- [ ] Register a customer; confirm the password is not returned in the response.
- [ ] Sign in, then call `/api/auth/current-user` and confirm it returns the role.
- [ ] Sign out, then confirm `/api/auth/current-user` returns `401`.
- [ ] Sign in as a customer and confirm a route protected by `admin_required` returns `403`.
- [ ] Disable an account in the database and confirm its existing session is rejected.

## Day 19: In-app notifications
- [x] Customer and admin accounts use the same notifications list; each account only receives its own notices.
- [x] Each notice can be marked read; a different account cannot read or update it.
- [x] Order placement, status changes, customer cancellation, B2B submission, and B2B review create linked notices.
- [x] New notice links open the matching order or business application view.

## Day 20: Order-flow pass/fail record
- [x] Retail pickup: order saves with no delivery fee.
- [x] B2B delivery: approved buyer's discount, delivery fee, and final total are saved (covered in `test_discount_pricing.py`).
- [x] Changed delivery fee: checkout returns the updated quote and saves no stale order.
- [x] Duplicate submit: retry returns the original order and creates no duplicate order or notice.
- [x] Last stock: two buyers can quote the final unit, but only one order is saved.
- [ ] Phone-width visual check: not run because the browser access host was unavailable.
- [x] Admin summary shows Pending and Completed counts plus completed-order value.

Automated verification: backend suite passed (31 tests) with `backend/.venv/bin/python -m unittest discover -s tests -v`; frontend production build passed with `npm run build`.

## Day 21: Fresh demo hand-in
- [x] Fresh `backend/instance/day21-handin.sqlite3` initialized and seeded without touching the default local database.
- [x] Seed verified: 3 demo accounts, 2 categories, 2 beverages, 3 package options, 2 delivery areas, 2 discount tiers, and an Approved business application.
- [x] Seed rerun kept account and catalog counts stable.
- [x] Retail pickup submitted against the fresh database: 30,000៛ subtotal, 0៛ delivery, 30,000៛ total.
- [x] Approved B2B delivery submitted against the fresh database: 300,000៛ subtotal, 15,000៛ discount, 5,000៛ delivery, 290,000៛ total.
- [x] Admin API returned both orders and both linked placement notifications.
- [x] Flask health endpoint and Vite `/api` proxy returned `200` against the demo database.
- [x] Setup, sample accounts, expected totals, and reset instructions are in `README.md`; the step-by-step demo is in `docs/demo-walkthrough.md`.

Day 21 verification passed with `backend/.venv/bin/python -m unittest discover -s tests -v`, `npm run build`, and a fresh-database API walkthrough.
