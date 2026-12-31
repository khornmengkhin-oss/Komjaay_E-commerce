"""Order creation, stock reservation, and idempotent checkout operations."""

import json
import uuid

from ..db import get_db
from .notifications import create_notification, notify_admins
from .pricing import QuoteError, calculate_checkout_quote

MAX_CHECKOUT_KEY_LENGTH = 128
MAX_CANCELLATION_REASON_LENGTH = 500
QUOTE_FIELDS = (
    "fulfillment_method",
    "items",
    "subtotal",
    "discount_total",
    "delivery_fee",
    "total",
    "delivery_area",
    "delivery_address",
)
QUOTE_INPUT_FIELDS = (
    "fulfillment_method",
    "items",
    "subtotal",
    "delivery_fee",
    "total",
    "delivery_area",
    "delivery_address",
)
ORDER_STATUS_FLOW = {
    "delivery": {
        "Pending": "Confirmed",
        "Confirmed": "Packed",
        "Packed": "Out for delivery",
        "Out for delivery": "Completed",
    },
    "pickup": {
        "Pending": "Confirmed",
        "Confirmed": "Packed",
        "Packed": "Ready for pickup",
        "Ready for pickup": "Completed",
    },
}


class OrderStatusError(Exception):
    """A requested status change or cancellation is invalid for the order."""

    def __init__(self, message, status_code=409):
        super().__init__(message)
        self.status_code = status_code


def _order_to_dict(order_id, include_customer=False):
    """Return an order with its saved checkout snapshots."""
    db = get_db()
    row = db.execute(
        """
        SELECT
            orders.id, orders.user_id, orders.order_number, orders.status,
            orders.fulfillment_method, orders.delivery_area_id,
            orders.delivery_area_name, orders.delivery_address,
            orders.subtotal, orders.discount_total, orders.delivery_fee, orders.total,
            orders.created_at, orders.cancellation_reason,
            users.login_name AS customer_login_name
        FROM orders
        JOIN users ON users.id = orders.user_id
        WHERE orders.id = ?
        """,
        (order_id,),
    ).fetchone()
    if row is None:
        return None

    items = db.execute(
        """
        SELECT
            product_id, product_name, option_id, option_name,
            flavor_id, flavor_name, flavor_image_url,
            package_size, unit_price, quantity, line_subtotal,
            discount_percent, discount_amount
        FROM order_items
        WHERE order_id = ?
        ORDER BY id
        """,
        (order_id,),
    ).fetchall()

    result = {
        "id": row["id"],
        "order_number": row["order_number"],
        "status": row["status"],
        "fulfillment_method": row["fulfillment_method"],
        "delivery_area": (
            {"id": row["delivery_area_id"], "name": row["delivery_area_name"]}
            if row["delivery_area_name"] is not None
            else None
        ),
        "delivery_address": row["delivery_address"],
        "items": [
            {
                "product_id": item["product_id"],
                "product_name": item["product_name"],
                "option_id": item["option_id"],
                "option_name": item["option_name"],
                "flavor_id": item["flavor_id"],
                "flavor_name": item["flavor_name"],
                "flavor_image_url": item["flavor_image_url"],
                "package_size": item["package_size"],
                "unit_price": item["unit_price"],
                "quantity": item["quantity"],
                "units_required": item["package_size"] * item["quantity"],
                "line_subtotal": item["line_subtotal"],
                "discount_percent": item["discount_percent"],
                "discount_amount": item["discount_amount"],
                "line_total": item["line_subtotal"] - item["discount_amount"],
            }
            for item in items
        ],
        "subtotal": row["subtotal"],
        "discount_total": row["discount_total"],
        "delivery_fee": row["delivery_fee"],
        "total": row["total"],
        "created_at": row["created_at"],
    }
    if include_customer:
        result["customer"] = {
            "id": row["user_id"],
            "login_name": row["customer_login_name"],
        }
        result["cancellation_reason"] = row["cancellation_reason"]
    return result


def list_customer_orders(user_id):
    """Return saved orders for one customer, newest first."""
    rows = get_db().execute(
        "SELECT id FROM orders WHERE user_id = ? "
        "ORDER BY created_at DESC, id DESC",
        (user_id,),
    ).fetchall()
    return [_order_to_dict(row["id"]) for row in rows]


