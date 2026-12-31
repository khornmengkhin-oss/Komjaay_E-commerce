"""Coverage for account-scoped notification delivery and read state."""

import tempfile
import unittest
from pathlib import Path

from app import create_app
from app.db import get_db, init_db


class NotificationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        database_path = str(Path(self.temp_dir.name) / "notifications.sqlite3")
        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "notifications-test-secret",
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
                    (1, "customer-one", "customer"),
                    (2, "customer-two", "customer"),
                    (3, "admin-one", "admin"),
                    (4, "admin-two", "admin"),
                ],
            )
            db.commit()
        self.client = self.app.test_client()

    def tearDown(self):
        self.temp_dir.cleanup()

    def sign_in_as(self, user_id):
        with self.client.session_transaction() as session:
            session["user_id"] = user_id

    def submit_application(self):
        return self.client.post(
            "/api/business/application",
            json={
                "company_name": "Mekong Market",
                "contact_person": "Dara Sok",
                "phone": "+855 12 345 678",
                "business_address": "12 Street 240, Phnom Penh",
            },
        )

    def test_business_submission_notifies_admins_and_review_notifies_applicant(self):
        self.sign_in_as(1)
        created = self.submit_application()
        self.assertEqual(created.status_code, 201)
        application_id = created.json["application"]["id"]

        self.sign_in_as(3)
        admin_notices = self.client.get("/api/notifications")
        self.assertEqual(admin_notices.status_code, 200)
        self.assertEqual(len(admin_notices.json["notifications"]), 1)
        notice = admin_notices.json["notifications"][0]
        self.assertEqual(notice["business_application_id"], application_id)
        self.assertIn("Mekong Market", notice["message"])

        self.sign_in_as(4)
        second_admin_notices = self.client.get("/api/notifications")
        self.assertEqual(len(second_admin_notices.json["notifications"]), 1)

        self.sign_in_as(3)
        reviewed = self.client.patch(
            f"/api/business/admin/applications/{application_id}/review",
            json={"decision": "Approved"},
        )
        self.assertEqual(reviewed.status_code, 200)

        self.sign_in_as(1)
        customer_notices = self.client.get("/api/notifications")
        self.assertEqual(len(customer_notices.json["notifications"]), 1)
        customer_notice = customer_notices.json["notifications"][0]
        self.assertEqual(customer_notice["business_application_id"], application_id)
        self.assertIn("approved", customer_notice["message"])

    def test_read_state_is_saved_and_notification_ownership_is_enforced(self):
        with self.app.app_context():
            db = get_db()
            db.execute(
                "INSERT INTO orders (order_number, user_id, checkout_key, "
                "fulfillment_method, subtotal, total) "
                "VALUES ('ORD-NOTIFICATION-TEST', 1, 'notice-test-key', 'pickup', 100, 100)"
            )
            order_id = db.execute(
                "SELECT id FROM orders WHERE order_number = 'ORD-NOTIFICATION-TEST'"
            ).fetchone()["id"]
            cursor = db.execute(
                "INSERT INTO notifications (recipient_id, message, order_id) "
                "VALUES (1, ?, ?)",
                ("Your order is ready.", order_id),
            )
            notification_id = cursor.lastrowid
            db.commit()

        self.sign_in_as(2)
        self.assertEqual(
            self.client.patch(f"/api/notifications/{notification_id}/read").status_code,
            404,
        )
        self.assertEqual(self.client.get("/api/notifications").json["notifications"], [])

        self.sign_in_as(1)
        unread = self.client.get("/api/notifications").json["notifications"][0]
        self.assertFalse(unread["is_read"])
        marked = self.client.patch(f"/api/notifications/{notification_id}/read")
        self.assertEqual(marked.status_code, 200)
        self.assertTrue(marked.json["notification"]["is_read"])
        self.assertIsNotNone(marked.json["notification"]["read_at"])
        self.assertTrue(
            self.client.get("/api/notifications").json["notifications"][0]["is_read"]
        )


if __name__ == "__main__":
    unittest.main()
