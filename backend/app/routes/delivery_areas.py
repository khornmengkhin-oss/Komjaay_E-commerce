"""Customer and administrator delivery area API routes."""

import sqlite3

from flask import Blueprint, request

from ..db import get_db
from .auth import admin_required


bp = Blueprint("delivery_areas", __name__, url_prefix="/api/delivery-areas")
MAX_SQLITE_INTEGER = 2**63 - 1


def _area_to_dict(area):
    return {
        "id": area["id"],
        "name": area["name"],
        "fee": area["fee"],
        "is_active": bool(area["is_active"]),
    }


def _validate_area(data):
    if not isinstance(data, dict):
        return None, "Send a JSON object containing the delivery area details."

    name = data.get("name")
    fee = data.get("fee")
    is_active = data.get("is_active")

    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 120:
        return None, "Area name is required and must be 120 characters or fewer."
    if type(fee) is not int or not 0 <= fee <= MAX_SQLITE_INTEGER:
        return None, "Delivery fee must be a whole number of 0 or more."
    if not isinstance(is_active, bool):
        return None, "Area active status is required."

    return {"name": name.strip(), "fee": fee, "is_active": is_active}, None


def _save_area(area_id, data):
    area, error = _validate_area(data)
    if error:
        return {"error": error}, 400

    db = get_db()
    if area_id is not None:
        existing = db.execute(
            "SELECT id FROM delivery_areas WHERE id = ?", (area_id,)
        ).fetchone()
        if existing is None:
            return {"error": "That delivery area could not be found."}, 404

    try:
        if area_id is None:
            result = db.execute(
                "INSERT INTO delivery_areas (name, fee, is_active) VALUES (?, ?, ?)",
                (area["name"], area["fee"], int(area["is_active"])),
            )
            saved_area_id = result.lastrowid
        else:
            saved_area_id = area_id
            db.execute(
                "UPDATE delivery_areas SET name = ?, fee = ?, is_active = ? "
                "WHERE id = ?",
                (area["name"], area["fee"], int(area["is_active"]), area_id),
            )
        db.commit()
    except sqlite3.IntegrityError:
        db.rollback()
        return {"error": "A delivery area with that name already exists."}, 409

    saved_area = db.execute(
        "SELECT id, name, fee, is_active FROM delivery_areas WHERE id = ?",
        (saved_area_id,),
    ).fetchone()
    return {
        "area": _area_to_dict(saved_area),
        "message": "Delivery area saved.",
    }, 201 if area_id is None else 200


@bp.get("")
def list_active_delivery_areas():
    rows = get_db().execute(
        "SELECT id, name, fee, is_active FROM delivery_areas "
        "WHERE is_active = 1 ORDER BY name COLLATE NOCASE, id"
    ).fetchall()
    return [_area_to_dict(area) for area in rows]


@bp.get("/admin")
@admin_required
def list_admin_delivery_areas():
    rows = get_db().execute(
        "SELECT id, name, fee, is_active FROM delivery_areas "
        "ORDER BY name COLLATE NOCASE, id"
    ).fetchall()
    return {"areas": [_area_to_dict(area) for area in rows]}


@bp.post("")
@admin_required
def create_delivery_area():
    return _save_area(None, request.get_json(silent=True))


@bp.put("/<int:area_id>")
@admin_required
def update_delivery_area(area_id):
    return _save_area(area_id, request.get_json(silent=True))


@bp.delete("/<int:area_id>")
@admin_required
def deactivate_delivery_area(area_id):
    db = get_db()
    area = db.execute(
        "SELECT id, name, fee, is_active FROM delivery_areas WHERE id = ?",
        (area_id,),
    ).fetchone()
    if area is None:
        return {"error": "That delivery area could not be found."}, 404

    if area["is_active"]:
        db.execute(
            "UPDATE delivery_areas SET is_active = 0 WHERE id = ?", (area_id,)
        )
        db.commit()

    return {
        "area": {
            "id": area["id"],
            "name": area["name"],
            "fee": area["fee"],
            "is_active": False,
        },
        "message": "Delivery area deactivated.",
    }
