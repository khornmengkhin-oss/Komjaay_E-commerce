"""Coverage for customer business applications and retail ordering access."""

import sqlite3
import tempfile
import unittest
from pathlib import Path

from app import create_app
from app.db import get_db, init_db


class BusinessApplicationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database_path = str(Path(self.temp_dir.name) / "business.sqlite3")
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "business-application-test-secret",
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
                "VALUES (1, 1, 'Test product', 20)"
            )
            db.execute(
                "INSERT INTO product_options "
                "(id, product_id, name, package_size, price) "
                "VALUES (1, 1, 'Single pack', 2, 1500)"
            )
            db.commit()

        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def sign_in_as(self, user_id):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id

    def submit(self, **overrides):
        payload = {
            "company_name": "Mekong Market",
            "contact_person": "Dara Sok",
            "phone": "+855 12 345 678",
            "business_address": "12 Street 240, Phnom Penh",
        }
        payload.update(overrides)
        return self.client.post("/api/business/application", json=payload)

    def test_customer_submits_and_reads_only_their_pending_application(self):
        self.sign_in_as(1)

        response = self.submit(company_name="  Mekong Market  ")

        self.assertEqual(response.status_code, 201)
        application = response.json["application"]
        self.assertEqual(application["customer_id"], 1)
        self.assertEqual(application["company_name"], "Mekong Market")
        self.assertEqual(application["status"], "Pending")
        self.assertIsNone(application["reviewed_by"])
        self.assertIsNone(application["reviewed_at"])
        self.assertIsNone(application["review_note"])

        own_status = self.client.get("/api/business/application")
        self.assertEqual(own_status.status_code, 200)
        self.assertEqual(own_status.json["application"]["id"], application["id"])

        self.sign_in_as(2)
        other_customer_status = self.client.get("/api/business/application")
        self.assertEqual(other_customer_status.status_code, 200)
        self.assertIsNone(other_customer_status.json["application"])

    def test_second_pending_submission_is_rejected_without_creating_a_row(self):
        self.sign_in_as(1)
        first = self.submit()

        duplicate = self.submit(company_name="Second Company")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(
            duplicate.json["application"]["id"],
            first.json["application"]["id"],
        )
        with self.app.app_context():
            count = get_db().execute(
                "SELECT COUNT(*) AS count FROM business_applications "
                "WHERE customer_id = 1 AND status = 'Pending'"
            ).fetchone()["count"]
        self.assertEqual(count, 1)

    def test_customer_can_submit_again_after_rejection(self):
        self.sign_in_as(1)
        rejected = self.submit()
        rejected_id = rejected.json["application"]["id"]
        with self.app.app_context():
            get_db().execute(
                "UPDATE business_applications "
                "SET status = 'Rejected', reviewed_by = 3, reviewed_at = ?, "
                "review_note = ? WHERE id = ?",
                ("2026-12-30 10:00:00", "Please confirm your business address.", rejected_id),
            )
            get_db().commit()

        resubmitted = self.submit(
            business_address="Updated address, Phnom Penh"
        )

        self.assertEqual(resubmitted.status_code, 201)
        self.assertNotEqual(resubmitted.json["application"]["id"], rejected_id)
        self.assertEqual(resubmitted.json["application"]["status"], "Pending")
        self.assertEqual(
            resubmitted.json["application"]["business_address"],
            "Updated address, Phnom Penh",
        )
        with self.app.app_context():
            old_application = get_db().execute(
                "SELECT status, reviewed_by, review_note FROM business_applications "
                "WHERE id = ?",
                (rejected_id,),
            ).fetchone()
            pending_count = get_db().execute(
                "SELECT COUNT(*) AS count FROM business_applications "
                "WHERE customer_id = 1 AND status = 'Pending'"
            ).fetchone()["count"]
        self.assertEqual(old_application["status"], "Rejected")
        self.assertEqual(old_application["reviewed_by"], 3)
        self.assertEqual(old_application["review_note"], "Please confirm your business address.")
        self.assertEqual(pending_count, 1)

    def test_approved_application_cannot_be_resubmitted(self):
        self.sign_in_as(1)
        created = self.submit()
        application_id = created.json["application"]["id"]
        with self.app.app_context():
            get_db().execute(
                "UPDATE business_applications "
                "SET status = 'Approved', reviewed_by = 3, reviewed_at = ? "
                "WHERE id = ?",
                ("2026-12-30 10:00:00", application_id),
            )
            get_db().commit()

        response = self.submit(company_name="Another Company")

        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json["application"]["status"], "Approved")
        with self.app.app_context():
            count = get_db().execute(
                "SELECT COUNT(*) AS count FROM business_applications "
                "WHERE customer_id = 1"
            ).fetchone()["count"]
        self.assertEqual(count, 1)

    def test_admin_queue_is_protected_and_lists_pending_customer_details(self):
        created = self.submit()
        self.assertEqual(created.status_code, 401)

        self.sign_in_as(1)
        self.assertEqual(self.client.get("/api/business/admin/applications").status_code, 403)
        created = self.submit()
        self.assertEqual(created.status_code, 201)

        self.sign_in_as(3)
        response = self.client.get("/api/business/admin/applications")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json["applications"]), 1)
        application = response.json["applications"][0]
        self.assertEqual(application["id"], created.json["application"]["id"])
        self.assertEqual(application["customer_login_name"], "customer-one")
        self.assertEqual(application["status"], "Pending")

    def test_admin_rejection_saves_reason_and_reviewer_and_customer_can_reapply(self):
        self.sign_in_as(1)
        created = self.submit()
        application_id = created.json["application"]["id"]

        self.sign_in_as(3)
        missing_reason = self.client.patch(
            f"/api/business/admin/applications/{application_id}/review",
            json={"decision": "Rejected", "reason": "   "},
        )
        self.assertEqual(missing_reason.status_code, 400)
        self.assertIn("reason is required", missing_reason.json["error"])
        overlong_reason = self.client.patch(
            f"/api/business/admin/applications/{application_id}/review",
            json={"decision": "Rejected", "reason": "x" * 1001},
        )
        self.assertEqual(overlong_reason.status_code, 400)

        rejected = self.client.patch(
            f"/api/business/admin/applications/{application_id}/review",
            json={
                "decision": "Rejected",
                "reason": "  Please confirm your business address.  ",
            },
        )

        self.assertEqual(rejected.status_code, 200)
        reviewed_application = rejected.json["application"]
        self.assertEqual(reviewed_application["status"], "Rejected")
        self.assertEqual(reviewed_application["reviewed_by"], 3)
        self.assertEqual(reviewed_application["reviewer_login_name"], "admin-one")
        self.assertIsNotNone(reviewed_application["reviewed_at"])
        self.assertEqual(
            reviewed_application["review_note"],
            "Please confirm your business address.",
        )

        self.sign_in_as(1)
        customer_result = self.client.get("/api/business/application")
        self.assertEqual(customer_result.status_code, 200)
        self.assertEqual(customer_result.json["application"]["status"], "Rejected")
        self.assertEqual(
            customer_result.json["application"]["review_note"],
            "Please confirm your business address.",
        )
        self.assertEqual(
            customer_result.json["application"]["reviewer_login_name"], "admin-one"
        )

        resubmitted = self.submit(business_address="Updated address, Phnom Penh")
        self.assertEqual(resubmitted.status_code, 201)
        self.assertNotEqual(resubmitted.json["application"]["id"], application_id)
        self.assertEqual(resubmitted.json["application"]["status"], "Pending")

    def test_admin_approval_saves_reviewer_and_blocks_reapplication(self):
        self.sign_in_as(1)
        created = self.submit()
        application_id = created.json["application"]["id"]

        self.sign_in_as(3)
        approved = self.client.patch(
            f"/api/business/admin/applications/{application_id}/review",
            json={"decision": "Approved"},
        )
        self.assertEqual(approved.status_code, 200)
        application = approved.json["application"]
        self.assertEqual(application["status"], "Approved")
        self.assertEqual(application["reviewed_by"], 3)
        self.assertEqual(application["reviewer_login_name"], "admin-one")
        self.assertIsNotNone(application["reviewed_at"])
        self.assertIsNone(application["review_note"])
        second_review = self.client.patch(
            f"/api/business/admin/applications/{application_id}/review",
            json={"decision": "Rejected", "reason": "This should not replace the approval."},
        )
        self.assertEqual(second_review.status_code, 409)
        self.assertEqual(second_review.json["application"]["reviewed_by"], 3)
        self.assertEqual(second_review.json["application"]["status"], "Approved")

        self.sign_in_as(1)
        own_application = self.client.get("/api/business/application")
        self.assertEqual(own_application.json["application"]["status"], "Approved")
        self.assertEqual(self.submit(company_name="Second Company").status_code, 409)

    def test_requires_customer_session_and_valid_details(self):
        self.assertEqual(self.client.get("/api/business/application").status_code, 401)
        self.assertEqual(
            self.client.post("/api/business/application", json={}).status_code,
            401,
        )

        self.sign_in_as(3)
        self.assertEqual(self.client.get("/api/business/application").status_code, 403)
        self.assertEqual(self.submit().status_code, 403)

        self.sign_in_as(1)
        missing_field = self.submit(phone="   ")
        long_field = self.submit(company_name="C" * 161)
        self.assertEqual(missing_field.status_code, 400)
        self.assertEqual(long_field.status_code, 400)

    def test_pending_application_does_not_change_retail_order_prices(self):
        self.sign_in_as(1)
        application = self.submit()
        self.assertEqual(application.status_code, 201)

        cart_response = self.client.post(
            "/api/cart/items", json={"option_id": 1, "quantity": 2}
        )
        self.assertEqual(cart_response.status_code, 201)
        self.assertEqual(cart_response.json["cart"]["subtotal"], 3000)

        quote_response = self.client.post(
            "/api/orders/quote", json={"fulfillment_method": "pickup"}
        )
        self.assertEqual(quote_response.status_code, 200)
        quote = quote_response.json["quote"]
        self.assertEqual(quote["items"][0]["unit_price"], 1500)
        self.assertEqual(quote["total"], 3000)

        order_response = self.client.post(
            "/api/orders",
            json={"checkout_key": "retail-while-business-pending", "quote": quote},
        )
        self.assertEqual(order_response.status_code, 201)
        self.assertEqual(order_response.json["order"]["total"], 3000)
        self.assertEqual(order_response.json["order"]["items"][0]["unit_price"], 1500)

    def test_older_initialized_database_gets_business_application_table(self):
        legacy_temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(legacy_temp_dir.cleanup)
        database_path = str(Path(legacy_temp_dir.name) / "legacy.sqlite3")
        connection = sqlite3.connect(database_path)
        connection.execute(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY,
                login_name TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'customer',
                is_active INTEGER NOT NULL DEFAULT 1
            )
            """
        )
        connection.commit()
        connection.close()

        legacy_app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "business-migration-test-secret",
                "DATABASE": database_path,
            }
        )
        with legacy_app.app_context():
            db = get_db()
            table = db.execute(
                "SELECT name FROM sqlite_master "
                "WHERE type = 'table' AND name = 'business_applications'"
            ).fetchone()
            indexes = {
                row["name"]
                for row in db.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'index' "
                    "AND tbl_name = 'business_applications'"
                ).fetchall()
            }
        self.assertIsNotNone(table)
        self.assertIn("idx_business_applications_one_pending_per_customer", indexes)


if __name__ == "__main__":
    unittest.main()
