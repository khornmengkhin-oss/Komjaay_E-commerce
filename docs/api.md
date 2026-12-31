# API notes

Base path: `/api`

Route groups:

- `GET /products` — browse products
- `/business` — customer business applications and administrator reviews
- `/delivery-areas` — active customer delivery options and admin settings
- `/auth` — registration, sign-in, sign-out, account status, and admin permission check
- `/cart` — view and update a cart
- `/orders` — quote checkout, submit orders, view order history, and cancel eligible orders
- `/notifications` — list the signed-in account's notices and mark them read

## Authentication

Passwords are sent over the local development API as JSON and stored only as
Werkzeug password hashes. Successful sign-in returns a Flask session cookie;
Postman keeps that cookie for later requests to the same host.

| Method and path | Access | Request body | Success |
| --- | --- | --- | --- |
| `POST /auth/register` | Public | `{"login_name":"sokha","password":"long-password"}` | `201` and a customer user object |
| `POST /auth/login` | Public | `{"login_name":"sokha","password":"long-password"}` | `200` and a user object plus session cookie |
| `POST /auth/logout` | Public; clears any session | None | `200` |
| `GET /auth/current-user` | Signed in | None | `200` and the signed-in user’s role |
| `GET /auth/admin-check` | Admin | None | `200`; signed-in customers receive `403` |

Login names are unique without regard to letter case. They must contain 3–80
characters; passwords must contain 8–1024 characters. Registration always
creates a `customer`; only the seed script creates an `admin`.

Unauthenticated requests to a route protected by `login_required` get `401`.
Signed-in customers get `403` from a route protected by `admin_required`.
Admin and customer route handlers should use those decorators on the server;
showing or hiding a link in React is not an authorization check.
`GET /auth/admin-check` is a small route for proving the role check in Postman;
future admin actions should use the same `admin_required` decorator.

## Products

- `GET /products` — browse active products and options.
- `GET /products/admin` — list all products, options, and active categories. Admin only.
- `POST /products/categories` — create a product category. Admin only.
- `POST /products` — create a product and its first package options. Admin only.
- `PUT /products/<product_id>` — edit product details and package options. Admin only.
- `DELETE /products/<product_id>` — remove a product from the public shop. Admin only.
- `POST /products/bulk-remove` — remove multiple products from the public shop. Admin only.
- `GET /products/discount-tiers` — list quantity discount tiers. Admin only.
- `POST /products/discount-tiers` — add a threshold and discount to one option. Admin only.
- `PUT /products/discount-tiers/<tier_id>` — update a saved tier. Admin only.
- `DELETE /products/discount-tiers/<tier_id>` — remove a tier. Admin only.
- `GET /products/images/<filename>` — serve a saved product image.

The admin list includes inactive products and package options so they can be
edited or reactivated. Categories are read from active categories, and admins
can add one while editing a product.

Send `{"name":"Energy drinks"}` to `POST /products/categories`. Names are
trimmed, limited to 80 characters, and treated as unique without regard to
case.

Create and update requests use the same JSON shape:

```json
{
  "name": "Cola",
  "description": "Cola in a can",
  "category_id": 1,
  "stock_units": 36,
  "is_active": true,
  "options": [
    {
      "id": 1,
      "name": "Single can",
      "package_size": 1,
      "price": 1500,
      "is_active": true
    },
    {
      "id": null,
      "name": "Carton of 24",
      "package_size": 24,
      "price": 30000,
      "is_active": true
    }
  ]
}
```

To attach or replace a product image, send the same product JSON as the
`product` field of a `multipart/form-data` request and attach the file as
`image`. PNG, JPG, and WEBP images up to 5 MB are accepted. When no image is
attached to an update, the existing image stays in place. Image URLs are
included as `image_url` in both catalog responses; products without an uploaded
image can continue using the storefront's built-in product illustrations.

For a new product, omit `id` or send `null` for each new package option.
Existing package IDs must belong to the edited product. Include each saved
option that the form manages; omitted options are left unchanged. Prices are
whole numbers in Cambodian riel, package size is a positive whole number, and
stock is a non-negative whole number. Disabling a saved package keeps its
record and removes it from the public catalog. These writes require an admin
session; unauthenticated requests receive `401`, and customer requests receive
`403`.

