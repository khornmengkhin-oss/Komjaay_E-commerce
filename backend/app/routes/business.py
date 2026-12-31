"""Customer business account application API routes."""

import sqlite3

from flask import Blueprint, g, request

from ..db import get_db
from ..services.notifications import create_notification, notify_admins
from .auth import admin_required, login_required

bp = Blueprint("business", __name__, url_prefix="/api/business")

APPLICATION_FIELDS = (
    "id, customer_id, company_name, contact_person, phone, business_address, "
    "status, reviewed_by, reviewed_at, review_note, created_at, updated_at"
)
FIELD_LIMITS = {
    "company_name": 160,
    "contact_person": 120,
    "phone": 40,
    "business_address": 500,
}
MAX_REVIEW_REASON_LENGTH = 1000


def _application_to_dict(application):
    if application is None:
        return None
    return dict(application)


def _latest_application(customer_id):
    return get_db().execute(
        "SELECT application.id, application.customer_id, application.company_name, "
        "application.contact_person, application.phone, application.business_address, "
        "application.status, application.reviewed_by, application.reviewed_at, "
        "application.review_note, application.created_at, application.updated_at, "
        "reviewer.login_name AS reviewer_login_name "
        "FROM business_applications AS application "
        "LEFT JOIN users AS reviewer ON reviewer.id = application.reviewed_by "
        "WHERE application.customer_id = ? "
        "ORDER BY application.id DESC LIMIT 1",
        (customer_id,),
    ).fetchone()


def _admin_application_query(where_clause="", parameters=()):
    return get_db().execute(
        "SELECT "
        "application.id, application.customer_id, customer.login_name AS customer_login_name, "
        "application.company_name, application.contact_person, application.phone, "
        "application.business_address, application.status, application.reviewed_by, "
        "reviewer.login_name AS reviewer_login_name, application.reviewed_at, "
        "application.review_note, application.created_at, application.updated_at "
        "FROM business_applications AS application "
        "JOIN users AS customer ON customer.id = application.customer_id "
        "LEFT JOIN users AS reviewer ON reviewer.id = application.reviewed_by "
        f"{where_clause}",
        parameters,
    )


@bp.get("/application")
@login_required
def get_application():
    """Return the latest business application for the signed-in customer."""
    if g.current_user["role"] != "customer":
        return {"error": "A customer account is required."}, 403

    application = _latest_application(g.current_user["id"])
    return {"application": _application_to_dict(application)}


@bp.post("/application")
@login_required
def submit_application():
    """Save a Pending application, with at most one open application per user."""
    if g.current_user["role"] != "customer":
        return {"error": "A customer account is required."}, 403

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with company details."}, 400

    details = {}
    for field, max_length in FIELD_LIMITS.items():
        value = data.get(field)
        if not isinstance(value, str) or not value.strip():
            label = field.replace("_", " ")
            return {"error": f"{label.capitalize()} is required."}, 400
        value = value.strip()
        if len(value) > max_length:
            label = field.replace("_", " ")
            return {"error": f"{label.capitalize()} must be {max_length} characters or fewer."}, 400
        details[field] = value

    db = get_db()
    customer_id = g.current_user["id"]

    # Lock before checking the latest status so parallel requests cannot create
    # duplicate Pending records for one customer.
    db.execute("BEGIN IMMEDIATE")
    try:
        latest = db.execute(
            f"SELECT {APPLICATION_FIELDS} FROM business_applications "
            "WHERE customer_id = ? ORDER BY id DESC LIMIT 1",
            (customer_id,),
        ).fetchone()

        if latest is not None and latest["status"] in ("Pending", "Approved"):
            db.rollback()
            return {
                "error": (
                    "You already have a pending business application."
                    if latest["status"] == "Pending"
                    else "Your business application has already been approved."
                ),
                "application": _application_to_dict(latest),
            }, 409

        cursor = db.execute(
            "INSERT INTO business_applications "
            "(customer_id, company_name, contact_person, phone, business_address) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                customer_id,
                details["company_name"],
                details["contact_person"],
                details["phone"],
                details["business_address"],
            ),
        )
        application = db.execute(
            f"SELECT {APPLICATION_FIELDS} FROM business_applications WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        notify_admins(
            f"New business application from {details['company_name']} is ready for review.",
            business_application_id=application["id"],
        )
        db.commit()
    except sqlite3.IntegrityError:
        db.rollback()
        existing = _latest_application(customer_id)
        return {
            "error": "You already have a pending business application.",
            "application": _application_to_dict(existing),
        }, 409
    except Exception:
        db.rollback()
        raise

    return {"application": _application_to_dict(application)}, 201


@bp.get("/admin/applications")
@admin_required
def list_pending_applications():
    """List pending business applications for the administrator review queue."""
    applications = _admin_application_query(
        "WHERE application.status = 'Pending' "
        "ORDER BY application.created_at ASC, application.id ASC"
    ).fetchall()
    return {"applications": [_application_to_dict(item) for item in applications]}


@bp.patch("/admin/applications/<int:application_id>/review")
@admin_required
def review_application(application_id):
    """Approve or reject a pending application and save the signed-in reviewer."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with decision and, when rejecting, reason."}, 400

    decision = data.get("decision")
    if decision not in ("Approved", "Rejected"):
        return {"error": "Decision must be Approved or Rejected."}, 400

    reason = None
    if decision == "Rejected":
        submitted_reason = data.get("reason")
        if not isinstance(submitted_reason, str) or not submitted_reason.strip():
            return {"error": "A reason is required to reject an application."}, 400
        reason = submitted_reason.strip()
        if len(reason) > MAX_REVIEW_REASON_LENGTH:
            return {
                "error": f"The rejection reason must be {MAX_REVIEW_REASON_LENGTH} characters or fewer."
            }, 400

    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        current = db.execute(
            "SELECT id, status FROM business_applications WHERE id = ?",
            (application_id,),
        ).fetchone()
        if current is None:
            db.rollback()
            return {"error": "That business application could not be found."}, 404
        if current["status"] != "Pending":
            db.rollback()
            application = _admin_application_query(
                "WHERE application.id = ?", (application_id,)
            ).fetchone()
            return {
                "error": "That business application has already been reviewed.",
                "application": _application_to_dict(application),
            }, 409

        db.execute(
            "UPDATE business_applications "
            "SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, "
            "review_note = ?, updated_at = CURRENT_TIMESTAMP "
            "WHERE id = ? AND status = 'Pending'",
            (decision, g.current_user["id"], reason, application_id),
        )
        application = _admin_application_query(
            "WHERE application.id = ?", (application_id,)
        ).fetchone()
        create_notification(
            application["customer_id"],
            f"Your business application for {application['company_name']} was "
            f"{decision.lower()}.",
            business_application_id=application_id,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"application": _application_to_dict(application)}