def list_admin_orders():
    """Return every saved order with customer details, newest first."""
    rows = get_db().execute(
        "SELECT id FROM orders ORDER BY created_at DESC, id DESC"
    ).fetchall()
    return [_order_to_dict(row["id"], include_customer=True) for row in rows]


def update_admin_order_status(order_id, requested_status):
    """Save only the next allowed status for an order's fulfillment method."""
    all_statuses = {
        status
        for flow in ORDER_STATUS_FLOW.values()
        for status in flow
    } | {
        next_status
        for flow in ORDER_STATUS_FLOW.values()
        for next_status in flow.values()
    }
    if not isinstance(requested_status, str) or requested_status not in all_statuses:
        allowed = ", ".join(sorted(all_statuses))
        raise OrderStatusError(f"status must be one of: {allowed}.", 400)

    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        row = db.execute(
            "SELECT status, fulfillment_method, user_id, order_number "
            "FROM orders WHERE id = ?",
            (order_id,),
        ).fetchone()
        if row is None:
            raise OrderStatusError("Order not found.", 404)

        next_status = ORDER_STATUS_FLOW[row["fulfillment_method"]].get(row["status"])
        if next_status is None:
            if row["status"] == "Completed":
                raise OrderStatusError("This order is already completed.")
            if row["status"] == "Cancelled":
                raise OrderStatusError(
                    "This order is cancelled and cannot be advanced."
                )
            raise OrderStatusError(
                "This order has an unrecognized status and cannot be advanced."
            )
        if requested_status != next_status:
            raise OrderStatusError(
                f"Cannot change an order from {row['status']} to {requested_status}. "
                f"The next status is {next_status}."
            )

        result = db.execute(
            "UPDATE orders SET status = ? WHERE id = ? AND status = ?",
            (next_status, order_id, row["status"]),
        )
        if result.rowcount != 1:
            raise OrderStatusError("The order changed. Reload it and try again.")

        order = _order_to_dict(order_id, include_customer=True)
        if order is None:
            raise OrderStatusError("Order not found.", 404)
        create_notification(
            row["user_id"],
            f"Your order {row['order_number']} is now {next_status}.",
            order_id=order_id,
        )
        db.commit()
        return order
    except Exception:
        db.rollback()
        raise


def _cancel_order(order_id, allowed_statuses, user_id=None, reason=None):
    """Cancel an eligible order and return its reserved stock exactly once."""
    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        query = "SELECT status, user_id, order_number FROM orders WHERE id = ?"
        parameters = [order_id]
        if user_id is not None:
            query += " AND user_id = ?"
            parameters.append(user_id)
        row = db.execute(query, parameters).fetchone()
        if row is None:
            raise OrderStatusError("Order not found.", 404)

        current_status = row["status"]
        if current_status not in allowed_statuses:
            if user_id is not None:
                raise OrderStatusError(
                    "Only your Pending orders can be cancelled."
                )
            raise OrderStatusError(
                "Only Pending or Confirmed orders can be cancelled before packing."
            )

        result = db.execute(
            "UPDATE orders SET status = 'Cancelled', cancellation_reason = ? "
            "WHERE id = ? AND status = ?",
            (reason, order_id, current_status),
        )
        if result.rowcount != 1:
            raise OrderStatusError("The order changed. Reload it and try again.")

        reserved_stock = db.execute(
            """
            SELECT product_id, flavor_id,
                   SUM(package_size * quantity) AS units_reserved
            FROM order_items
            WHERE order_id = ?
            GROUP BY product_id, flavor_id
            """,
            (order_id,),
        ).fetchall()
        product_stock_to_restore = {}
        for item in reserved_stock:
            product_stock_to_restore[item["product_id"]] = (
                product_stock_to_restore.get(item["product_id"], 0)
                + item["units_reserved"]
            )

            flavor = None
            if item["flavor_id"] is not None:
                flavor = db.execute(
                    "SELECT id FROM product_flavors WHERE id = ? AND product_id = ?",
                    (item["flavor_id"], item["product_id"]),
                ).fetchone()
            if flavor is None:
                flavor = db.execute(
                    "SELECT id FROM product_flavors WHERE product_id = ? "
                    "ORDER BY sort_order, id LIMIT 1",
                    (item["product_id"],),
                ).fetchone()
            if flavor is not None:
                flavor_stock_result = db.execute(
                    "UPDATE product_flavors SET stock_units = stock_units + ? "
                    "WHERE id = ? AND product_id = ?",
                    (item["units_reserved"], flavor["id"], item["product_id"]),
                )
                if flavor_stock_result.rowcount != 1:
                    raise OrderStatusError(
                        "Reserved flavor stock could not be returned. "
                        "The order was not cancelled."
                    )

        for product_id, units_reserved in product_stock_to_restore.items():
            stock_result = db.execute(
                "UPDATE products SET stock_units = stock_units + ? WHERE id = ?",
                (units_reserved, product_id),
            )
            if stock_result.rowcount != 1:
                raise OrderStatusError(
                    "Reserved stock could not be returned. The order was not cancelled."
                )

        order = _order_to_dict(order_id, include_customer=user_id is None)
        if order is None:
            raise OrderStatusError("Order not found.", 404)
        create_notification(
            row["user_id"],
            f"Your order {row['order_number']} was cancelled.",
            order_id=order_id,
        )
        if user_id is not None:
            notify_admins(
                f"A customer cancelled order {row['order_number']}.",
                order_id=order_id,
            )
        db.commit()
        return order
    except Exception:
        db.rollback()
        raise


