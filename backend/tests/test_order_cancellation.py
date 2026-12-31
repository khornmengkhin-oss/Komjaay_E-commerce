"""Regression coverage for customer and administrator order cancellation."""

import sqlite3
import tempfile
import unittest
from pathlib import Path

from app import create_app
from app.db import get_db, init_db, _ensure_order_cancellation_column


class OrderCancellationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database_path = str(Path(self.temp_dir.name) / "orders.sqlite3")
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "cancellation-test-secret",
                "DATABASE": database_path,
            }
        )

        with self.app.app_context():
            init_db()
            db = get_db()
            db.executemany(
                "INSERT INTO users (id, login_name, password_hash, role) "
                "VALUES (?, ?, ?, ?)",
                [
                    (1, "customer-one", "unused", "customer"),
                    (2, "customer-two", "unused", "customer"),
                    (3, "admin-one", "unused", "admin"),
                ],
            )
            db.execute("INSERT INTO categories (id, name) VALUES (1, 'Test category')")
            db.execute(
                "INSERT INTO products (id, category_id, name, stock_units) "
                "VALUES (1, 1, 'Test product', 52)"
            )
            db.execute(
                "INSERT INTO product_options "
                "(id, product_id, name, package_size, price) "
                "VALUES (1, 1, 'Six pack', 6, 1200)"
            )

            orders = [
                (1, "ORD-PENDING", 1, "key-pending", "Pending"),
                (2, "ORD-CONFIRMED", 1, "key-confirmed", "Confirmed"),
                (3, "ORD-OTHER", 2, "key-other", "Pending"),
                (4, "ORD-PACKED", 1, "key-packed", "Packed"),
            ]
            for order_id, number, user_id, checkout_key, status in orders:
                db.execute(
                    """
                    INSERT INTO orders (
                        id, order_number, user_id, checkout_key, status,
                        fulfillment_method, subtotal, total
                    ) VALUES (?, ?, ?, ?, ?, 'pickup', 2400, 2400)
                    """,
                    (order_id, number, user_id, checkout_key, status),
                )
                db.execute(
                    """
                    INSERT INTO order_items (
                        order_id, product_id, product_name, option_id,
                        option_name, package_size, unit_price, quantity,
                        line_subtotal
                    ) VALUES (?, 1, 'Test product', 1, 'Six pack', 6, 1200, 2, 2400)
                    """,
                    (order_id,),
                )
            db.commit()

        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def sign_in_as(self, user_id):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id

    def stock_units(self):
        with self.app.app_context():
            row = get_db().execute(
                "SELECT stock_units FROM products WHERE id = 1"
            ).fetchone()
            return row["stock_units"]

    def test_customer_cancels_own_pending_order_and_stock_returns_once(self):
        self.sign_in_as(1)

        response = self.client.post("/api/orders/1/cancel")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["order"]["status"], "Cancelled")
        self.assertNotIn("cancellation_reason", response.json["order"])
        self.assertEqual(self.stock_units(), 64)

        repeated_response = self.client.post("/api/orders/1/cancel")
        self.assertEqual(repeated_response.status_code, 409)
        self.assertEqual(self.stock_units(), 64)

    def test_customer_cannot_cancel_another_customers_order(self):
        self.sign_in_as(1)

        response = self.client.post("/api/orders/3/cancel")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.stock_units(), 52)

    def test_customer_cannot_cancel_after_confirmation(self):
        self.sign_in_as(1)

        response = self.client.post("/api/orders/2/cancel")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.stock_units(), 52)

    def test_admin_requires_reason_and_cancels_confirmed_order(self):
        self.sign_in_as(3)

        missing_reason = self.client.post(
            "/api/orders/admin/2/cancel", json={"reason": "  "}
        )
        self.assertEqual(missing_reason.status_code, 400)
        self.assertEqual(self.stock_units(), 52)

        response = self.client.post(
            "/api/orders/admin/2/cancel",
            json={"reason": "  Customer asked us to cancel.  "},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["order"]["status"], "Cancelled")
        self.assertEqual(
            response.json["order"]["cancellation_reason"],
            "Customer asked us to cancel.",
        )
        self.assertEqual(self.stock_units(), 64)

        repeated_response = self.client.post(
            "/api/orders/admin/2/cancel", json={"reason": "Repeated request"}
        )
        self.assertEqual(repeated_response.status_code, 409)
        self.assertEqual(self.stock_units(), 64)

    def test_admin_cannot_cancel_packed_order(self):
        self.sign_in_as(3)

        response = self.client.post(
            "/api/orders/admin/4/cancel", json={"reason": "No longer needed"}
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.stock_units(), 52)

    def test_customer_cannot_use_admin_cancellation_route(self):
        self.sign_in_as(1)

        response = self.client.post(
            "/api/orders/admin/1/cancel", json={"reason": "Not an admin"}
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.stock_units(), 52)

    def test_legacy_orders_table_gets_cancellation_reason_column(self):
        connection = sqlite3.connect(":memory:")
        connection.row_factory = sqlite3.Row
        connection.execute("CREATE TABLE orders (id INTEGER PRIMARY KEY)")

        _ensure_order_cancellation_column(connection)
        _ensure_order_cancellation_column(connection)

        columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(orders)").fetchall()
        }
        self.assertIn("cancellation_reason", columns)
        connection.close()


if __name__ == "__main__":
    unittest.main()
