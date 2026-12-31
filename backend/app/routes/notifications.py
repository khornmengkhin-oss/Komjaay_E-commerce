"""Signed-in account notification API routes."""

from flask import Blueprint, g

from ..services.notifications import list_notifications, mark_notification_read
from .auth import login_required

bp = Blueprint("notifications", __name__, url_prefix="/api/notifications")


@bp.get("")
@login_required
def get_notifications():
    """List notices belonging to the current account."""
    return {"notifications": list_notifications(g.current_user["id"])}


@bp.patch("/<int:notification_id>/read")
@login_required
def mark_read(notification_id):
    """Mark one of the current account's notices as read."""
    notification = mark_notification_read(notification_id, g.current_user["id"])
    if notification is None:
        return {"error": "That notification could not be found."}, 404
    return {"notification": notification}
