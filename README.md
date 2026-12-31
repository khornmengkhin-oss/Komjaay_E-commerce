# Komjaay E-Commerce

Komjaay is a full-stack beverage shop demo. Customers can browse drinks, save a
cart, choose pickup or delivery, and follow orders. Approved business customers
receive quantity discounts. Administrators manage the catalog, stock, delivery
areas, business applications, and order fulfillment.

## What is included

- Customer registration, sign-in, saved carts, checkout quotes, and order history.
- Retail pickup and area-based delivery with fees recalculated at submission.
- Stock reservation, duplicate-submit protection, and cancellation before packing.
- Business applications, administrator review, and per-package discount tiers.
- Account-scoped in-app notifications for order and business application events.
- Administrator catalog, delivery-area, discount, and order screens.

## Technology

| Part | Tools |
| --- | --- |
| Frontend | React, JavaScript, CSS, Vite |
| Backend | Python, Flask, SQLite |
| Tests | Python `unittest`, Flask test client |

The React app calls Flask through `/api`. The Vite development server proxies
those requests to Flask. SQLite stores the catalog, accounts, carts, orders,
business applications, discount tiers, and notifications.

## Project layout

```text
.
├── README.md
├── docs/
│   ├── api.md
│   ├── demo-walkthrough.md
│   └── test-checklist.md
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── api/client.js
│       ├── components/
│       └── pages/
└── backend/
    ├── requirements.txt
    ├── seed.py
    ├── app/
    │   ├── schema.sql
    │   ├── routes/
    │   └── services/
    └── tests/
```

## Run your existing local website on port 5173

Use this for the regular local shop and its existing catalog, accounts, orders,
and carts. It selects `backend/instance/komrerk.sqlite3`; do not run `init-db`
or `seed.py` for this database.

### 1. Start Flask

In a terminal on macOS or Linux:

```bash
cd backend
source .venv/bin/activate
export KOMRERK_DATABASE="$PWD/instance/komrerk.sqlite3"
export KOMRERK_SECRET_KEY="${KOMRERK_SECRET_KEY:-$(python -c 'import secrets; print(secrets.token_hex(32))')}"
python -m flask --app app run --debug --host 127.0.0.1 --port 5001
```

Keep this terminal running. If the virtual environment has not been created
yet, run `python3 -m venv .venv` and `python -m pip install -r requirements.txt`
from `backend` first.

### 2. Start React

Open a second terminal:

```bash
cd frontend
VITE_API_PROXY_TARGET=http://127.0.0.1:5001 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open `http://localhost:5173`. The `--strictPort` option makes Vite stop with an
error if port 5173 is occupied instead of silently moving to 5174.

## Run the fresh demo

### Requirements

- Python 3.11 or newer
- Node.js 22.12 or newer and npm
- Git

### 1. Prepare a clean demo database and start Flask

Run these commands from the repository root on macOS or Linux. The demo uses a
separate `backend/instance/day21-handin.sqlite3` file, so it leaves the regular
local database alone.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
export KOMRERK_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
export KOMRERK_DATABASE="$PWD/instance/day21-handin.sqlite3"
python -m flask --app app init-db
python seed.py
python -m flask --app app run --debug --port 5001
```

If you are resetting this demo database, stop Flask first and remove only this
demo file before running `init-db` again:

```bash
rm -f instance/day21-handin.sqlite3
```

On Windows PowerShell, run from the repository root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:KOMRERK_SECRET_KEY = (& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))")
$env:KOMRERK_DATABASE = Join-Path (Get-Location) "instance\day21-handin.sqlite3"
.\.venv\Scripts\python.exe -m flask --app app init-db
.\.venv\Scripts\python.exe seed.py
.\.venv\Scripts\python.exe -m flask --app app run --debug --port 5001
```

Flask listens at `http://127.0.0.1:5001`. Check
`http://127.0.0.1:5001/api/health`; it should return `{"status":"ok"}`.
Keep `KOMRERK_SECRET_KEY` and `KOMRERK_DATABASE` set in the Flask terminal.

### 2. Start React

Open a second terminal at the repository root. On macOS or Linux:

```bash
cd frontend
npm ci
VITE_API_PROXY_TARGET=http://127.0.0.1:5001 npm run dev -- --host 127.0.0.1 --port 5174
```

In Windows PowerShell:

```powershell
cd frontend
npm ci
$env:VITE_API_PROXY_TARGET = "http://127.0.0.1:5001"
npm run dev -- --host 127.0.0.1 --port 5174
```

