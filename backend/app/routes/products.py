"""Public and administrator product catalog API routes."""

import json
import math
import os
import re
import sqlite3
from uuid import uuid4

from flask import Blueprint, current_app, request, send_from_directory, url_for

from ..db import get_db
from .auth import admin_required


bp = Blueprint("products", __name__, url_prefix="/api/products")
MAX_SQLITE_INTEGER = 2**63 - 1
MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024
PRODUCT_IMAGE_NAME = re.compile(r"^[a-f0-9]{32}\.(?:jpg|png|webp)$")


def _bool(value):
    return bool(value)


def _valid_integer(value, *, minimum=0):
    return type(value) is int and minimum <= value <= MAX_SQLITE_INTEGER


def _validate_discount_tier(data):
    """Validate a package quantity threshold and its percentage discount."""
    if not isinstance(data, dict):
        return None, "Send a JSON object containing the discount tier details."

    option_id = data.get("option_id")
    min_quantity = data.get("min_quantity")
    discount_percent = data.get("discount_percent")

    if not _valid_integer(option_id, minimum=1):
        return None, "Choose a valid packaging option."
    if not _valid_integer(min_quantity, minimum=1):
        return None, "Minimum quantity must be a positive whole number."
    if type(discount_percent) not in (int, float) or (
        type(discount_percent) is float and not math.isfinite(discount_percent)
    ):
        return None, "Discount percentage must be a number above 0 and up to 100."
    if not 0 < discount_percent <= 100:
        return None, "Discount percentage must be above 0 and up to 100."

    return {
        "option_id": option_id,
        "min_quantity": min_quantity,
        "discount_percent": float(discount_percent),
    }, None


