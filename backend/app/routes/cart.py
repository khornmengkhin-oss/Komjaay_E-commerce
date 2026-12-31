"""Shopping cart API routes."""

from flask import Blueprint, g, request

from ..db import get_db
from ..services.pricing import (
    calculate_line_discount,
    get_quantity_discount_percentages,
)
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


def _cart_response(cart, user_id):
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
            ci.flavor_image_position_x,
            ci.flavor_image_position_y,
            ci.flavor_image_zoom,
            ci.quantity
        FROM cart_items AS ci
        JOIN product_options AS o ON o.id = ci.option_id
        JOIN products AS p ON p.id = o.product_id
        WHERE ci.cart_id = ?
        ORDER BY p.name COLLATE NOCASE, o.package_size, ci.flavor_name COLLATE NOCASE, ci.id
        """,
        (cart["id"],),
    ).fetchall()

    option_quantities = {}
    for row in rows:
        option_quantities[row["option_id"]] = (
            option_quantities.get(row["option_id"], 0) + row["quantity"]
        )
    eligible_discounts = get_quantity_discount_percentages(
        user_id, option_quantities
    )

    items = []
    subtotal = 0
    discount_total = 0
    item_count = 0
    for row in rows:
        line_subtotal = row["unit_price"] * row["quantity"]
        discount_percent = eligible_discounts.get(row["option_id"], 0)
        discount_amount = calculate_line_discount(line_subtotal, discount_percent)
        subtotal += line_subtotal
        discount_total += discount_amount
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
                "flavor_image_position_x": row["flavor_image_position_x"],
                "flavor_image_position_y": row["flavor_image_position_y"],
                "flavor_image_zoom": row["flavor_image_zoom"],
                "quantity": row["quantity"],
                "line_subtotal": line_subtotal,
                "discount_percent": discount_percent,
                "discount_amount": discount_amount,
                "line_total": line_subtotal - discount_amount,
            }
        )

    return {
        "cart": {
            "id": cart["id"],
            "items": items,
            "item_count": item_count,
            "subtotal": subtotal,
            "discount_total": discount_total,
            "discounted_subtotal": subtotal - discount_total,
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
    return _cart_response(cart, g.current_user["id"])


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
        """
        SELECT o.product_id, o.package_size, p.stock_units
        FROM product_options AS o
        JOIN products AS p ON p.id = o.product_id
        WHERE o.id = ?
        """,
        (option_id,),
    ).fetchone()
    flavor_name = None
    flavor_image_url = None
    flavor_image_position_x = 50
    flavor_image_position_y = 50
    flavor_image_zoom = 100
    flavor_stock_units = None
    if flavor_id is not None:
        flavor = db.execute(
            """
            SELECT name, image_url, stock_units,
                   image_position_x, image_position_y, image_zoom
            FROM product_flavors
            WHERE id = ? AND product_id = ?
            """,
            (flavor_id, option["product_id"]),
        ).fetchone()
        if flavor is None:
            return {"error": "Choose a flavor that belongs to this product."}, 400
        flavor_name = flavor["name"]
        flavor_image_url = flavor["image_url"]
        flavor_image_position_x = flavor["image_position_x"]
        flavor_image_position_y = flavor["image_position_y"]
        flavor_image_zoom = flavor["image_zoom"]
        flavor_stock_units = flavor["stock_units"]
    else:
        has_flavors = db.execute(
            "SELECT 1 FROM product_flavors WHERE product_id = ? LIMIT 1",
            (option["product_id"],),
        ).fetchone()
        if has_flavors is not None:
            return {"error": "Choose a flavor before adding this package."}, 400

    cart = _get_or_create_cart(g.current_user["id"])
    product_lines = db.execute(
        """
        SELECT ci.quantity, o.package_size
        FROM cart_items AS ci
        JOIN product_options AS o ON o.id = ci.option_id
        WHERE ci.cart_id = ? AND o.product_id = ?
        """,
        (cart["id"], option["product_id"]),
    ).fetchall()
    product_units_in_cart = sum(
        line["quantity"] * line["package_size"] for line in product_lines
    )
    requested_units = quantity * option["package_size"]
    if product_units_in_cart + requested_units > option["stock_units"]:
        return {
            "error": f"Not enough stock for this product. Only "
            f"{max(0, option['stock_units'] - product_units_in_cart)} units remain available.",
        }, 409

    if flavor_id is not None:
        flavor_lines = db.execute(
            """
            SELECT ci.quantity, o.package_size
            FROM cart_items AS ci
            JOIN product_options AS o ON o.id = ci.option_id
            WHERE ci.cart_id = ? AND o.product_id = ? AND ci.flavor_id = ?
            """,
            (cart["id"], option["product_id"], flavor_id),
        ).fetchall()
        flavor_units_in_cart = sum(
            line["quantity"] * line["package_size"] for line in flavor_lines
        )
        if flavor_units_in_cart + requested_units > flavor_stock_units:
            return {
                "error": f"Not enough {flavor_name} stock. Only "
                f"{max(0, flavor_stock_units - flavor_units_in_cart)} units remain available.",
            }, 409

    existing_item = db.execute(
        """
        SELECT quantity FROM cart_items
        WHERE cart_id = ? AND option_id = ? AND flavor_id IS ?
          AND flavor_name IS ? AND flavor_image_url IS ?
          AND flavor_image_position_x = ? AND flavor_image_position_y = ?
          AND flavor_image_zoom = ?
        """,
        (
            cart["id"],
            option_id,
            flavor_id,
            flavor_name,
            flavor_image_url,
            flavor_image_position_x,
            flavor_image_position_y,
            flavor_image_zoom,
        ),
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
                (cart_id, option_id, flavor_id, flavor_name, flavor_image_url,
                 flavor_image_position_x, flavor_image_position_y,
                 flavor_image_zoom, quantity)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cart["id"],
                option_id,
                flavor_id,
                flavor_name,
                flavor_image_url,
                flavor_image_position_x,
                flavor_image_position_y,
                flavor_image_zoom,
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
              AND flavor_image_position_x = ? AND flavor_image_position_y = ?
              AND flavor_image_zoom = ?
            """,
            (
                quantity,
                cart["id"],
                option_id,
                flavor_id,
                flavor_name,
                flavor_image_url,
                flavor_image_position_x,
                flavor_image_position_y,
                flavor_image_zoom,
            ),
        )
        status = 200

    db.commit()
    return _cart_response(cart, g.current_user["id"]), status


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
    item = db.execute(
        """
        SELECT ci.flavor_id, o.package_size, o.product_id, p.stock_units,
               CASE WHEN EXISTS (
                   SELECT 1 FROM product_flavors AS f WHERE f.product_id = p.id
               ) THEN 1 ELSE 0 END AS product_has_flavors
        FROM cart_items AS ci
        JOIN product_options AS o ON o.id = ci.option_id
        JOIN products AS p ON p.id = o.product_id
        WHERE ci.cart_id = ? AND ci.id = ?
        """,
        (cart["id"], cart_item_id),
    ).fetchone()
    if item is None:
        db.rollback()
        return {"error": "That cart item could not be found."}, 404

    product_lines = db.execute(
        """
        SELECT ci.id, ci.flavor_id, ci.quantity, o.package_size
        FROM cart_items AS ci
        JOIN product_options AS o ON o.id = ci.option_id
        WHERE ci.cart_id = ? AND o.product_id = ?
        """,
        (cart["id"], item["product_id"]),
    ).fetchall()
    product_units_in_cart = sum(
        line["quantity"] * line["package_size"]
        for line in product_lines
        if line["id"] != cart_item_id
    )
    requested_units = quantity * item["package_size"]
    if product_units_in_cart + requested_units > item["stock_units"]:
        db.rollback()
        return {"error": "That quantity is higher than the product stock on hand."}, 409

    if item["flavor_id"] is None and item["product_has_flavors"]:
        db.rollback()
        return {
            "error": "This item needs a flavor selection. Remove it and add the flavor again."
        }, 409

    if item["flavor_id"] is not None:
        flavor = db.execute(
            "SELECT stock_units, name FROM product_flavors "
            "WHERE id = ? AND product_id = ?",
            (item["flavor_id"], item["product_id"]),
        ).fetchone()
        if flavor is None:
            db.rollback()
            return {"error": "That flavor is no longer available. Remove this item."}, 409
        flavor_units_in_cart = sum(
            line["quantity"] * line["package_size"]
            for line in product_lines
            if line["id"] != cart_item_id and line["flavor_id"] == item["flavor_id"]
        )
        if flavor_units_in_cart + requested_units > flavor["stock_units"]:
            db.rollback()
            return {
                "error": f"That quantity is higher than the {flavor['name']} stock on hand."
            }, 409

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
    return _cart_response(cart, g.current_user["id"])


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
    return _cart_response(cart, g.current_user["id"])
