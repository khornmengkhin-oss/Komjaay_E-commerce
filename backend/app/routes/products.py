"""Public and administrator product catalog API routes."""

import sqlite3

from flask import Blueprint, request

from ..db import get_db
from .auth import admin_required


bp = Blueprint("products", __name__, url_prefix="/api/products")
MAX_SQLITE_INTEGER = 2**63 - 1


def _bool(value):
    return bool(value)


def _valid_integer(value, *, minimum=0):
    return type(value) is int and minimum <= value <= MAX_SQLITE_INTEGER


def _validate_product(data):
    """Validate an admin product payload and return a normalized version."""
    if not isinstance(data, dict):
        return None, "Send a JSON object containing the product details."

    name = data.get("name")
    description = data.get("description", "")
    category_id = data.get("category_id")
    stock_units = data.get("stock_units")
    is_active = data.get("is_active")
    options = data.get("options")

    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 120:
        return None, "Product name is required and must be 120 characters or fewer."
    if not isinstance(description, str) or len(description) > 2000:
        return None, "Description must be 2,000 characters or fewer."
    if not _valid_integer(category_id, minimum=1):
        return None, "Choose a valid category."
    if not _valid_integer(stock_units):
        return None, "Stock must be a whole number of 0 or more."
    if not isinstance(is_active, bool):
        return None, "Product active status is required."
    if not isinstance(options, list) or not options:
        return None, "Add at least one package option before saving."

    normalized_options = []
    option_names = set()
    option_ids = set()

    for option in options:
        if not isinstance(option, dict):
            return None, "Each package option must include its details."

        option_id = option.get("id")
        option_name = option.get("name")
        package_size = option.get("package_size")
        price = option.get("price")
        option_is_active = option.get("is_active")

        if option_id is not None and not _valid_integer(option_id, minimum=1):
            return None, "Package option IDs must be valid whole numbers."
        if option_id is not None and option_id in option_ids:
            return None, "A package option can only appear once."
        if option_id is not None:
            option_ids.add(option_id)
        if (
            not isinstance(option_name, str)
            or not option_name.strip()
            or len(option_name.strip()) > 120
        ):
            return None, "Every package needs a name of 120 characters or fewer."
        normalized_name = option_name.strip()
        if normalized_name.casefold() in option_names:
            return None, "Package names must be unique for each product."
        option_names.add(normalized_name.casefold())
        if not _valid_integer(package_size, minimum=1):
            return None, "Package size must be a whole number greater than 0."
        if not _valid_integer(price):
            return None, "Package price must be a whole number of 0 or more."
        if not isinstance(option_is_active, bool):
            return None, "Every package needs an active status."

        normalized_options.append(
            {
                "id": option_id,
                "name": normalized_name,
                "package_size": package_size,
                "price": price,
                "is_active": option_is_active,
            }
        )

    return {
        "name": name.strip(),
        "description": description.strip(),
        "category_id": category_id,
        "stock_units": stock_units,
        "is_active": is_active,
        "options": normalized_options,
    }, None


def _category_is_active(category_id):
    return (
        get_db()
        .execute(
            "SELECT 1 FROM categories WHERE id = ? AND is_active = 1",
            (category_id,),
        )
        .fetchone()
        is not None
    )