Removing a product sets it inactive so it disappears from the public shop while
preserving past orders and the product’s saved details. Admins can find it with
the Inactive status filter and reactivate it from the editor.

For a bulk removal, send `{"product_ids":[1,2,3]}` to
`POST /products/bulk-remove`. The server validates every ID before applying the
change, so the selected products are removed together or none are changed.

### Quantity discount tiers

Create a tier with `{"option_id":2,"min_quantity":10,"discount_percent":5}`.
The minimum quantity must be a positive whole number. The percentage must be
greater than 0 and no more than 100. The database and API reject a repeated
`min_quantity` for the same option with `409`; the same threshold is allowed on
a different option. `GET /products/discount-tiers` returns the tier and its
product and package labels. The `/admin/discount-tiers` screen also offers
sample carton tiers of 10 packages at 5% and 20 packages at 10%.

## Cart

Each signed-in account has one saved cart. The cart API uses the Flask session
cookie set by `POST /auth/login`; all cart routes require sign-in. A cart line
is keyed by `option_id`, which is the packaging option ID returned by
`GET /products`. Adding the same option again increases its quantity. The
`PUT` route sets the quantity to the supplied value, and `DELETE` removes that
option. Quantity must be a positive whole number; remove a line with `DELETE`
instead of setting its quantity to zero.

| Method and path | Request body | Success |
| --- | --- | --- |
| `GET /cart` | None | `200` with this account’s cart |
| `POST /cart/items` | `{"option_id":1,"quantity":1}`; quantity is optional and defaults to `1` | `201` for a new line, `200` when increasing an existing line |
| `PUT /cart/items/<option_id>` | `{"quantity":3}` | `200` with the updated cart |
| `DELETE /cart/items/<option_id>` | None | `200` with the updated cart |

The server reads each option’s current price from the catalog and calculates
`line_subtotal`, `subtotal`, and `item_count` in the response. `item_count` is
the sum of line quantities. The request never supplies a price or subtotal.
Only active packaging options on active products in active categories can be
added. The cart response includes the current product and option names, package
size, unit price, quantity, and line subtotal for each saved line. Approved
business customers also receive eligible per-option discounts, `discount_total`,
and `discounted_subtotal` in the cart response.

Example Postman request to add one carton (sign in first and let Postman retain
the session cookie):

```http
POST /api/cart/items
Content-Type: application/json
```

```json
{
  "option_id": 2,
  "quantity": 1
}
```

Send the same request again and the returned line quantity should be `2`.
Then sign in as a different customer in another Postman session and call
`GET /api/cart`; that account gets a separate empty cart.

## Checkout quote

`POST /orders/quote` requires a signed-in customer and quotes that account's
saved cart using current catalog prices. Prices, quantities, discounts, and
totals come from the database; clients cannot submit them. Approved business
customers receive the highest eligible tier for each option, based on the total
package quantity for that option. The percentage applies to each matching cart
line once; tiers for different options do not stack. Line discounts round half
up to the currency's smallest supported unit. `delivery_address` is a plain
text address (up to 500 characters). Stock is measured in base units, so the
quote checks combined demand across every package option for each product. A
quote does not reserve stock; order creation must check it again.

| Method and path | Request body | Success |
| --- | --- | --- |
| `POST /orders/quote` | `{"fulfillment_method":"delivery","delivery_area_id":1,"delivery_address":"House 12, Street 310, BKK 1, Phnom Penh"}` | `200` with item lines, subtotal, discount total, delivery fee, and total |

For pickup, send `{"fulfillment_method":"pickup"}`. Pickup always has a zero
delivery fee and does not require an area or address. For delivery, choose an
active area ID from `GET /delivery-areas` and provide a nonblank address. An
empty cart, unavailable catalog item, or insufficient stock returns `409`;
invalid or missing fulfillment details return `400`.

Example delivery quote for one 30,000៛ carton in BKK 1 (IDs depend on the
local database):

```http
POST /api/orders/quote
Content-Type: application/json
```

```json
{
  "fulfillment_method": "delivery",
  "delivery_area_id": 1,
  "delivery_address": "House 12, Street 310, BKK 1, Phnom Penh"
}
```

