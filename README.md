# Komjaay E-Commerce

Komjaay is a solo full-stack project for selling packaged beverages from one shop. Customers can order for shop pickup or delivery in supported areas of Phnom Penh. The shop can also approve business customers for quantity discounts.

**Version 1 is in development.** The features below describe the planned first release. The setup section shows when each command becomes available.

## Contents

- [Version 1 features](#version-1-features)
- [Technology stack](#technology-stack)
- [Project structure](#project-structure)
- [Run locally](#run-locally)
- [Order and pricing rules](#order-and-pricing-rules)
- [API overview](#api-overview)
- [Test the main flows](#test-the-main-flows)
- [Development roadmap](#development-roadmap)
- [Troubleshooting](#troubleshooting)

## Version 1 features

| User | What they can do |
| --- | --- |
| Visitor | Browse and search active beverages, see package sizes and prices, and check availability. |
| Customer | Create an account, save a cart, choose delivery or pickup, review the total, place an order, and view order updates. A customer can cancel their own order while it is Pending. |
| Approved business customer | Use the same customer account with quantity discounts on eligible items. Customers apply by submitting their business details for admin review. |
| Administrator | Manage beverages, packaging, stock, delivery areas, and discount tiers. Review business applications, manage orders, and coordinate company riders directly. |

Checkout saves the order amount and fulfillment status. Customers and admins receive in-app notifications. The admin coordinates riders directly and records delivery updates in the admin screen.

Later releases can add payment tracking, online payment integration, a rider portal, and live delivery tracking.

## Technology stack

| Part | Tools | Purpose |
| --- | --- | --- |
| Frontend | React, JavaScript, plain CSS, Vite | Build the customer and admin screens. |
| Backend | Python and Flask | Provide a JSON API and apply order, stock, pricing, and permission rules. |
| Database | SQLite via Python `sqlite3` | Save products, accounts, carts, orders, and notifications. |
| Development | Git, Postman, browser DevTools | Track changes and verify the frontend and API. |

React calls Flask through `/api` routes. Flask reads or writes SQLite and sends the result back to React. For example, the catalog makes a `GET /api/products` request and displays the products Flask returns.

## Project structure

Folders and files are added as each feature is built. This layout follows the daily file guide.

```text
komrerk-ecommerce/
├── README.md
├── .gitignore
├── docs/
│   ├── api.md                     # Route notes and request examples
│   └── test-checklist.md           # Pass/fail checks for the demo
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── vite.config.js             # Local /api proxy
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── styles.css
│       ├── api/client.js          # Shared API request helper
│       ├── components/            # Reusable UI pieces
│       └── pages/                 # Customer, admin, and account screens
└── backend/
    ├── requirements.txt
    ├── seed.py                    # Sample data for local development
    ├── app/
    │   ├── __init__.py            # Creates the Flask app and connects routes
    │   ├── db.py                  # Opens SQLite connections
    │   ├── schema.sql             # Defines the database tables
    │   ├── routes/                # Flask API routes
    │   └── services/              # Pricing, ordering, and notification rules
    ├── tests/                     # Backend tests as they are added
    └── instance/                 # Generated local SQLite database
```

## Run locally

### Prerequisites

- Node.js and npm. Use a [Node.js version supported by Vite](https://vite.dev/guide/). Node.js 22.12 or later on the 22.x line is a suitable starting point for the Vite starter.
- Python 3.11 or later is the suggested development baseline. Python supplies `sqlite3`.
- Git to get the code. Postman is optional for checking the API.

### 1. Open the project

Open your existing Komrerk folder in VS Code. For a fresh copy, clone the repository with a GitHub account that has access.

```bash
git clone https://github.com/khornmengkhin-oss/komrerk-ecommerce.git
cd komrerk-ecommerce
```

For Day 1, reuse your existing Vite frontend. To create it in a new `frontend/` folder, run this from the repository root.

```bash
npm create vite@latest frontend -- --template react
```

Add `backend/requirements.txt` with Flask as a dependency and create the Flask app in `backend/app/__init__.py` as described in the daily file guide.

### 2. Start Flask in Terminal 1

Run these commands from the repository root on macOS or Linux. Create the virtual environment once.

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
export KOMRERK_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
python -m flask --app app init-db
python seed.py
python -m flask --app app run --debug --port 5000
```

On Windows PowerShell, run these commands from the repository root.

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:KOMRERK_SECRET_KEY = (& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))")
.\.venv\Scripts\python.exe -m flask --app app init-db
.\.venv\Scripts\python.exe seed.py
.\.venv\Scripts\python.exe -m flask --app app run --debug --port 5000
```

Flask should show a local address such as `http://127.0.0.1:5000`. These commands use Flask’s [local development server](https://flask.palletsprojects.com/en/stable/server/).

### 3. Start React in Terminal 2

Open a second terminal at the repository root. Run this once `frontend/package.json` exists.

```bash
cd frontend
npm install
npm run dev
```

Open the address printed by Vite, usually `http://localhost:5173`. Set the [Vite development proxy](https://vite.dev/config/server-options#server-proxy) in `frontend/vite.config.js` to send `/api` requests to `http://127.0.0.1:5000`.

### 4. Check the connection

After adding the Day 1 health route, open `http://127.0.0.1:5000/api/health` in a browser or send `GET /api/health` in Postman. An example response is `{"status":"ok"}`. The React page should show **Backend connected** when its API request succeeds.

### 5. Create the database and add demo data

Day 1 uses the health route alone. From Day 2 onward, the app uses `backend/app/schema.sql` to create tables and `backend/seed.py` to add sample data.

Step 2 already runs this setup before starting Flask. To repeat setup from `backend/`, use the following commands with the virtual environment active and `KOMRERK_SECRET_KEY` set.

```bash
python -m flask --app app init-db
python seed.py
```

Store the generated database at `backend/instance/komrerk.sqlite3`. The setup command creates missing tables and preserves existing data. After `init-db`, `python seed.py` adds the sample drinks and one local demo admin. The default demo admin is `demo-admin` with password `LocalDemoAdmin-ChangeMe-2026`; it is for local learning only. You can set `KOMRERK_DEMO_ADMIN_PASSWORD` before seeding to choose another password. Register a separate customer account through the API when checking customer permissions.

### Local configuration

| Setting | Development value or purpose |
| --- | --- |
| Flask API address | `http://127.0.0.1:5000` |
| Vite frontend address | Read the address in Terminal 2, usually `http://localhost:5173`. |
| SQLite file | `backend/instance/komrerk.sqlite3` |
| `KOMRERK_SECRET_KEY` | Required random secret used to sign Flask session cookies. |

Flask requires `KOMRERK_SECRET_KEY` before it starts. Keep the same value in the terminal where you run `init-db` and `seed.py`; if you open a new terminal, set it there too.

**macOS or Linux** with the virtual environment active

```bash
export KOMRERK_SECRET_KEY="$(python -c 'import secrets; print(secrets.token_hex(32))')"
```

**Windows PowerShell** from `backend/`

```powershell
$env:KOMRERK_SECRET_KEY = (& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))")
```

Keep the session secret, local database, `.venv/`, and `node_modules/` out of Git. Keep the schema, seed script, and dependency files in Git so another developer can recreate the local setup.

## Order and pricing rules

### Packaging and checkout

- Stock is counted in base units. Two 24-can cartons reserve 48 cans from that beverage’s stock.
- Approved business customers get the highest eligible quantity discount for each packaging option. A 10-carton threshold counts cartons. Pending and rejected applicants use retail pricing.
- Delivery requires an active delivery area and a complete address. Pickup has a zero delivery fee.
- The backend recalculates the total as **item subtotal − eligible discounts + delivery fee**. If it changes before submission, the customer reviews the new total before placing the order.
- An order stores the agreed prices, discounts, and delivery fee. Saving the order, reserving stock, and clearing the cart happen together. Retrying the same submission returns the existing order.

### Fulfillment and cancellation

| Method | Status order |
| --- | --- |
| Shop pickup | Pending → Confirmed → Packed → Ready for pickup → Completed |
| Delivery | Pending → Confirmed → Packed → Out for delivery → Completed |

Customers can cancel their own Pending orders. Admins can cancel eligible orders before completion and record the reason. Cancellation before packing restores reserved stock once. After packing, the admin adjusts only usable stock. Completed means the customer received the order.

## API overview

These are the routes named in the development plan and daily file guide. Add request and response examples to `docs/api.md` as each route is built.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | Check that Flask is running. |
| `GET /api/products` | Public | List active beverages and packaging options. |
| `GET /api/products/admin` | Admin | List all catalog items, package options, and active categories. |
| `POST /api/products/categories` | Admin | Create a product category for catalog items. |
| `POST /api/products` | Admin | Create a beverage and its package options. |
| `PUT /api/products/<product_id>` | Admin | Edit a beverage, stock, status, and package options. |
| `DELETE /api/products/<product_id>` | Admin | Remove a beverage from the public shop while preserving order history. |
| `POST /api/products/bulk-remove` | Admin | Remove selected beverages from the public shop together. |
| `POST /api/auth/register` | Public | Create a customer account. |
| `POST /api/auth/login` | Public | Sign in and receive a Flask session cookie. |
| `POST /api/auth/logout` | Public | Clear the current session cookie. |
| `GET /api/auth/current-user` | Signed in | Return the signed-in user and role. |
| `GET /api/auth/admin-check` | Admin | Demonstrate that customers are rejected by an admin-only route. |
| `POST /api/orders/quote` | Signed-in customer | Calculate the cart total for delivery or pickup. |
| `POST /api/orders` | Signed-in customer | Save the reviewed order and reserve stock. |
| `GET /api/orders` | Signed-in customer | Show that customer’s orders. |

Flask checks the signed-in user and their role before protected operations. The admin link in React helps with navigation. Permission checks happen in Flask.

### Try sign-in in Postman

Use the same base host (`http://127.0.0.1:5000`) for each request so Postman reuses the Flask session cookie.

1. Create a customer with `POST /api/auth/register`. In **Body → raw → JSON**, send:

   ```json
   {"login_name":"sokha","password":"sample-password-123"}
   ```

2. Sign in with `POST /api/auth/login` and the same JSON. Postman saves the session cookie from the response.
3. Send `GET /api/auth/current-user`. The response should show `"role":"customer"`.
4. Send `GET /api/auth/admin-check`. A customer should receive `403`.
5. Send `POST /api/auth/logout`, then repeat the current-user request. It should receive `401`.
6. Sign in as the seeded `demo-admin` and repeat `/api/auth/admin-check`. It should receive `200`.

Postman’s cookie manager shows whether the session cookie was stored. Do not copy the cookie into the JSON body; Postman sends it automatically for the same host.

## Test the main flows

Use demo data. Check API responses in Postman and repeat the flows in the browser. Record the results in `docs/test-checklist.md`.

### Day 5: Register, sign in, and sign out in the browser

Start Flask using step 2 under [Run locally](#run-locally). In a second terminal, start the React app from the project root:

```bash
cd frontend
npm run dev
```

Open the Vite address, usually `http://localhost:5173/register`, and follow this flow:

1. Create an account with a 3–80 character account name and a password of at least 8 characters.
2. Follow the confirmation link to `/signin` and sign in with the account you just created.
3. Refresh the page. Your account name should still appear in the header because Flask restores the session from its browser cookie.
4. Click **Sign out**. The header should return to the signed-out state.
5. To see the **Admin** link, sign in as the seeded `demo-admin` account. The local default password is `LocalDemoAdmin-ChangeMe-2026` unless you changed `KOMRERK_DEMO_ADMIN_PASSWORD` before seeding.

The Admin link opens catalog management. Admins can add or edit products, stock, package prices, and active status; saved changes flow through to the public catalog.

| Check | Expected result |
| --- | --- |
| Retail pickup | A customer can place an order with a zero delivery fee. The admin can mark it Ready for pickup and then Completed. |
| Delivery fee | Two active areas can return different fees. An inactive area is unavailable at checkout. |
| Approved business delivery | An approved buyer receives the right tier for the selected package and quantity. A Pending applicant pays the retail price. |
| Stock and duplicate submit | Two 24-can cartons reserve 48 cans. A repeat submission returns the original order and deducts stock once. |
| Last available stock | If two customers request the last available units, the backend accepts at most one order for those units. |
| Cancellation | A customer can cancel their Pending order. Confirmed orders require admin action. Stock returns once when cancelled before packing. |
| Permissions and price history | A customer sees their own orders, and the API rejects attempts to access admin operations. Changing a tier or fee leaves previously saved totals unchanged. |

For the final demo, start from a fresh sample database and show **one retail pickup** and **one approved business delivery**.

## Development roadmap

| Week | Goal |
| --- | --- |
| Week 1 | Connect React, Flask, and SQLite. Build the catalog, login, admin stock editing, and saved cart API. |
| Week 2 | Build the cart screen, area fees, checkout, order submission, admin status changes, and cancellation. |
| Week 3 | Add B2B application and approval, quantity discounts, and notifications. Test both order flows and prepare the demo. |

Use the **SRS revision 1.2** for requirements, the **ERD for revision 1.2** for database relationships, the **21-Day Development Plan** for the schedule, and the **Daily File Guide** for the files to work on each day.

## Troubleshooting

| Problem | First thing to check |
| --- | --- |
| npm cannot find `package.json` | Run the npm commands from `frontend/`. |
| Flask cannot import `app` | Run Flask from `backend/`, use the virtual environment, and verify `backend/app/__init__.py` exists. |
| React cannot reach `/api/health` | Call the Flask address directly first. If it works, check the port and `/api` proxy in `vite.config.js`. |
| SQLite says a table is missing | Check the configured database path and run setup after the matching tables have been added to `schema.sql`. |
| The catalog is empty | Run the demo seed script and verify that the sample drinks and packaging options are active. |

## Project owner

Mengkhin develops Komrerk as a solo software engineering and portfolio project.