def cancel_customer_order(order_id, user_id):
    """Allow a customer to cancel only their own Pending order."""
    return _cancel_order(order_id, ("Pending",), user_id=user_id)


def cancel_admin_order(order_id, reason):
    """Allow an administrator to cancel a pre-packing order with a reason."""
    if not isinstance(reason, str) or not reason.strip():
        raise OrderStatusError("A cancellation reason is required.", 400)
    reason = reason.strip()
    if len(reason) > MAX_CANCELLATION_REASON_LENGTH:
        raise OrderStatusError(
            "The cancellation reason must be "
            f"{MAX_CANCELLATION_REASON_LENGTH} characters or fewer.",
            400,
        )
    return _cancel_order(order_id, ("Pending", "Confirmed"), reason=reason)


def _validated_quote_inputs(submitted_quote):
    """Extract only customer choices needed to calculate a fresh quote."""
    if not isinstance(submitted_quote, dict) or any(
        field not in submitted_quote for field in QUOTE_INPUT_FIELDS
    ):
        raise QuoteError("Submit the complete quote returned by /orders/quote.")
    if not isinstance(submitted_quote["items"], list):
        raise QuoteError("The submitted quote items must be a list.")

    delivery_area = submitted_quote["delivery_area"]
    delivery_area_id = (
        delivery_area.get("id") if isinstance(delivery_area, dict) else None
    )
    return {
        "fulfillment_method": submitted_quote["fulfillment_method"],
        "delivery_area_id": delivery_area_id,
        "delivery_address": submitted_quote["delivery_address"],
    }


def _quotes_match(submitted_quote, current_quote):
    """Compare the quote fields that were shown to the customer."""
    try:
        submitted = {field: submitted_quote[field] for field in QUOTE_FIELDS}
        current = {field: current_quote[field] for field in QUOTE_FIELDS}
        return json.dumps(
            submitted,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
            allow_nan=False,
        ) == json.dumps(
            current,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
            allow_nan=False,
        )
    except (KeyError, TypeError, ValueError):
        return False


