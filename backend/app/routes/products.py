"""Product catalog API routes."""

from flask import Blueprint

from ..db import get_db


bp = Blueprint("products", __name__, url_prefix="/api/products")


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