def _save_product(product_id, data):
    normalized, error = _validate_product(data)
    if error:
        return {"error": error}, 400
    if not _category_is_active(normalized["category_id"]):
        return {"error": "Choose one of the active seeded categories."}, 400

    db = get_db()
    if product_id is not None:
        product = db.execute(
            "SELECT id FROM products WHERE id = ?", (product_id,)
        ).fetchone()
        if product is None:
            return {"error": "That product could not be found."}, 404

        existing_option_ids = {
            row["id"]
            for row in db.execute(
                "SELECT id FROM product_options WHERE product_id = ?",
                (product_id,),
            ).fetchall()
        }
        if any(
            option["id"] is not None and option["id"] not in existing_option_ids
            for option in normalized["options"]
        ):
            return {"error": "A package option does not belong to this product."}, 400
    elif any(option["id"] is not None for option in normalized["options"]):
        return {"error": "New products cannot use existing package option IDs."}, 400

    try:
        if product_id is None:
            cursor = db.execute(
                """
                INSERT INTO products
                    (category_id, name, description, stock_units, is_active)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    normalized["category_id"],
                    normalized["name"],
                    normalized["description"],
                    normalized["stock_units"],
                    int(normalized["is_active"]),
                ),
            )
            saved_product_id = cursor.lastrowid
        else:
            saved_product_id = product_id
            db.execute(
                """
                UPDATE products
                SET category_id = ?, name = ?, description = ?,
                    stock_units = ?, is_active = ?
                WHERE id = ?
                """,
                (
                    normalized["category_id"],
                    normalized["name"],
                    normalized["description"],
                    normalized["stock_units"],
                    int(normalized["is_active"]),
                    saved_product_id,
                ),
            )

        # Existing options are kept and can be switched off. This preserves
        # their IDs for carts and order history as those features are added.
        for option in normalized["options"]:
            if option["id"] is None:
                db.execute(
                    """
                    INSERT INTO product_options
                        (product_id, name, package_size, price, is_active)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        saved_product_id,
                        option["name"],
                        option["package_size"],
                        option["price"],
                        int(option["is_active"]),
                    ),
                )
            else:
                db.execute(
                    """
                    UPDATE product_options
                    SET name = ?, package_size = ?, price = ?, is_active = ?
                    WHERE id = ? AND product_id = ?
                    """,
                    (
                        option["name"],
                        option["package_size"],
                        option["price"],
                        int(option["is_active"]),
                        option["id"],
                        saved_product_id,
                    ),
                )

        db.commit()
    except sqlite3.IntegrityError as exception:
        db.rollback()
        if "products.category_id" in str(exception) and "products.name" in str(exception):
            return {"error": "A product with that name already exists in this category."}, 409
        return {"error": "A package with that name already exists for this product."}, 409

    status = 201 if product_id is None else 200
    return {"id": saved_product_id, "message": "Catalog item saved."}, status


@bp.get("")
def list_products():
    rows = get_db().execute(
        """
        SELECT
            p.id AS product_id,
            p.name AS product_name,
            p.description,
            p.stock_units,
            c.name AS category_name,
            o.id AS option_id,
            o.name AS option_name,
            o.package_size,
            o.price
        FROM products AS p
        JOIN categories AS c ON c.id = p.category_id
        JOIN product_options AS o ON o.product_id = p.id
        WHERE p.is_active = 1
          AND c.is_active = 1
          AND o.is_active = 1
        ORDER BY p.name, o.package_size
        """
    ).fetchall()

    products = {}

    for row in rows:
        product_id = row["product_id"]

        if product_id not in products:
            products[product_id] = {
                "id": product_id,
                "name": row["product_name"],
                "description": row["description"],
                "category": row["category_name"],
                "options": [],
            }

        available_packages = row["stock_units"] // row["package_size"]

        products[product_id]["options"].append(
            {
                "id": row["option_id"],
                "name": row["option_name"],
                "package_size": row["package_size"],
                "price": row["price"],
                "available_packages": available_packages,
                "available": available_packages > 0,
            }
        )

    return list(products.values())


@bp.get("/admin")
@admin_required
def list_admin_products():
    db = get_db()
    categories = db.execute(
        "SELECT id, name FROM categories WHERE is_active = 1 ORDER BY name"
    ).fetchall()
    rows = db.execute(
        """
        SELECT
            p.id AS product_id,
            p.category_id,
            p.name AS product_name,
            p.description,
            p.stock_units,
            p.is_active AS product_is_active,
            c.name AS category_name,
            o.id AS option_id,
            o.name AS option_name,
            o.package_size,
            o.price,
            o.is_active AS option_is_active
        FROM products AS p
        JOIN categories AS c ON c.id = p.category_id
        LEFT JOIN product_options AS o ON o.product_id = p.id
        ORDER BY p.name COLLATE NOCASE, o.package_size, o.id
        """
    ).fetchall()

    products = {}
    for row in rows:
        product_id = row["product_id"]
        if product_id not in products:
            products[product_id] = {
                "id": product_id,
                "category_id": row["category_id"],
                "category": row["category_name"],
                "name": row["product_name"],
                "description": row["description"],
                "stock_units": row["stock_units"],
                "is_active": _bool(row["product_is_active"]),
                "options": [],
            }
        if row["option_id"] is not None:
            products[product_id]["options"].append(
                {
                    "id": row["option_id"],
                    "name": row["option_name"],
                    "package_size": row["package_size"],
                    "price": row["price"],
                    "is_active": _bool(row["option_is_active"]),
                }
            )

    return {
        "categories": [dict(category) for category in categories],
        "products": list(products.values()),
    }


@bp.post("")
@admin_required
def create_product():
    return _save_product(None, request.get_json(silent=True))


@bp.put("/<int:product_id>")
@admin_required
def update_product(product_id):
    return _save_product(product_id, request.get_json(silent=True))
