# Day 21 demo walkthrough

Start with the fresh demo database and both servers using the commands in the
README. These steps assume no one has changed the seeded prices, stock, fees,
or discount tiers.

## 1. Retail pickup

1. Open the shop at `http://127.0.0.1:5174/signin` and sign in as
   `demo-retail` with `LocalDemoRetail-ChangeMe-2026`.
2. Open **Mekong Cola**, choose **Carton of 24**, and add one carton.
3. Open the cart and continue to checkout. Choose **Pickup**.
4. Confirm the quote shows a 30,000៛ subtotal, 0៛ delivery fee, and 30,000៛
   total. Submit the order.
5. Open **My orders**. The new order should appear with Pending status and a
   placement notification should appear in **Notifications**.

## 2. Approved B2B delivery

1. Sign out, then sign in as `demo-business` with
   `LocalDemoBusiness-ChangeMe-2026`.
2. Open **Business** and confirm the application is Approved.
3. Add 10 **Carton of 24** packages of Mekong Cola to the cart.
4. Continue to checkout and choose delivery to **BKK 1**. Enter
   `12 Street 240, Phnom Penh` as the address.
5. Confirm the quote shows a 300,000៛ subtotal, 15,000៛ business discount,
   5,000៛ delivery fee, and 290,000៛ total. Submit the order.
6. Open **My orders** and confirm the saved delivery method and 290,000៛ total.
   The order placement notification should link back to the saved order.

## 3. Administrator review

1. Sign out and sign in as `demo-admin` with
   `LocalDemoAdmin-ChangeMe-2026`.
2. Open **Notifications** and confirm both new orders are listed for the admin
   account. Mark one as read and confirm its status changes to Read.
3. Open **Admin → Orders** and confirm the pickup and delivery orders appear
   with their saved totals. The Pending count should include both orders.
4. Open either order to advance its fulfillment status. The customer account
   receives a status notification.

If the shown values differ, check that the business application is Approved,
the seed ran against the same `KOMRERK_DATABASE` used by Flask, and the demo
prices and tiers have not been edited. For a clean repeat, stop Flask, remove
`backend/instance/day21-handin.sqlite3`, then run `init-db` and `seed.py` again.