def create_order(user_id, checkout_key, submitted_quote):
    """Recheck and save one order, reserving stock and clearing the cart atomically.

    A checkout key is unique to one customer. Looking up an existing key before
    reading the cart lets a retry return its saved order after the cart is gone.
    """
    if not isinstance(checkout_key, str):
        raise QuoteError("checkout_key is required and must be a string.")
    checkout_key = checkout_key.strip()
    if not checkout_key or len(checkout_key) > MAX_CHECKOUT_KEY_LENGTH:
        raise QuoteError(
            f"checkout_key must contain 1 to {MAX_CHECKOUT_KEY_LENGTH} characters."
        )

    db = get_db()
    db.execute("BEGIN IMMEDIATE")
    try:
        existing = db.execute(
            "SELECT id FROM orders WHERE user_id = ? AND checkout_key = ?",
            (user_id, checkout_key),
        ).fetchone()
        if existing is not None:
            order = _order_to_dict(existing["id"])
            if order is None:
                raise RuntimeError("The saved order could not be loaded.")
            db.commit()
            return {"kind": "order", "order": order, "replayed": True}

        quote_inputs = _validated_quote_inputs(submitted_quote)
        current_quote = calculate_checkout_quote(user_id=user_id, **quote_inputs)
        if not _quotes_match(submitted_quote, current_quote):
            db.rollback()
            return {"kind": "quote_changed", "quote": current_quote}

        product_demand = {}
        flavor_demand = {}
        for item in current_quote["items"]:
            demand = product_demand.setdefault(
                item["product_id"],
                {
                    "product_name": item["product_name"],
                    "units_required": 0,
                },
            )
            demand["units_required"] += item["units_required"]
            if item["flavor_id"] is not None:
                flavor_demand[item["flavor_id"]] = (
                    flavor_demand.get(item["flavor_id"], 0)
                    + item["units_required"]
                )

        for product_id, demand in product_demand.items():
            result = db.execute(
                """
                UPDATE products
                SET stock_units = stock_units - ?
                WHERE id = ? AND stock_units >= ?
                """,
                (
                    demand["units_required"],
                    product_id,
                    demand["units_required"],
                ),
            )
            if result.rowcount != 1:
                raise QuoteError(
                    f"Not enough stock for {demand['product_name']}. Review your cart and try again.",
                    409,
                )

        for flavor_id, units_required in flavor_demand.items():
            result = db.execute(
                "UPDATE product_flavors SET stock_units = stock_units - ? "
                "WHERE id = ? AND stock_units >= ?",
                (units_required, flavor_id, units_required),
            )
            if result.rowcount != 1:
                raise QuoteError(
                    "Flavor stock changed while your order was being placed. "
                    "Review your cart and try again.",
                    409,
                )

        delivery_area = current_quote["delivery_area"]
        order_number = f"ORD-{uuid.uuid4().hex.upper()}"
        order_result = db.execute(
            """
            INSERT INTO orders (
                order_number, user_id, checkout_key, fulfillment_method,
                delivery_area_id, delivery_area_name, delivery_address,
                subtotal, discount_total, delivery_fee, total
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_number,
                user_id,
                checkout_key,
                current_quote["fulfillment_method"],
                delivery_area["id"] if delivery_area is not None else None,
                delivery_area["name"] if delivery_area is not None else None,
                current_quote["delivery_address"],
                current_quote["subtotal"],
                current_quote["discount_total"],
                current_quote["delivery_fee"],
                current_quote["total"],
            ),
        )
        order_id = order_result.lastrowid

        for item in current_quote["items"]:
            db.execute(
                """
                INSERT INTO order_items (
                    order_id, product_id, product_name, option_id, option_name,
                    flavor_id, flavor_name, flavor_image_url,
                    package_size, unit_price, quantity, line_subtotal,
                    discount_percent, discount_amount
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    order_id,
                    item["product_id"],
                    item["product_name"],
                    item["option_id"],
                    item["option_name"],
                    item["flavor_id"],
                    item["flavor_name"],
                    item["flavor_image_url"],
                    item["package_size"],
                    item["unit_price"],
                    item["quantity"],
                    item["line_subtotal"],
                    item["discount_percent"],
                    item["discount_amount"],
                ),
            )

        db.execute(
            """
            DELETE FROM cart_items
            WHERE cart_id IN (SELECT id FROM carts WHERE user_id = ?)
            """,
            (user_id,),
        )

        order = _order_to_dict(order_id)
        if order is None:
            raise RuntimeError("The new order could not be loaded.")
        create_notification(
            user_id,
            f"Your order {order_number} was placed and is awaiting confirmation.",
            order_id=order_id,
        )
        notify_admins(
            f"New order {order_number} was placed.",
            order_id=order_id,
        )
        db.commit()
        return {"kind": "order", "order": order, "replayed": False}
    except Exception:
        db.rollback()
        raise
