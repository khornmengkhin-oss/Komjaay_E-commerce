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
            ci.id AS cart_item_id,
            o.id AS option_id,
            p.id AS product_id,
            p.name AS product_name,
            p.image_url AS product_image_url,
            o.name AS option_name,
            o.package_size,
            o.price AS unit_price,
            ci.flavor_id,
            ci.flavor_name,
            ci.flavor_image_url,
            ci.quantity
        FROM cart_items AS ci
        JOIN product_options AS o ON o.id = ci.option_id
        JOIN products AS p ON p.id = o.product_id
        WHERE ci.cart_id = ?
        ORDER BY p.name COLLATE NOCASE, o.package_size, ci.flavor_name COLLATE NOCASE, ci.id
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
                "cart_item_id": row["cart_item_id"],
                "option_id": row["option_id"],
                "product_id": row["product_id"],
                "product_name": row["product_name"],
                "product_image_url": row["product_image_url"],
                "option_name": row["option_name"],
                "package_size": row["package_size"],
                "unit_price": row["unit_price"],
                "flavor_id": row["flavor_id"],
                "flavor_name": row["flavor_name"],
                "flavor_image_url": row["flavor_image_url"],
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
    flavor_id = data.get("flavor_id")
    quantity = data.get("quantity", 1)
    if not _valid_integer(option_id):
        return {"error": "option_id must be a positive whole number."}, 400
    if not _valid_integer(quantity):
        return {"error": "quantity must be a positive whole number."}, 400
    if flavor_id is not None and not _valid_integer(flavor_id):
        return {"error": "flavor_id must be a positive whole number."}, 400
    if not _active_option_exists(option_id):
        return {"error": "That active packaging option could not be found."}, 404

    db = get_db()
    option = db.execute(
        "SELECT product_id FROM product_options WHERE id = ?", (option_id,)
    ).fetchone()
    flavor_name = None
    flavor_image_url = None
    if flavor_id is not None:
        flavor = db.execute(
            """
            SELECT name, image_url FROM product_flavors
            WHERE id = ? AND product_id = ?
            """,
            (flavor_id, option["product_id"]),
        ).fetchone()
        if flavor is None:
            return {"error": "Choose a flavor that belongs to this product."}, 400
        flavor_name = flavor["name"]
        flavor_image_url = flavor["image_url"]
    else:
        has_flavors = db.execute(
            "SELECT 1 FROM product_flavors WHERE product_id = ? LIMIT 1",
            (option["product_id"],),
        ).fetchone()
        if has_flavors is not None:
            return {"error": "Choose a flavor before adding this package."}, 400

    cart = _get_or_create_cart(g.current_user["id"])
    existing_item = db.execute(
        """
        SELECT quantity FROM cart_items
        WHERE cart_id = ? AND option_id = ? AND flavor_id IS ?
          AND flavor_name IS ? AND flavor_image_url IS ?
        """,
        (cart["id"], option_id, flavor_id, flavor_name, flavor_image_url),
    ).fetchone()
    if (
        existing_item is not None
        and quantity > MAX_SQLITE_INTEGER - existing_item["quantity"]
    ):
        return {"error": "The requested cart quantity is too large."}, 400

    if existing_item is None:
        db.execute(
            """
            INSERT INTO cart_items
                (cart_id, option_id, flavor_id, flavor_name, flavor_image_url, quantity)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                cart["id"],
                option_id,
                flavor_id,
                flavor_name,
                flavor_image_url,
                quantity,
            ),
        )
        status = 201
    else:
        db.execute(
            """
            UPDATE cart_items
            SET quantity = quantity + ?
            WHERE cart_id = ? AND option_id = ? AND flavor_id IS ?
              AND flavor_name IS ? AND flavor_image_url IS ?
            """,
            (
                quantity,
                cart["id"],
                option_id,
                flavor_id,
                flavor_name,
                flavor_image_url,
            ),
        )
        status = 200

    db.commit()
    return _cart_response(cart), status


@bp.put("/items/<int:cart_item_id>")
@login_required
def update_cart_item_quantity(cart_item_id):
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
        WHERE cart_id = ? AND id = ?
        """,
        (quantity, cart["id"], cart_item_id),
    )
    if result.rowcount == 0:
        db.rollback()
        return {"error": "That cart item could not be found."}, 404

    db.commit()
    return _cart_response(cart)


@bp.delete("/items/<int:cart_item_id>")
@login_required
def remove_cart_item(cart_item_id):
    db = get_db()
    cart = _get_or_create_cart(g.current_user["id"])
    result = db.execute(
        "DELETE FROM cart_items WHERE cart_id = ? AND id = ?",
        (cart["id"], cart_item_id),
    )
    if result.rowcount == 0:
        db.rollback()
        return {"error": "That cart item could not be found."}, 404

    db.commit()
    return _cart_response(cart)
