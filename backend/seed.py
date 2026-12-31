"""Add local demo drinks and an administrator to the database."""

import os

from app import create_app
from app.db import get_db
from werkzeug.security import generate_password_hash

app = create_app()

DEMO_ADMIN_LOGIN = os.environ.get("KOMRERK_DEMO_ADMIN_LOGIN", "demo-admin")
DEMO_ADMIN_PASSWORD = os.environ.get(
    "KOMRERK_DEMO_ADMIN_PASSWORD", "LocalDemoAdmin-ChangeMe-2026"
)


def seed_products():
    db = get_db()

    db.execute(
        "INSERT OR IGNORE INTO categories (name) VALUES (?)",
        ("Soft drinks",),
    )
    db.execute(
        "INSERT OR IGNORE INTO categories (name) VALUES (?)",
        ("Water",),
    )

    soft_drinks_id = db.execute(
        "SELECT id FROM categories WHERE name = ?",
        ("Soft drinks",),
    ).fetchone()["id"]

    water_id = db.execute(
        "SELECT id FROM categories WHERE name = ?",
        ("Water",),
    ).fetchone()["id"]

    db.execute(
        """
        INSERT OR IGNORE INTO products
            (category_id, name, description, stock_units)
        VALUES (?, ?, ?, ?)
        """,
        (soft_drinks_id, "Cola", "Cola in a can", 36),
    )

    db.execute(
        """
        INSERT OR IGNORE INTO products
            (category_id, name, description, stock_units)
        VALUES (?, ?, ?, ?)
        """,
        (water_id, "Water", "Bottled drinking water", 20),
    )

    cola_id = db.execute(
        "SELECT id FROM products WHERE category_id = ? AND name = ?",
        (soft_drinks_id, "Cola"),
    ).fetchone()["id"]

    water_product_id = db.execute(
        "SELECT id FROM products WHERE category_id = ? AND name = ?",
        (water_id, "Water"),
    ).fetchone()["id"]

    db.execute(
        """
        INSERT OR IGNORE INTO product_options
            (product_id, name, package_size, price)
        VALUES (?, ?, ?, ?)
        """,
        (cola_id, "Single can", 1, 1500),
    )

    db.execute(
        """
        INSERT OR IGNORE INTO product_options
            (product_id, name, package_size, price)
        VALUES (?, ?, ?, ?)
        """,
        (cola_id, "Carton of 24", 24, 30000),
    )

    db.execute(
        """
        INSERT OR IGNORE INTO product_options
            (product_id, name, package_size, price)
        VALUES (?, ?, ?, ?)
        """,
        (water_product_id, "Single bottle", 1, 1000),
    )

    db.commit()


def seed_admin():
    """Create the local demo admin once, without overwriting its password."""
    if not 3 <= len(DEMO_ADMIN_LOGIN.strip()) <= 80:
        raise ValueError("KOMRERK_DEMO_ADMIN_LOGIN must contain 3 to 80 characters.")
    if not 8 <= len(DEMO_ADMIN_PASSWORD) <= 1024:
        raise ValueError(
            "KOMRERK_DEMO_ADMIN_PASSWORD must contain 8 to 1024 characters."
        )

    db = get_db()
    user = db.execute(
        "SELECT id, role FROM users WHERE login_name = ?",
        (DEMO_ADMIN_LOGIN.strip(),),
    ).fetchone()

    if user is None:
        db.execute(
            "INSERT INTO users (login_name, password_hash, role) "
            "VALUES (?, ?, 'admin')",
            (DEMO_ADMIN_LOGIN.strip(), generate_password_hash(DEMO_ADMIN_PASSWORD)),
        )
    elif user["role"] != "admin":
        raise RuntimeError(
            f"The demo admin login {DEMO_ADMIN_LOGIN!r} belongs to a non-admin. "
            "Choose another KOMRERK_DEMO_ADMIN_LOGIN."
        )

    db.commit()


def seed_delivery_areas():
    """Add a pair of Phnom Penh demo areas without changing saved settings."""
    db = get_db()
    db.executemany(
        "INSERT OR IGNORE INTO delivery_areas (name, fee) VALUES (?, ?)",
        (("BKK 1", 5000), ("Tuol Kork", 7000)),
    )
    db.commit()


if __name__ == "__main__":
    with app.app_context():
        seed_products()
        seed_admin()
        seed_delivery_areas()
        print(f"Sample drinks added. Demo admin login: {DEMO_ADMIN_LOGIN}")