```json
{
  "quote": {
    "fulfillment_method": "delivery",
    "items": [
      {
        "option_id": 2,
        "product_id": 1,
        "product_name": "Cola",
        "option_name": "Carton of 24",
        "package_size": 24,
        "unit_price": 30000,
        "quantity": 1,
        "units_required": 24,
        "line_subtotal": 30000,
        "discount_percent": 0,
        "discount_amount": 0,
        "line_total": 30000
      }
    ],
    "subtotal": 30000,
    "discount_total": 0,
    "delivery_fee": 5000,
    "total": 35000,
    "delivery_area": {"id": 1, "name": "BKK 1"},
    "delivery_address": "House 12, Street 310, BKK 1, Phnom Penh"
  }
}
```

With the same cart and address, choosing Tuol Kork (seeded fee 7,000៛) changes
the total to 37,000៛. Choosing pickup instead returns a 0៛ delivery fee and a
30,000៛ total.

## Order submission

`POST /orders` requires the complete quote returned by `/orders/quote` and a
customer-generated `checkout_key` (a UUID is suitable). The server recalculates
the quote while holding a write transaction. If prices, fees, package details,
or the cart changed, it returns `409` with the fresh quote and makes no order.
Review that quote, then submit it with the same key. When the quote still
matches, the server saves a Pending order and snapshots product and package
names, package sizes, unit prices, quantities, discounts, delivery fee, and
fulfillment details. It deducts stock in base units and clears the cart in that same
transaction.

| Method and path | Request body | Success |
| --- | --- | --- |
| `POST /orders` | `{"checkout_key":"b5d9...","quote":{...quote response...}}` | `201` with the saved order |

Example request using the quote above:

```http
POST /api/orders
Content-Type: application/json
```

```json
{
  "checkout_key": "b5d9b6f9-9640-4bf5-a83c-1369f12fbe4c",
  "quote": {
    "fulfillment_method": "delivery",
    "items": [
      {
        "option_id": 2,
        "product_id": 1,
        "product_name": "Cola",
        "option_name": "Carton of 24",
        "package_size": 24,
        "unit_price": 30000,
        "quantity": 1,
        "units_required": 24,
        "line_subtotal": 30000,
        "discount_percent": 0,
        "discount_amount": 0,
        "line_total": 30000
      }
    ],
    "subtotal": 30000,
    "discount_total": 0,
    "delivery_fee": 5000,
    "total": 35000,
    "delivery_area": {"id": 1, "name": "BKK 1"},
    "delivery_address": "House 12, Street 310, BKK 1, Phnom Penh"
  }
}
```

If the quote still matches, the response is `201` with `order`, including its
number, Pending status, saved line items, and agreed totals. Retrying the same
request returns that same order with `200` and `"replayed": true`; stock is
deducted only on the first successful submission. The key is unique per
customer, so each new checkout needs a new key. If the quote changes, the
response is `409` with `quote` containing the current totals and items; no
stock is reserved and the cart remains intact. An empty cart, unavailable
catalog item, or insufficient stock returns a clear `409` error.

## Customer order history

`GET /orders` requires a signed-in customer and returns only that account's
saved orders, newest first. Each order includes its number, status, fulfillment
choice, saved delivery details, line items, subtotal, discount total, and total.
Each line retains the applied percentage and rounded discount amount from when
the order was placed.

| Method and path | Access | Success |
| --- | --- | --- |
| `GET /orders` | Signed-in customer | `200` with an `orders` array |
| `POST /orders/<order_id>/cancel` | Signed-in customer | `200` with the updated order |

Customers can cancel only their own Pending orders. The server changes the
status to `Cancelled` and restores the reserved product units in the same
transaction. A repeat request or an attempt after confirmation returns `409`
without changing stock.

## Admin order processing

Administrators can view every order and advance it by one status at a time.
Customers receive `403`, and requests without a signed-in session receive
`401`. Each response includes the customer login name, saved order items and
totals, and saved delivery details when the order uses delivery.

| Method and path | Access | Request body | Success |
| --- | --- | --- | --- |
| `GET /orders/admin` | Admin | None | `200` with all orders, newest first |
| `PATCH /orders/<order_id>/status` | Admin | `{"status":"Confirmed"}` | `200` with the updated order |
| `POST /orders/admin/<order_id>/cancel` | Admin | `{"reason":"Customer requested cancellation"}` | `200` with the cancelled order |

The API enforces this fulfillment path:

