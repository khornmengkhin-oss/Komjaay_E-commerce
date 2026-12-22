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
