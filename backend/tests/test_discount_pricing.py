"""Regression coverage for approved business quantity discounts."""

import tempfile
import unittest
from pathlib import Path

from app import create_app
from app.db import get_db, init_db


class DiscountPricingTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database_path = str(Path(self.temp_dir.name) / "discounts.sqlite3")
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "discount-pricing-test-secret",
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
                    (1, "approved-buyer", "unused", "customer"),
                    (2, "pending-buyer", "unused", "customer"),
                    (3, "admin-one", "unused", "admin"),
                ],
            )
            db.execute("INSERT INTO categories (id, name) VALUES (1, 'Beverages')")
            db.execute(
                "INSERT INTO products (id, category_id, name, stock_units) "
                "VALUES (1, 1, 'Test beverage', 1000)"
            )
            db.execute(
                "INSERT INTO product_options "
                "(id, product_id, name, package_size, price) "
                "VALUES (1, 1, 'Carton of 24', 24, 100000)"
            )
            db.execute(
                "INSERT INTO product_options "
                "(id, product_id, name, package_size, price) "
                "VALUES (2, 1, 'Half carton of 12', 12, 60000)"
            )
            db.executemany(
                "INSERT INTO discount_tiers (option_id, min_quantity, discount_percent) "
                "VALUES (1, ?, ?)",
                [(10, 5), (20, 10)],
            )
            db.execute(
                "INSERT INTO discount_tiers (option_id, min_quantity, discount_percent) "
                "VALUES (2, 5, 2)"
            )
            db.execute(
                "INSERT INTO delivery_areas (id, name, fee) VALUES (1, 'BKK 1', 5000)"
            )
            db.executemany(
                """
                INSERT INTO business_applications (
                    customer_id, company_name, contact_person, phone,
                    business_address, status
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                [
                    (1, "Approved Shop", "Buyer One", "012345678", "Phnom Penh", "Approved"),
                    (2, "Pending Shop", "Buyer Two", "012345679", "Phnom Penh", "Pending"),
                ],
            )
            db.commit()

        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def sign_in_as(self, user_id):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id

    def set_cart_quantity(self, user_id, quantity):
        self.set_cart_items(user_id, [(1, quantity)])

    def set_cart_items(self, user_id, items):
        with self.app.app_context():
            db = get_db()
            db.execute("INSERT OR IGNORE INTO carts (user_id) VALUES (?)", (user_id,))
            cart = db.execute(
                "SELECT id FROM carts WHERE user_id = ?", (user_id,)
            ).fetchone()
            db.execute("DELETE FROM cart_items WHERE cart_id = ?", (cart["id"],))
            db.executemany(
                "INSERT INTO cart_items (cart_id, option_id, quantity) "
                "VALUES (?, ?, ?)",
                [(cart["id"], option_id, quantity) for option_id, quantity in items],
            )
            db.commit()

    def get_quote(self, fulfillment_method="pickup"):
        payload = {"fulfillment_method": fulfillment_method}
        if fulfillment_method == "delivery":
            payload.update(
                {
                    "delivery_area_id": 1,
                    "delivery_address": "12 Street 310, BKK 1, Phnom Penh",
                }
            )
        response = self.client.post("/api/orders/quote", json=payload)
        self.assertEqual(response.status_code, 200)
        return response.json["quote"]

    def test_approved_buyer_gets_ten_carton_tier_and_cart_matches_checkout(self):
        self.set_cart_quantity(1, 10)
        self.sign_in_as(1)

        cart_response = self.client.get("/api/cart")
        quote = self.get_quote()
        cart = cart_response.json["cart"]

        self.assertEqual(cart_response.status_code, 200)
        self.assertEqual(cart["items"][0]["discount_percent"], 5)
        self.assertEqual(cart["discount_total"], 50000)
        self.assertEqual(cart["discounted_subtotal"], 950000)
        self.assertEqual(quote["items"][0]["discount_percent"], 5)
        self.assertEqual(quote["discount_total"], cart["discount_total"])
        self.assertEqual(quote["total"], cart["discounted_subtotal"])

    def test_nine_cartons_do_not_qualify_for_ten_carton_tier(self):
        self.set_cart_quantity(1, 9)
        self.sign_in_as(1)

        quote = self.get_quote()

        self.assertEqual(quote["items"][0]["discount_percent"], 0)
        self.assertEqual(quote["discount_total"], 0)
        self.assertEqual(quote["total"], 900000)

    def test_twenty_cartons_get_the_highest_eligible_tier(self):
        self.set_cart_quantity(1, 20)
        self.sign_in_as(1)

        quote = self.get_quote()

        self.assertEqual(quote["items"][0]["discount_percent"], 10)
        self.assertEqual(quote["discount_total"], 200000)
        self.assertEqual(quote["total"], 1800000)

    def test_quantities_are_counted_separately_for_each_packaging_option(self):
        self.set_cart_items(1, [(1, 9), (2, 1)])
        self.sign_in_as(1)

        quote = self.get_quote()

        discounts_by_option = {
            item["option_id"]: item["discount_percent"] for item in quote["items"]
        }
        self.assertEqual(discounts_by_option, {1: 0, 2: 0})
        self.assertEqual(quote["discount_total"], 0)

    def test_pending_applicant_pays_retail_at_ten_cartons(self):
        self.set_cart_quantity(2, 10)
        self.sign_in_as(2)

        cart_response = self.client.get("/api/cart")
        quote = self.get_quote()

        self.assertEqual(cart_response.status_code, 200)
        self.assertEqual(cart_response.json["cart"]["discount_total"], 0)
        self.assertEqual(quote["items"][0]["discount_percent"], 0)
        self.assertEqual(quote["discount_total"], 0)
        self.assertEqual(quote["total"], 1000000)

    def test_order_saves_the_applied_discount_and_final_amounts(self):
        self.set_cart_quantity(1, 10)
        self.sign_in_as(1)
        quote = self.get_quote("delivery")

        response = self.client.post(
            "/api/orders",
            json={"checkout_key": "approved-discount-order", "quote": quote},
        )

        self.assertEqual(response.status_code, 201)
        order = response.json["order"]
        self.assertEqual(order["subtotal"], 1000000)
        self.assertEqual(order["discount_total"], 50000)
        self.assertEqual(order["delivery_fee"], 5000)
        self.assertEqual(order["total"], 955000)
        self.assertEqual(order["items"][0]["discount_percent"], 5)
        self.assertEqual(order["items"][0]["discount_amount"], 50000)
        self.assertEqual(order["items"][0]["line_total"], 950000)

        with self.app.app_context():
            saved = get_db().execute(
                "SELECT subtotal, discount_total, delivery_fee, total FROM orders "
                "WHERE checkout_key = ?",
                ("approved-discount-order",),
            ).fetchone()
            saved_item = get_db().execute(
                "SELECT discount_percent, discount_amount FROM order_items "
                "WHERE order_id = ?",
                (order["id"],),
            ).fetchone()
        self.assertEqual(
            dict(saved),
            {
                "subtotal": 1000000,
                "discount_total": 50000,
                "delivery_fee": 5000,
                "total": 955000,
            },
        )
        self.assertEqual(saved_item["discount_percent"], 5)
        self.assertEqual(saved_item["discount_amount"], 50000)


if __name__ == "__main__":
    unittest.main()