def _validate_product(data):
    """Validate an admin product payload and return a normalized version."""
    if not isinstance(data, dict):
        return None, "Send a JSON object containing the product details."

    name = data.get("name")
    family_name = data.get("family_name", "")
    flavor_name = data.get("flavor_name", "")
    description = data.get("description", "")
    category_id = data.get("category_id")
    stock_units = data.get("stock_units")
    is_active = data.get("is_active")
    image_position_x = data.get("image_position_x", 50)
    image_position_y = data.get("image_position_y", 50)
    image_zoom = data.get("image_zoom", 100)
    options = data.get("options")
    flavors = data.get("flavors", [])

    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 120:
        return None, "Product name is required and must be 120 characters or fewer."
    if not isinstance(family_name, str) or len(family_name.strip()) > 120:
        return None, "Flavor family must be 120 characters or fewer."
    if not isinstance(flavor_name, str) or len(flavor_name.strip()) > 80:
        return None, "Flavor name must be 80 characters or fewer."
    if not isinstance(description, str) or len(description) > 2000:
        return None, "Description must be 2,000 characters or fewer."
    if not _valid_integer(category_id, minimum=1):
        return None, "Choose a valid category."
    if not _valid_integer(stock_units):
        return None, "Stock must be a whole number of 0 or more."
    if not isinstance(is_active, bool):
        return None, "Product active status is required."
    normalized_family_name = family_name.strip() or None
    normalized_flavor_name = flavor_name.strip() or None
    if normalized_flavor_name and not normalized_family_name:
        return None, "Add a flavor family before naming this flavor."
    if type(image_position_x) is not int or not 0 <= image_position_x <= 100:
        return None, "Image horizontal position must be between 0 and 100."
    if type(image_position_y) is not int or not 0 <= image_position_y <= 100:
        return None, "Image vertical position must be between 0 and 100."
    if type(image_zoom) is not int or not 100 <= image_zoom <= 200:
        return None, "Image zoom must be between 100 and 200."
    if not isinstance(options, list) or not options:
        return None, "Add at least one package option before saving."
    if not isinstance(flavors, list):
        return None, "Flavor options must be a list."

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

    normalized_flavors = []
    flavor_names = set()
    flavor_ids = set()
    for flavor in flavors:
        if not isinstance(flavor, dict):
            return None, "Each flavor needs a name and its own image."
        flavor_id = flavor.get("id")
        flavor_name = flavor.get("name")
        flavor_stock_units = flavor.get("stock_units")
        flavor_position_x = flavor.get("image_position_x", 50)
        flavor_position_y = flavor.get("image_position_y", 50)
        flavor_zoom = flavor.get("image_zoom", 100)
        if flavor_id is not None and not _valid_integer(flavor_id, minimum=1):
            return None, "Flavor IDs must be valid whole numbers."
        if flavor_id is not None and flavor_id in flavor_ids:
            return None, "A flavor can only appear once."
        if flavor_id is not None:
            flavor_ids.add(flavor_id)
        if (
            not isinstance(flavor_name, str)
            or not flavor_name.strip()
            or len(flavor_name.strip()) > 80
        ):
            return None, "Every flavor needs a name of 80 characters or fewer."
        if not _valid_integer(flavor_stock_units):
            return None, "Stock for each flavor must be a whole number of 0 or more."
        if type(flavor_position_x) is not int or not 0 <= flavor_position_x <= 100:
            return None, "Flavor image horizontal position must be between 0 and 100."
        if type(flavor_position_y) is not int or not 0 <= flavor_position_y <= 100:
            return None, "Flavor image vertical position must be between 0 and 100."
        if type(flavor_zoom) is not int or not 100 <= flavor_zoom <= 200:
            return None, "Flavor image zoom must be between 100 and 200."
        normalized_child_flavor_name = flavor_name.strip()
        if normalized_child_flavor_name.casefold() in flavor_names:
            return None, "Flavor names must be unique for this product."
        flavor_names.add(normalized_child_flavor_name.casefold())
        normalized_flavors.append({
            "id": flavor_id,
            "name": normalized_child_flavor_name,
            "stock_units": flavor_stock_units,
            "image_position_x": flavor_position_x,
            "image_position_y": flavor_position_y,
            "image_zoom": flavor_zoom,
        })

    flavor_stock_total = sum(flavor["stock_units"] for flavor in normalized_flavors)
    if normalized_flavors and flavor_stock_total != stock_units:
        return (
            None,
            f"Flavor stock totals {flavor_stock_total} units, but product stock is "
            f"{stock_units}. Adjust the flavor quantities so they match.",
        )

    return {
        "name": name.strip(),
        "family_name": normalized_family_name,
        "flavor_name": normalized_flavor_name,
        "description": description.strip(),
        "category_id": category_id,
        "stock_units": stock_units,
        "is_active": is_active,
        "image_position_x": image_position_x,
        "image_position_y": image_position_y,
        "image_zoom": image_zoom,
        "options": normalized_options,
        "flavors": normalized_flavors,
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


def _uploaded_image_bytes(uploaded_image):
    """Read an upload only when its contents match a supported raster format."""
    image_bytes = uploaded_image.stream.read(MAX_PRODUCT_IMAGE_BYTES + 1)
    if len(image_bytes) > MAX_PRODUCT_IMAGE_BYTES:
        return None, None, "Images must be 5 MB or smaller."
    if not image_bytes:
        return None, None, "Choose an image file to upload."

    if image_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = "png"
    elif image_bytes.startswith(b"\xff\xd8\xff"):
        extension = "jpg"
    elif (
        len(image_bytes) >= 12
        and image_bytes.startswith(b"RIFF")
        and image_bytes[8:12] == b"WEBP"
    ):
        extension = "webp"
    else:
        return (
            None,
            None,
            "Use a PNG, JPG, or WEBP image. SVG and other file types are not supported.",
        )

    return image_bytes, extension, None


def _store_product_image(image_bytes, extension):
    filename = f"{uuid4().hex}.{extension}"
    upload_folder = current_app.config["PRODUCT_IMAGE_UPLOAD_FOLDER"]
    os.makedirs(upload_folder, exist_ok=True)
    image_path = os.path.join(upload_folder, filename)
    try:
        with open(image_path, "xb") as image_file:
            image_file.write(image_bytes)
    except OSError:
        _remove_uploaded_image(image_path)
        raise
    return url_for("products.product_image", filename=filename), image_path


def _remove_uploaded_image(image_path):
    if image_path:
        try:
            os.remove(image_path)
        except FileNotFoundError:
            pass


def _remove_saved_product_image(image_url):
    filename = (image_url or "").rsplit("/", 1)[-1]
    if not PRODUCT_IMAGE_NAME.fullmatch(filename):
        return
    image_path = os.path.join(
        current_app.config["PRODUCT_IMAGE_UPLOAD_FOLDER"], filename
    )
    _remove_uploaded_image(image_path)


def _remove_saved_flavor_image_if_unused(image_url):
    """Keep flavor image snapshots alive for carts and placed orders."""
    if not image_url:
        return

    referenced = get_db().execute(
        """
        SELECT 1 FROM cart_items WHERE flavor_image_url = ?
        UNION ALL
        SELECT 1 FROM order_items WHERE flavor_image_url = ?
        UNION ALL
        SELECT 1 FROM product_flavors WHERE image_url = ?
        UNION ALL
        SELECT 1 FROM products WHERE image_url = ?
        LIMIT 1
        """,
        (image_url, image_url, image_url, image_url),
    ).fetchone()
    if referenced is None:
        _remove_saved_product_image(image_url)


def _save_product(
    product_id, data, uploaded_image=None, uploaded_flavor_images=None
):
    normalized, error = _validate_product(data)
    if error:
        return {"error": error}, 400
    if not _category_is_active(normalized["category_id"]):
        return {"error": "Choose one of the active seeded categories."}, 400

    db = get_db()
    uploaded_flavor_images = uploaded_flavor_images or {}
    previous_image_url = None
    existing_flavors = {}
    if product_id is not None:
        product = db.execute(
            "SELECT id, image_url FROM products WHERE id = ?", (product_id,)
        ).fetchone()
        if product is None:
            return {"error": "That product could not be found."}, 404
        previous_image_url = product["image_url"]
        existing_flavors = {
            row["id"]: dict(row)
            for row in db.execute(
                "SELECT id, name, image_url FROM product_flavors WHERE product_id = ?",
                (product_id,),
            ).fetchall()
        }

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

    if any(
        flavor["id"] is not None and flavor["id"] not in existing_flavors
        for flavor in normalized["flavors"]
    ):
        return {"error": "A flavor does not belong to this product."}, 400
    if product_id is None and any(
        flavor["id"] is not None for flavor in normalized["flavors"]
    ):
        return {"error": "New products cannot use existing flavor IDs."}, 400

    for index, flavor in enumerate(normalized["flavors"]):
        uploaded_flavor = uploaded_flavor_images.get(str(index))
        if flavor["id"] is None and (
            uploaded_flavor is None or not uploaded_flavor.filename
        ):
            return {
                "error": f"Upload an image for the {flavor['name']} flavor."
            }, 400

    image_url = previous_image_url
    new_image_path = None
    new_flavor_image_paths = []
    retired_flavor_image_urls = []
    if uploaded_image is not None and uploaded_image.filename:
        image_bytes, extension, image_error = _uploaded_image_bytes(uploaded_image)
        if image_error:
            return {"error": image_error}, 400
        try:
            image_url, new_image_path = _store_product_image(image_bytes, extension)
        except OSError:
            return {"error": "The image could not be saved. Please try again."}, 500

    try:
        prepared_flavors = []
        submitted_flavor_ids = set()
        for index, flavor in enumerate(normalized["flavors"]):
            previous_flavor = existing_flavors.get(flavor["id"])
            flavor_image_url = (
                previous_flavor["image_url"] if previous_flavor else None
            )
            uploaded_flavor = uploaded_flavor_images.get(str(index))
            if uploaded_flavor is not None and uploaded_flavor.filename:
                image_bytes, extension, image_error = _uploaded_image_bytes(
                    uploaded_flavor
                )
                if image_error:
                    _remove_uploaded_image(new_image_path)
                    for image_path in new_flavor_image_paths:
                        _remove_uploaded_image(image_path)
                    return {"error": image_error}, 400
                try:
                    flavor_image_url, flavor_image_path = _store_product_image(
                        image_bytes, extension
                    )
                except OSError:
                    _remove_uploaded_image(new_image_path)
                    for image_path in new_flavor_image_paths:
                        _remove_uploaded_image(image_path)
                    return {
                        "error": "A flavor image could not be saved. Please try again."
                    }, 500
                new_flavor_image_paths.append(flavor_image_path)
                if previous_flavor:
                    retired_flavor_image_urls.append(previous_flavor["image_url"])
            elif flavor_image_url is None:
                _remove_uploaded_image(new_image_path)
                for image_path in new_flavor_image_paths:
                    _remove_uploaded_image(image_path)
                return {
                    "error": f"Upload an image for the {flavor['name']} flavor."
                }, 400
            if flavor["id"] is not None:
                submitted_flavor_ids.add(flavor["id"])
            prepared_flavors.append(
                {
                    **flavor,
                    "image_url": flavor_image_url,
                    "sort_order": index,
                }
            )

        if product_id is None:
            cursor = db.execute(
                """
                INSERT INTO products
                    (category_id, name, family_name, flavor_name, description,
                     image_url, image_position_x, image_position_y, image_zoom,
                     stock_units, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    normalized["category_id"],
                    normalized["name"],
                    normalized["family_name"],
                    normalized["flavor_name"],
                    normalized["description"],
                    image_url,
                    normalized["image_position_x"],
                    normalized["image_position_y"],
                    normalized["image_zoom"],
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
                SET category_id = ?, name = ?, family_name = ?, flavor_name = ?,
                    description = ?, image_url = ?, image_position_x = ?,
                    image_position_y = ?, image_zoom = ?,
                    stock_units = ?, is_active = ?
                WHERE id = ?
                """,
                (
                    normalized["category_id"],
                    normalized["name"],
                    normalized["family_name"],
                    normalized["flavor_name"],
                    normalized["description"],
                    image_url,
                    normalized["image_position_x"],
                    normalized["image_position_y"],
                    normalized["image_zoom"],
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

        for flavor in existing_flavors.values():
            if flavor["id"] not in submitted_flavor_ids:
                retired_flavor_image_urls.append(flavor["image_url"])
        for flavor in prepared_flavors:
            if flavor["id"] is None:
                db.execute(
                    """
                    INSERT INTO product_flavors
                        (product_id, name, image_url, stock_units, sort_order,
                         image_position_x, image_position_y, image_zoom)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        saved_product_id,
                        flavor["name"],
                        flavor["image_url"],
                        flavor["stock_units"],
                        flavor["sort_order"],
                        flavor["image_position_x"],
                        flavor["image_position_y"],
                        flavor["image_zoom"],
                    ),
                )
            else:
                db.execute(
                    """
                    UPDATE product_flavors
                    SET name = ?, image_url = ?, stock_units = ?, sort_order = ?,
                        image_position_x = ?, image_position_y = ?, image_zoom = ?
                    WHERE id = ? AND product_id = ?
                    """,
                    (
                        flavor["name"],
                        flavor["image_url"],
                        flavor["stock_units"],
                        flavor["sort_order"],
                        flavor["image_position_x"],
                        flavor["image_position_y"],
                        flavor["image_zoom"],
                        flavor["id"],
                        saved_product_id,
                    ),
                )
        removed_flavor_ids = [
            flavor_id
            for flavor_id in existing_flavors
            if flavor_id not in submitted_flavor_ids
        ]
        if removed_flavor_ids:
            placeholders = ", ".join("?" for _ in removed_flavor_ids)
            db.execute(
                f"DELETE FROM product_flavors WHERE product_id = ? AND id IN ({placeholders})",
                (saved_product_id, *removed_flavor_ids),
            )

        db.commit()
    except sqlite3.IntegrityError as exception:
        db.rollback()
        _remove_uploaded_image(new_image_path)
        for image_path in new_flavor_image_paths:
            _remove_uploaded_image(image_path)
        if "idx_product_flavors_product_name" in str(exception):
            return {"error": "Flavor names must be unique for this product."}, 409
        if "idx_products_family_flavor" in str(exception):
            return {
                "error": "That flavor name already exists in this flavor family."
            }, 409
        if "products.category_id" in str(exception) and "products.name" in str(exception):
            return {"error": "A product with that name already exists in this category."}, 409
        return {"error": "A package with that name already exists for this product."}, 409
    except Exception:
        db.rollback()
        _remove_uploaded_image(new_image_path)
        for image_path in new_flavor_image_paths:
            _remove_uploaded_image(image_path)
        raise

    if new_image_path and previous_image_url != image_url:
        _remove_saved_product_image(previous_image_url)
    for image_url_to_remove in retired_flavor_image_urls:
        _remove_saved_flavor_image_if_unused(image_url_to_remove)

    status = 201 if product_id is None else 200
    return {
        "id": saved_product_id,
        "image_url": image_url,
        "message": "Catalog item saved.",
    }, status


@bp.get("")
def list_products():
    db = get_db()
    rows = db.execute(
        """
        SELECT
            p.id AS product_id,
            p.name AS product_name,
            p.family_name,
            p.flavor_name,
            p.description,
            p.image_url,
            p.image_position_x,
            p.image_position_y,
            p.image_zoom,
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
          AND p.is_catalog_hidden = 0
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
                "family_name": row["family_name"],
                "flavor_name": row["flavor_name"],
                "description": row["description"],
                "image_url": row["image_url"],
                "image_position_x": row["image_position_x"],
                "image_position_y": row["image_position_y"],
                "image_zoom": row["image_zoom"],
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

    _attach_product_flavors(db, products)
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
            p.family_name,
            p.flavor_name,
            p.description,
            p.image_url,
            p.image_position_x,
            p.image_position_y,
            p.image_zoom,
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
        WHERE p.is_catalog_hidden = 0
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
                "family_name": row["family_name"],
                "flavor_name": row["flavor_name"],
                "description": row["description"],
                "image_url": row["image_url"],
                "image_position_x": row["image_position_x"],
                "image_position_y": row["image_position_y"],
                "image_zoom": row["image_zoom"],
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

    _attach_product_flavors(db, products)
    return {
        "categories": [dict(category) for category in categories],
        "products": list(products.values()),
    }


def _discount_tier_query():
    return """
        SELECT
            dt.id,
            dt.option_id,
            dt.min_quantity,
            dt.discount_percent,
            p.id AS product_id,
            p.name AS product_name,
            p.is_active AS product_is_active,
            o.name AS option_name,
            o.package_size,
            o.is_active AS option_is_active
        FROM discount_tiers AS dt
        JOIN product_options AS o ON o.id = dt.option_id
        JOIN products AS p ON p.id = o.product_id
        WHERE p.is_catalog_hidden = 0
    """


def _discount_tier_to_dict(row):
    return {
        "id": row["id"],
        "option_id": row["option_id"],
        "product_id": row["product_id"],
        "product_name": row["product_name"],
        "option_name": row["option_name"],
        "package_size": row["package_size"],
        "min_quantity": row["min_quantity"],
        "discount_percent": row["discount_percent"],
        "is_active": bool(row["product_is_active"] and row["option_is_active"]),
    }


def _load_discount_tier(db, tier_id):
    row = db.execute(
        _discount_tier_query() + " AND dt.id = ?",
        (tier_id,),
    ).fetchone()
    return _discount_tier_to_dict(row) if row is not None else None


@bp.get("/discount-tiers")
@admin_required
def list_discount_tiers():
    """List quantity discounts configured for visible products."""
    rows = get_db().execute(
        _discount_tier_query()
        + " ORDER BY p.name COLLATE NOCASE, o.package_size, dt.min_quantity",
    ).fetchall()
    return {"tiers": [_discount_tier_to_dict(row) for row in rows]}


@bp.post("/discount-tiers")
@admin_required
def create_discount_tier():
    """Create an admin-controlled quantity discount for one package option."""
    normalized, error = _validate_discount_tier(request.get_json(silent=True))
    if error:
        return {"error": error}, 400

    db = get_db()
    option = db.execute(
        """
        SELECT o.id
        FROM product_options AS o
        JOIN products AS p ON p.id = o.product_id
        WHERE o.id = ? AND p.is_catalog_hidden = 0
        """,
        (normalized["option_id"],),
    ).fetchone()
    if option is None:
        return {"error": "That packaging option could not be found."}, 404

    try:
        db.execute("BEGIN IMMEDIATE")
        result = db.execute(
            """
            INSERT INTO discount_tiers (option_id, min_quantity, discount_percent)
            VALUES (?, ?, ?)
            """,
            (
                normalized["option_id"],
                normalized["min_quantity"],
                normalized["discount_percent"],
            ),
        )
        db.commit()
    except sqlite3.IntegrityError as error:
        db.rollback()
        if "UNIQUE constraint failed" in str(error):
            return {
                "error": "A discount tier already uses that quantity for this option."
            }, 409
        raise

    return {"tier": _load_discount_tier(db, result.lastrowid)}, 201


@bp.put("/discount-tiers/<int:tier_id>")
@admin_required
def update_discount_tier(tier_id):
    """Update a saved discount tier as an administrator."""
    normalized, error = _validate_discount_tier(request.get_json(silent=True))
    if error:
        return {"error": error}, 400

    db = get_db()
    if db.execute(
        "SELECT 1 FROM discount_tiers WHERE id = ?", (tier_id,)
    ).fetchone() is None:
        return {"error": "That discount tier could not be found."}, 404

    option = db.execute(
        """
        SELECT 1
        FROM product_options AS o
        JOIN products AS p ON p.id = o.product_id
        WHERE o.id = ? AND p.is_catalog_hidden = 0
        """,
        (normalized["option_id"],),
    ).fetchone()
    if option is None:
        return {"error": "That packaging option could not be found."}, 404

    try:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            """
            UPDATE discount_tiers
            SET option_id = ?, min_quantity = ?, discount_percent = ?
            WHERE id = ?
            """,
            (
                normalized["option_id"],
                normalized["min_quantity"],
                normalized["discount_percent"],
                tier_id,
            ),
        )
        db.commit()
    except sqlite3.IntegrityError as error:
        db.rollback()
        if "UNIQUE constraint failed" in str(error):
            return {
                "error": "A discount tier already uses that quantity for this option."
            }, 409
        raise

    return {"tier": _load_discount_tier(db, tier_id)}


@bp.delete("/discount-tiers/<int:tier_id>")
@admin_required
def delete_discount_tier(tier_id):
    """Remove a discount tier as an administrator."""
    db = get_db()
    result = db.execute("DELETE FROM discount_tiers WHERE id = ?", (tier_id,))
    if result.rowcount != 1:
        return {"error": "That discount tier could not be found."}, 404
    db.commit()
    return {"deleted": True, "id": tier_id}


def _attach_product_flavors(db, products):
    """Attach each product's separately imaged flavor options."""
    product_ids = list(products)
    if not product_ids:
        return
    placeholders = ", ".join("?" for _ in product_ids)
    rows = db.execute(
        f"""
        SELECT id, product_id, name, image_url, stock_units, sort_order,
               image_position_x, image_position_y, image_zoom
        FROM product_flavors
        WHERE product_id IN ({placeholders})
        ORDER BY product_id, sort_order, id
        """,
        product_ids,
    ).fetchall()
    for product in products.values():
        product["flavors"] = []
    for row in rows:
        products[row["product_id"]]["flavors"].append(
            {
                "id": row["id"],
                "name": row["name"],
                "image_url": row["image_url"],
                "stock_units": row["stock_units"],
                "sort_order": row["sort_order"],
                "image_position_x": row["image_position_x"],
                "image_position_y": row["image_position_y"],
                "image_zoom": row["image_zoom"],
            }
        )


@bp.post("/categories")
@admin_required
def create_product_category():
    data = request.get_json(silent=True)
    name = data.get("name") if isinstance(data, dict) else None
    if not isinstance(name, str) or not name.strip():
        return {"error": "Enter a category name."}, 400

    normalized_name = name.strip()
    if len(normalized_name) > 80:
        return {"error": "Category names must be 80 characters or fewer."}, 400

    db = get_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        existing = db.execute(
            "SELECT id FROM categories WHERE name = ? COLLATE NOCASE",
            (normalized_name,),
        ).fetchone()
        if existing is not None:
            db.rollback()
            return {"error": "A category with that name already exists."}, 409

        cursor = db.execute(
            "INSERT INTO categories (name, is_active) VALUES (?, 1)",
            (normalized_name,),
        )
        db.commit()
    except sqlite3.IntegrityError:
        db.rollback()
        return {"error": "A category with that name already exists."}, 409

    return {
        "category": {"id": cursor.lastrowid, "name": normalized_name},
        "message": "Category created.",
    }, 201


@bp.post("")
@admin_required
def create_product():
    data, uploaded_image, uploaded_flavor_images = _read_product_request()
    return _save_product(None, data, uploaded_image, uploaded_flavor_images)


@bp.put("/<int:product_id>")
@admin_required
def update_product(product_id):
    data, uploaded_image, uploaded_flavor_images = _read_product_request()
    return _save_product(
        product_id, data, uploaded_image, uploaded_flavor_images
    )


@bp.delete("/<int:product_id>")
@admin_required
def remove_product(product_id):
    db = get_db()
    product = db.execute(
        "SELECT id FROM products WHERE id = ?", (product_id,)
    ).fetchone()
    if product is None:
        return {"error": "That product could not be found."}, 404

    db.execute("UPDATE products SET is_active = 0 WHERE id = ?", (product_id,))
    db.commit()
    return {
        "id": product_id,
        "message": "The product was removed from the shop.",
    }


@bp.post("/bulk-remove")
@admin_required
def bulk_remove_products():
    data = request.get_json(silent=True)
    product_ids = data.get("product_ids") if isinstance(data, dict) else None
    if (
        not isinstance(product_ids, list)
        or not product_ids
        or any(
            type(product_id) is not int or product_id < 1
            for product_id in product_ids
        )
    ):
        return {"error": "Choose one or more valid catalog items to remove."}, 400
    if len(product_ids) != len(set(product_ids)):
        return {"error": "Each catalog item can only be selected once."}, 400

    db = get_db()
    placeholders = ", ".join("?" for _ in product_ids)
    existing_ids = {
        row["id"]
        for row in db.execute(
            f"SELECT id FROM products WHERE id IN ({placeholders})", product_ids
        ).fetchall()
    }
    if existing_ids != set(product_ids):
        return {
            "error": "One or more catalog items could not be found. Refresh and try again."
        }, 404

    db.execute(
        f"UPDATE products SET is_active = 0 WHERE id IN ({placeholders})",
        product_ids,
    )
    db.commit()
    return {
        "product_ids": product_ids,
        "message": f"{len(product_ids)} products were removed from the shop.",
    }


def _read_product_request():
    if request.mimetype == "multipart/form-data":
        try:
            data = json.loads(request.form.get("product", ""))
        except (TypeError, ValueError):
            data = None
        uploaded_image = request.files.get("image")
        uploaded_flavor_images = {
            key.removeprefix("flavor-"): uploaded_file
            for key, uploaded_file in request.files.items()
            if key.startswith("flavor-")
        }
        return data, uploaded_image, uploaded_flavor_images

    return request.get_json(silent=True), None, {}


@bp.get("/images/<filename>")
def product_image(filename):
    if not PRODUCT_IMAGE_NAME.fullmatch(filename):
        return {"error": "Image not found."}, 404

    return send_from_directory(
        current_app.config["PRODUCT_IMAGE_UPLOAD_FOLDER"],
        filename,
        conditional=True,
        max_age=31536000,
    )
