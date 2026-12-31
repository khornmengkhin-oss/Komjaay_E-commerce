"""Regression checks for the repeatable fresh-demo seed."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import seed
from app import create_app
from app.db import get_db, init_db


class DemoSeedTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp_dir.cleanup)
        database_path = str(Path(self.temp_dir.name) / "seed.sqlite3")
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "demo-seed-test-secret",
                "DATABASE": database_path,
            }
        )
        with self.app.app_context():
            init_db()
        self.seed_demo_data()

    def seed_demo_data(self):
        with patch.multiple(
            seed,
            DEMO_ADMIN_LOGIN="seed-admin",
            DEMO_ADMIN_PASSWORD="SeedAdmin-Test-2026",
            DEMO_RETAIL_LOGIN="seed-retail",
            DEMO_RETAIL_PASSWORD="SeedRetail-Test-2026",
            DEMO_BUSINESS_LOGIN="seed-business",
            DEMO_BUSINESS_PASSWORD="SeedBusiness-Test-2026",
        ):
            with self.app.app_context():
                seed.seed_categories()
                admin_id = seed.seed_admin()
                seed.seed_delivery_areas()
                retail_id, business_id = seed.seed_customer_accounts()
                carton_option_id = seed.seed_products()
                seed.seed_discount_tiers(carton_option_id)
                status = seed.seed_approved_business_application(
                    business_id, admin_id
                )
                return retail_id, business_id, status

    def test_fresh_seed_contains_accounts_catalog_areas_tiers_and_approval(self):
        retail_id, business_id, status = self.seed_demo_data()
        with self.app.app_context():
            db = get_db()
            accounts = {
                row["login_name"]: row["role"]
                for row in db.execute(
                    "SELECT login_name, role FROM users ORDER BY id"
                ).fetchall()
            }
            products = db.execute(
                "SELECT COUNT(*) AS count FROM products"
            ).fetchone()["count"]
            options = db.execute(
                "SELECT COUNT(*) AS count FROM product_options"
            ).fetchone()["count"]
            areas = {
                row["name"]: row["fee"]
                for row in db.execute(
                    "SELECT name, fee FROM delivery_areas ORDER BY name"
                ).fetchall()
            }
            tiers = [
                (row["min_quantity"], row["discount_percent"])
                for row in db.execute(
                    "SELECT min_quantity, discount_percent FROM discount_tiers "
                    "ORDER BY min_quantity"
                ).fetchall()
            ]
            application = db.execute(
                "SELECT status FROM business_applications WHERE customer_id = ?",
                (business_id,),
            ).fetchone()

        self.assertEqual(
            accounts,
            {
                "seed-admin": "admin",
                "seed-retail": "customer",
                "seed-business": "customer",
            },
        )
        self.assertEqual(products, 2)
        self.assertEqual(options, 3)
        self.assertEqual(areas, {"BKK 1": 5000, "Tuol Kork": 7000})
        self.assertEqual(tiers, [(10, 5.0), (20, 10.0)])
        self.assertEqual(status, "Approved")
        self.assertEqual(application["status"], "Approved")
        self.assertNotEqual(retail_id, business_id)

    def test_rerunning_seed_keeps_counts_prices_fees_and_passwords(self):
        with self.app.app_context():
            db = get_db()
            db.execute(
                "UPDATE product_options SET price = 31000 "
                "WHERE name = 'Carton of 24'"
            )
            db.execute("UPDATE delivery_areas SET fee = 5200 WHERE name = 'BKK 1'")
            saved_password_hash = db.execute(
                "SELECT password_hash FROM users WHERE login_name = 'seed-retail'"
            ).fetchone()["password_hash"]
            db.commit()

        self.seed_demo_data()

        with self.app.app_context():
            db = get_db()
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM users").fetchone()[0], 3
            )
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM products").fetchone()[0], 2
            )
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM product_options").fetchone()[0],
                3,
            )
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM discount_tiers").fetchone()[0],
                2,
            )
            self.assertEqual(
                db.execute(
                    "SELECT price FROM product_options WHERE name = 'Carton of 24'"
                ).fetchone()["price"],
                31000,
            )
            self.assertEqual(
                db.execute(
                    "SELECT fee FROM delivery_areas WHERE name = 'BKK 1'"
                ).fetchone()["fee"],
                5200,
            )
            self.assertEqual(
                db.execute(
                    "SELECT password_hash FROM users WHERE login_name = 'seed-retail'"
                ).fetchone()["password_hash"],
                saved_password_hash,
            )

        client = self.app.test_client()
        response = client.post(
            "/api/auth/login",
            json={"login_name": "seed-retail", "password": "SeedRetail-Test-2026"},
        )
        self.assertEqual(response.status_code, 200)


if __name__ == "__main__":
    unittest.main()
