"""Order and checkout quote API routes."""

from flask import Blueprint, g, request

from ..services import (
    OrderStatusError,
    QuoteError,
    cancel_admin_order,
    cancel_customer_order,
    calculate_checkout_quote,
    create_order,
    list_admin_orders,
    list_customer_orders,
    update_admin_order_status,
)
from .auth import admin_required, login_required

bp = Blueprint("orders", __name__, url_prefix="/api/orders")


@bp.get("")
@login_required
def list_orders():
    """List only the signed-in customer's saved orders."""
    return {"orders": list_customer_orders(g.current_user["id"])}


@bp.get("/admin")
@admin_required
def list_orders_for_admin():
    """List every saved order for the administrator order screen."""
    return {"orders": list_admin_orders()}


@bp.patch("/<int:order_id>/status")
@admin_required
def update_order_status(order_id):
    """Advance one order by exactly one valid fulfillment step."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with status."}, 400

    try:
        order = update_admin_order_status(order_id, data.get("status"))
    except OrderStatusError as error:
        return {"error": str(error)}, error.status_code

    return {"order": order}


@bp.post("/<int:order_id>/cancel")
@login_required
def cancel_customer_order_route(order_id):
    """Cancel one Pending order belonging to the signed-in customer."""
    try:
        order = cancel_customer_order(order_id, g.current_user["id"])
    except OrderStatusError as error:
        return {"error": str(error)}, error.status_code

    return {"order": order}


@bp.post("/admin/<int:order_id>/cancel")
@admin_required
def cancel_order_for_admin(order_id):
    """Cancel an eligible order for an administrator with a saved reason."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with reason."}, 400

    try:
        order = cancel_admin_order(order_id, data.get("reason"))
    except OrderStatusError as error:
        return {"error": str(error)}, error.status_code

    return {"order": order}


@bp.post("/quote")
@login_required
def quote_order():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with fulfillment_method."}, 400

    try:
        quote = calculate_checkout_quote(
            user_id=g.current_user["id"],
            fulfillment_method=data.get("fulfillment_method"),
            delivery_area_id=data.get("delivery_area_id"),
            delivery_address=data.get("delivery_address"),
        )
    except QuoteError as error:
        return {"error": str(error)}, error.status_code

    return {"quote": quote}


@bp.post("")
@login_required
def submit_order():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with checkout_key and quote."}, 400

    try:
        result = create_order(
            user_id=g.current_user["id"],
            checkout_key=data.get("checkout_key"),
            submitted_quote=data.get("quote"),
        )
    except QuoteError as error:
        return {"error": str(error)}, error.status_code

    if result["kind"] == "quote_changed":
        return {
            "error": "Your quote changed. Review the updated quote and submit again.",
            "quote": result["quote"],
        }, 409

    return {
        "order": result["order"],
        "replayed": result["replayed"],
    }, 200 if result["replayed"] else 201