Open `http://127.0.0.1:5174`. The proxy target defaults to port 5000 when
`VITE_API_PROXY_TARGET` is not set.

### 3. Demo accounts and sample data

`backend/seed.py` adds accounts only when their login names are missing. It
does not replace saved passwords or overwrite existing products, fees, or
discount tiers. These default credentials are for a local demo database only:

| Role | Login | Password | Starting state |
| --- | --- | --- | --- |
| Administrator | `demo-admin` | `LocalDemoAdmin-ChangeMe-2026` | Can manage the shop and review orders and applications |
| Retail customer | `demo-retail` | `LocalDemoRetail-ChangeMe-2026` | Regular retail pricing |
| Business customer | `demo-business` | `LocalDemoBusiness-ChangeMe-2026` | Approved business application |

Set `KOMRERK_DEMO_ADMIN_LOGIN`, `KOMRERK_DEMO_ADMIN_PASSWORD`,
`KOMRERK_DEMO_RETAIL_LOGIN`, `KOMRERK_DEMO_RETAIL_PASSWORD`,
`KOMRERK_DEMO_BUSINESS_LOGIN`, or `KOMRERK_DEMO_BUSINESS_PASSWORD` before
running `seed.py` to use different local demo credentials. Seeded passwords
are not reset on a later run.

The seed contains:

- **Mekong Cola:** carton of 24 for 30,000៛ and pack of 6 for 8,500៛.
- **Phnom Penh Spring Water:** pack of 12 for 9,000៛.
- **Delivery areas:** BKK 1 at 5,000៛ and Tuol Kork at 7,000៛.
- **Business discounts:** Mekong Cola carton orders receive 5% at 10 cartons
  and 10% at 20 cartons for the approved demo business account.

The 24-can carton option has enough stock for repeated local walkthroughs. If
you change demo data and need the original state again, recreate the demo
database using the reset command above.

## Demo walkthrough

Follow [the retail pickup and approved B2B delivery walkthrough](docs/demo-walkthrough.md).
It shows the expected quote amounts and where to verify the saved orders and
notifications. The main expected totals are:

- Retail customer: one carton pickup, **30,000៛ total** with no delivery fee.
- Approved business customer: ten cartons delivered to BKK 1, **290,000៛ total**
  (300,000៛ subtotal − 15,000៛ discount + 5,000៛ delivery).

## Order and pricing rules

- Stock is counted in base units. Two 24-can cartons reserve 48 cans.
- An approved business customer gets the highest eligible tier for each
  packaging option. Tiers for different options do not stack.
- Pickup has no delivery fee. Delivery requires an active area and address.
- The server recalculates prices, discounts, delivery fees, and stock when the
  order is submitted. If the quote changed, the customer must review it again.
- Saving an order, reserving stock, clearing the cart, and creating placement
  notifications happen in one database transaction. Repeating the same checkout
  key returns the original order.
- Customers can cancel their own Pending orders. Administrators can cancel
  Pending or Confirmed orders before packing; reserved stock returns once.

Pickup status path: `Pending → Confirmed → Packed → Ready for pickup → Completed`.

Delivery status path: `Pending → Confirmed → Packed → Out for delivery → Completed`.

## Test and build

Run the backend suite from `backend/`:

```bash
.venv/bin/python -m unittest discover -s tests -v
```

On Windows, use:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Build the frontend from `frontend/`:

```bash
npm ci
npm run build
```

The tests cover authentication, business reviews, approved B2B discount
pricing, retail pickup, changed delivery fees, duplicate submits, stock
contention, cancellations, and notifications. See the
[pass/fail checklist](docs/test-checklist.md) for current results.

## API documentation

See [docs/api.md](docs/api.md) for request bodies, success responses, and
access rules for the Flask routes.

## Troubleshooting

| Problem | Check |
| --- | --- |
| Flask cannot import `app` | Run Flask from `backend/` and activate its `.venv`. |
| Flask refuses to start | Set `KOMRERK_SECRET_KEY` in the Flask terminal. |
| React cannot reach Flask | Check `/api/health`, the Flask port, and `VITE_API_PROXY_TARGET`. |
| Catalog is empty | Run `init-db` and `python seed.py` against the intended `KOMRERK_DATABASE`. |
| A seeded password does not work | Seed does not replace an existing account password; use a fresh demo database or the saved password. |
| `npm` cannot find `package.json` | Run npm commands from `frontend/`. |

## Project owner

Mengkhin develops Komjaay as a solo software engineering and portfolio project.
