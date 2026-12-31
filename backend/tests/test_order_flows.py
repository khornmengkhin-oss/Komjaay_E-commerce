"""Regression checks for checkout race and pricing changes."""

import tempfile
import unittest
from pathlib import Path

from app import create_app
from app.db import get_db, init_db


class OrderFlowTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database_path = str(Path(self.temp_dir.name) / "order-flows.sqlite3")
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "order-flow-test-secret",
                "DATABASE": database_path,
            }
        )
        with self.app.app_context():
            init_db()
            db = get_db()
            db.executemany(
                "INSERT INTO users (id, login_name, password_hash, role) "
                "VALUES (?, ?, 'unused', ?)",
                [
                    (1, "buyer-one", "customer"),
                    (2, "buyer-two", "customer"),
                    (3, "admin-one", "admin"),
                ],
            )
            db.execute("INSERT INTO categories (id, name) VALUES (1, 'Beverages')")
            db.execute(
                "INSERT INTO products (id, category_id, name, stock_units) "
                "VALUES (1, 1, 'Test beverage', 10)"
            )
            db.execute(
                "INSERT INTO product_options "
                "(id, product_id, name, package_size, price) "
                "VALUES (1, 1, 'Single bottle', 1, 1000)"
            )
            db.execute(
                "INSERT INTO delivery_areas (id, name, fee) "
                "VALUES (1, 'BKK 1', 1500)"
            )
            db.commit()
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def signed_in_client(self, user_id):
        client = self.app.test_client()
        with client.session_transaction() as session:
            session["user_id"] = user_id
        return client

    def set_cart_quantity(self, user_id, quantity):
        with self.app.app_context():
            db = get_db()
            db.execute("INSERT INTO carts (user_id) VALUES (?)", (user_id,))
            cart_id = db.execute(
                "SELECT id FROM carts WHERE user_id = ?", (user_id,)
            ).fetchone()["id"]
            db.execute(
                "INSERT INTO cart_items (cart_id, option_id, quantity) "
                "VALUES (?, 1, ?)",
                (cart_id, quantity),
            )
            db.commit()

    def quote(self, client, method="pickup"):
        payload = {"fulfillment_method": method}
        if method == "delivery":
            payload.update(
                {
                    "delivery_area_id": 1,
                    "delivery_address": "12 Street 310, Phnom Penh",
                }
            )
        response = client.post("/api/orders/quote", json=payload)
        self.assertEqual(response.status_code, 200)
        return response.json["quote"]

    def submit(self, client, key, quote):
        return client.post(
            "/api/orders",
            json={"checkout_key": key, "quote": quote},
        )

    def test_retail_pickup_can_be_replayed_without_duplicate_order(self):
        self.set_cart_quantity(1, 2)
        buyer = self.signed_in_client(1)
        quote = self.quote(buyer)

        first = self.submit(buyer, "pickup-retry-key", quote)
        replay = self.submit(buyer, "pickup-retry-key", quote)

        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.json["order"]["fulfillment_method"], "pickup")
        self.assertEqual(first.json["order"]["delivery_fee"], 0)
        self.assertEqual(replay.status_code, 200)
        self.assertTrue(replay.json["replayed"])
        self.assertEqual(replay.json["order"]["id"], first.json["order"]["id"])
        with self.app.app_context():
            count = get_db().execute(
                "SELECT COUNT(*) AS count FROM orders WHERE user_id = 1"
            ).fetchone()["count"]
        self.assertEqual(count, 1)
        self.assertEqual(len(buyer.get("/api/notifications").json["notifications"]), 1)
        admin = self.signed_in_client(3)
        self.assertEqual(len(admin.get("/api/notifications").json["notifications"]), 1)

    def test_changed_delivery_fee_returns_fresh_quote_before_order_save(self):
        self.set_cart_quantity(1, 1)
        buyer = self.signed_in_client(1)
        old_quote = self.quote(buyer, "delivery")
        with self.app.app_context():
            get_db().execute(
                "UPDATE delivery_areas SET fee = 2300 WHERE id = 1"
            )
            get_db().commit()

        changed = self.submit(buyer, "delivery-fee-key", old_quote)

        self.assertEqual(changed.status_code, 409)
        self.assertEqual(changed.json["quote"]["delivery_fee"], 2300)
        with self.app.app_context():
            count = get_db().execute("SELECT COUNT(*) AS count FROM orders").fetchone()["count"]
        self.assertEqual(count, 0)

        retried = self.submit(buyer, "delivery-fee-key", changed.json["quote"])
        self.assertEqual(retried.status_code, 201)
        self.assertEqual(retried.json["order"]["delivery_fee"], 2300)
        self.assertEqual(retried.json["order"]["total"], 3300)

    def test_only_one_buyer_can_take_the_last_stock(self):
        self.set_cart_quantity(1, 1)
        self.set_cart_quantity(2, 1)
        with self.app.app_context():
            get_db().execute("UPDATE products SET stock_units = 1 WHERE id = 1")
            get_db().commit()

        first_buyer = self.signed_in_client(1)
        second_buyer = self.signed_in_client(2)
        first_quote = self.quote(first_buyer)
        second_quote = self.quote(second_buyer)

        winner = self.submit(first_buyer, "last-stock-one", first_quote)
        blocked = self.submit(second_buyer, "last-stock-two", second_quote)

        self.assertEqual(winner.status_code, 201)
        self.assertEqual(blocked.status_code, 409)
        self.assertIn("Not enough stock for Test beverage", blocked.json["error"])
        with self.app.app_context():
            row = get_db().execute(
                "SELECT stock_units, (SELECT COUNT(*) FROM orders) AS order_count "
                "FROM products WHERE id = 1"
            ).fetchone()
        self.assertEqual(row["stock_units"], 0)
        self.assertEqual(row["order_count"], 1)

    def test_order_status_and_customer_cancellation_notify_the_right_accounts(self):
        self.set_cart_quantity(1, 1)
        buyer_one = self.signed_in_client(1)
        order_one = self.submit(buyer_one, "status-notice-order", self.quote(buyer_one))
        self.assertEqual(order_one.status_code, 201)

        admin = self.signed_in_client(3)
        advanced = admin.patch(
            f"/api/orders/{order_one.json['order']['id']}/status",
            json={"status": "Confirmed"},
        )
        self.assertEqual(advanced.status_code, 200)
        buyer_one_notices = buyer_one.get("/api/notifications").json["notifications"]
        self.assertEqual(len(buyer_one_notices), 2)
        self.assertIn("now Confirmed", buyer_one_notices[0]["message"])

        self.set_cart_quantity(2, 1)
        buyer_two = self.signed_in_client(2)
        order_two = self.submit(buyer_two, "cancel-notice-order", self.quote(buyer_two))
        self.assertEqual(order_two.status_code, 201)
        cancelled = buyer_two.post(f"/api/orders/{order_two.json['order']['id']}/cancel")
        self.assertEqual(cancelled.status_code, 200)

        buyer_two_notices = buyer_two.get("/api/notifications").json["notifications"]
        admin_notices = admin.get("/api/notifications").json["notifications"]
        self.assertEqual(len(buyer_two_notices), 2)
        self.assertIn("was cancelled", buyer_two_notices[0]["message"])
        self.assertEqual(len(admin_notices), 3)
        self.assertIn("customer cancelled", admin_notices[0]["message"])


if __name__ == "__main__":
    unittest.main()
