"""Account-scoped in-app notification helpers."""

from ..db import get_db


def create_notification(
    recipient_id,
    message,
    *,
    order_id=None,
    business_application_id=None,
):
    """Save a notice inside the caller's current transaction."""
    result = get_db().execute(
        """
        INSERT INTO notifications (
            recipient_id, message, order_id, business_application_id
        ) VALUES (?, ?, ?, ?)
        """,
        (recipient_id, message, order_id, business_application_id),
    )
    return result.lastrowid


def notify_admins(message, *, order_id=None, business_application_id=None):
    """Create the same notice for each active administrator."""
    admin_ids = get_db().execute(
        "SELECT id FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id"
    ).fetchall()
    return [
        create_notification(
            admin["id"],
            message,
            order_id=order_id,
            business_application_id=business_application_id,
        )
        for admin in admin_ids
    ]


def _notification_to_dict(row):
    return {
        "id": row["id"],
        "message": row["message"],
        "is_read": bool(row["is_read"]),
        "read_at": row["read_at"],
        "created_at": row["created_at"],
        "order_id": row["order_id"],
        "business_application_id": row["business_application_id"],
    }


def list_notifications(user_id):
    """Return notices for exactly one account, newest first."""
    rows = get_db().execute(
        """
        SELECT id, message, is_read, read_at, created_at,
               order_id, business_application_id
        FROM notifications
        WHERE recipient_id = ?
        ORDER BY created_at DESC, id DESC
        """,
        (user_id,),
    ).fetchall()
    return [_notification_to_dict(row) for row in rows]


def mark_notification_read(notification_id, user_id):
    """Mark one notice read only when it belongs to the signed-in account."""
    db = get_db()
    result = db.execute(
        """
        UPDATE notifications
        SET is_read = 1, read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
        WHERE id = ? AND recipient_id = ?
        """,
        (notification_id, user_id),
    )
    if result.rowcount != 1:
        return None
    row = db.execute(
        """
        SELECT id, message, is_read, read_at, created_at,
               order_id, business_application_id
        FROM notifications
        WHERE id = ? AND recipient_id = ?
        """,
        (notification_id, user_id),
    ).fetchone()
    db.commit()
    return _notification_to_dict(row)
