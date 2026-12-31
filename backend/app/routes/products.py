"""Public and administrator product catalog API routes."""

import json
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


def _save_product(product_id, data, uploaded_image=None):
    normalized, error = _validate_product(data)
    if error:
        return {"error": error}, 400
    if not _category_is_active(normalized["category_id"]):
        return {"error": "Choose one of the active seeded categories."}, 400

    db = get_db()
    previous_image_url = None
    if product_id is not None:
        product = db.execute(
            "SELECT id, image_url FROM products WHERE id = ?", (product_id,)
        ).fetchone()
        if product is None:
            return {"error": "That product could not be found."}, 404
        previous_image_url = product["image_url"]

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

    image_url = previous_image_url
    new_image_path = None
    if uploaded_image is not None and uploaded_image.filename:
        image_bytes, extension, image_error = _uploaded_image_bytes(uploaded_image)
        if image_error:
            return {"error": image_error}, 400
        try:
            image_url, new_image_path = _store_product_image(image_bytes, extension)
        except OSError:
            return {"error": "The image could not be saved. Please try again."}, 500

    try:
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

        db.commit()
    except sqlite3.IntegrityError as exception:
        db.rollback()
        _remove_uploaded_image(new_image_path)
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
        raise

    if new_image_path and previous_image_url != image_url:
        _remove_saved_product_image(previous_image_url)

    status = 201 if product_id is None else 200
    return {
        "id": saved_product_id,
        "image_url": image_url,
        "message": "Catalog item saved.",
    }, status


@bp.get("")
def list_products():
    rows = get_db().execute(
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

    return {
        "categories": [dict(category) for category in categories],
        "products": list(products.values()),
    }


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
    data, uploaded_image = _read_product_request()
    return _save_product(None, data, uploaded_image)


@bp.put("/<int:product_id>")
@admin_required
def update_product(product_id):
    data, uploaded_image = _read_product_request()
    return _save_product(product_id, data, uploaded_image)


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
        return data, uploaded_image

    return request.get_json(silent=True), None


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
