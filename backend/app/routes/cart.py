"""Shopping cart API routes."""

from flask import Blueprint, g, request

from ..db import get_db
from .auth import login_required

bp = Blueprint("cart", __name__, url_prefix="/api/cart")
MAX_SQLITE_INTEGER = 2**63 - 1


def _valid_integer(value, *, minimum=1):
    """Accept storable JSON integers, while rejecting booleans."""
    return type(value) is int and minimum <= value <= MAX_SQLITE_INTEGER


def _get_or_create_cart(user_id):
    """Return the one saved cart owned by this signed-in account."""
    db = get_db()
    db.execute("INSERT OR IGNORE INTO carts (user_id) VALUES (?)", (user_id,))
    return db.execute(
        "SELECT id FROM carts WHERE user_id = ?", (user_id,)
    ).fetchone()


def _cart_response(cart):
    """Build a cart response using current catalog prices from the database."""
    rows = get_db().execute(
        """
        SELECT
            o.id AS option_id,
            p.id AS product_id,
            p.name AS product_name,
            o.name AS option_name,
            o.package_size,
            o.price AS unit_price,
            ci.quantity
        FROM cart_items AS ci
        JOIN product_options AS o ON o.id = ci.option_id
        JOIN products AS p ON p.id = o.product_id
        WHERE ci.cart_id = ?
        ORDER BY p.name COLLATE NOCASE, o.package_size, o.id
        """,
        (cart["id"],),
    ).fetchall()

    items = []
    subtotal = 0
    item_count = 0
    for row in rows:
        line_subtotal = row["unit_price"] * row["quantity"]
        subtotal += line_subtotal
        item_count += row["quantity"]
        items.append(
            {
                "option_id": row["option_id"],
                "product_id": row["product_id"],
                "product_name": row["product_name"],
                "option_name": row["option_name"],
                "package_size": row["package_size"],
                "unit_price": row["unit_price"],
                "quantity": row["quantity"],
                "line_subtotal": line_subtotal,
            }
        )

    return {
        "cart": {
            "id": cart["id"],
            "items": items,
            "item_count": item_count,
            "subtotal": subtotal,
        }
    }


def _active_option_exists(option_id):
    return (
        get_db()
        .execute(
            """
            SELECT 1
            FROM product_options AS o
            JOIN products AS p ON p.id = o.product_id
            JOIN categories AS c ON c.id = p.category_id
            WHERE o.id = ?
              AND o.is_active = 1
              AND p.is_active = 1
              AND c.is_active = 1
            """,
            (option_id,),
        )
        .fetchone()
        is not None
    )


@bp.get("")
@login_required
def get_cart():
    cart = _get_or_create_cart(g.current_user["id"])
    get_db().commit()
    return _cart_response(cart)


@bp.post("/items")
@login_required
def add_cart_item():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with option_id and quantity."}, 400

    option_id = data.get("option_id")
    quantity = data.get("quantity", 1)
    if not _valid_integer(option_id):
        return {"error": "option_id must be a positive whole number."}, 400
    if not _valid_integer(quantity):
        return {"error": "quantity must be a positive whole number."}, 400
    if not _active_option_exists(option_id):
        return {"error": "That active packaging option could not be found."}, 404

    db = get_db()
    cart = _get_or_create_cart(g.current_user["id"])
    existing_item = db.execute(
        "SELECT quantity FROM cart_items WHERE cart_id = ? AND option_id = ?",
        (cart["id"], option_id),
    ).fetchone()
    if (
        existing_item is not None
        and quantity > MAX_SQLITE_INTEGER - existing_item["quantity"]
    ):
        return {"error": "The requested cart quantity is too large."}, 400

    if existing_item is None:
        db.execute(
            """
            INSERT INTO cart_items (cart_id, option_id, quantity)
            VALUES (?, ?, ?)
            """,
            (cart["id"], option_id, quantity),
        )
        status = 201
    else:
        db.execute(
            """
            UPDATE cart_items
            SET quantity = quantity + ?
            WHERE cart_id = ? AND option_id = ?
            """,
            (quantity, cart["id"], option_id),
        )
        status = 200

    db.commit()
    return _cart_response(cart), status


@bp.put("/items/<int:option_id>")
@login_required
def update_cart_item_quantity(option_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "Send a JSON object with quantity."}, 400

    quantity = data.get("quantity")
    if not _valid_integer(quantity):
        return {"error": "quantity must be a positive whole number."}, 400

    db = get_db()
    cart = _get_or_create_cart(g.current_user["id"])
    result = db.execute(
        """
        UPDATE cart_items
        SET quantity = ?
        WHERE cart_id = ? AND option_id = ?
        """,
        (quantity, cart["id"], option_id),
    )
    if result.rowcount == 0:
        db.rollback()
        return {"error": "That packaging option is not in your cart."}, 404

    db.commit()
    return _cart_response(cart)


@bp.delete("/items/<int:option_id>")
@login_required
def remove_cart_item(option_id):
    db = get_db()
    cart = _get_or_create_cart(g.current_user["id"])
    result = db.execute(
        "DELETE FROM cart_items WHERE cart_id = ? AND option_id = ?",
        (cart["id"], option_id),
    )
    if result.rowcount == 0:
        db.rollback()
        return {"error": "That packaging option is not in your cart."}, 404

    db.commit()
    return _cart_response(cart)
