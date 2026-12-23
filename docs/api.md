# API notes

Base path: `/api`

Route groups:

- `GET /products` — browse products
- `/auth` — registration, sign-in, sign-out, account status, and admin permission check
- `/cart` — view and update a cart
- `/orders` — create and review orders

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
- `POST /products` — create a product and its first package options. Admin only.
- `PUT /products/<product_id>` — edit product details and package options. Admin only.

The admin list includes inactive products and package options so they can be
edited or reactivated. Categories are read from the active seeded categories;
the catalog API does not create categories.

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

For a new product, omit `id` or send `null` for each new package option.
Existing package IDs must belong to the edited product. Include each saved
option that the form manages; omitted options are left unchanged. Prices are
whole numbers in Cambodian riel, package size is a positive whole number, and
stock is a non-negative whole number. Disabling a saved package keeps its
record and removes it from the public catalog. These writes require an admin
session; unauthenticated requests receive `401`, and customer requests receive
`403`.