- Both methods: `Pending` → `Confirmed` → `Packed`.
- Delivery: `Packed` → `Out for delivery` → `Completed`.
- Pickup: `Packed` → `Ready for pickup` → `Completed`.

The status request must name exactly the next step. An unknown status returns
`400`; a skipped step, a step from the other fulfillment path, or an update to
an already completed order returns `409`. For example, changing a Pending
delivery directly to Packed is rejected and leaves the order Pending.
`Cancelled` is a terminal status and cannot be set through this status endpoint;
use the cancellation endpoint so the reason and stock return are handled with it.

Admins can cancel Pending or Confirmed orders before packing and must provide a
nonblank reason of at most 500 characters. The reason is saved with the order.
Cancellation restores reserved product units atomically with the status change;
orders at Packed or later cannot be cancelled.

Example admin request after confirming the order:

```http
PATCH /api/orders/42/status
Content-Type: application/json
```

```json
{"status":"Packed"}
```

## Delivery areas

Delivery fees are whole-number Cambodian riel amounts. Public checkout reads
only active areas; administrators can list all areas, edit their name, fee,
and status, and deactivate an area without removing its saved record.

| Method and path | Access | Request body | Success |
| --- | --- | --- | --- |
| `GET /delivery-areas` | Public | None | `200` with an array of active areas only |
| `GET /delivery-areas/admin` | Admin | None | `200` with active and inactive areas |
| `POST /delivery-areas` | Admin | `{"name":"BKK 1","fee":5000,"is_active":true}` | `201` with the saved area |
| `PUT /delivery-areas/<area_id>` | Admin | Same area fields | `200` with the saved area |
| `DELETE /delivery-areas/<area_id>` | Admin | None | `200`; sets `is_active` to false |

Area names are required, limited to 120 characters, and unique without regard
to case. Fees must be non-negative whole numbers. The admin list includes
inactive records so they can be edited or reactivated. The demo seed adds BKK 1
at 5,000៛ and Tuol Kork at 7,000៛.

## Business applications

Customers can submit one Pending business application at a time. Rejected
customers can apply again with updated details; Approved customers cannot
submit another application. Reviewing an application does not expose another
customer's private application through the customer routes.

| Method and path | Access | Request body | Success |
| --- | --- | --- | --- |
| `GET /business/application` | Signed-in customer | None | `200` with the customer's latest application or `null` |
| `POST /business/application` | Signed-in customer | Company, contact, phone, and address fields | `201` with a new Pending application |
| `GET /business/admin/applications` | Admin | None | `200` with Pending applications, oldest first |
| `PATCH /business/admin/applications/<application_id>/review` | Admin | `{"decision":"Approved"}` or `{"decision":"Rejected","reason":"Please confirm your address."}` | `200` with the reviewed application |

The administrator's account ID is saved as `reviewed_by`, with a review
timestamp. Rejection requires a nonblank reason of up to 1,000 characters;
the reason and reviewer name are included in the customer's application
response. A review can only change a Pending application. A second review gets
`409`; a missing application gets `404`. Admin routes return `401` without a
session and `403` for customer accounts.

## Notifications

The notification API returns one list for both customers and administrators.
Every row belongs to a single recipient and can link to an order or business
application. A signed-in account cannot read or update another account's notice.

| Method and path | Access | Request body | Success |
| --- | --- | --- | --- |
| `GET /notifications` | Signed in | None | `200` with that account's newest notices first |
| `PATCH /notifications/<notification_id>/read` | Signed in | None | `200` with the notice marked read; `404` when it is not owned by the account |

New orders notify the customer and active administrators. Order status changes
notify the customer; customer cancellations notify the customer and active
administrators. Business submissions notify active administrators, and review
decisions notify the applicant.

## Day 21 demo route check

The fresh-demo walkthrough was verified against the `day21-handin.sqlite3`
database. `GET /api/health` and the Vite-proxied `/api/health` returned `200`;
`GET /api/products` returned both seeded beverages. Customer sign-in, cart
updates, checkout quotes, and order submission worked for pickup and delivery.
The approved business quote returned the 5% tier at 10 cartons. The admin order
route returned both saved demo orders, and the admin notification route returned
both linked placement notices. The exact steps and totals are in
[`docs/demo-walkthrough.md`](demo-walkthrough.md).
