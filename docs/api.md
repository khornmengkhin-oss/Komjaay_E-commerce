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
