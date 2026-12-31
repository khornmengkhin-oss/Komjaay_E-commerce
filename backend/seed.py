"""Add repeatable local demo accounts, products, delivery areas, and pricing."""

import os

from app import create_app
from app.db import get_db
from werkzeug.security import generate_password_hash

DEMO_ADMIN_LOGIN = os.environ.get("KOMRERK_DEMO_ADMIN_LOGIN", "demo-admin")
DEMO_ADMIN_PASSWORD = os.environ.get(
    "KOMRERK_DEMO_ADMIN_PASSWORD", "LocalDemoAdmin-ChangeMe-2026"
)
DEMO_RETAIL_LOGIN = os.environ.get("KOMRERK_DEMO_RETAIL_LOGIN", "demo-retail")
DEMO_RETAIL_PASSWORD = os.environ.get(
    "KOMRERK_DEMO_RETAIL_PASSWORD", "LocalDemoRetail-ChangeMe-2026"
)
DEMO_BUSINESS_LOGIN = os.environ.get(
    "KOMRERK_DEMO_BUSINESS_LOGIN", "demo-business"
)
DEMO_BUSINESS_PASSWORD = os.environ.get(
    "KOMRERK_DEMO_BUSINESS_PASSWORD", "LocalDemoBusiness-ChangeMe-2026"
)


def _validated_login(login_name, environment_name):
    login_name = login_name.strip()
    if not 3 <= len(login_name) <= 80:
        raise ValueError(f"{environment_name} must contain 3 to 80 characters.")
    return login_name


def _validated_password(password, environment_name):
    if not 8 <= len(password) <= 1024:
        raise ValueError(f"{environment_name} must contain 8 to 1024 characters.")
    return password


def seed_categories():
    db = get_db()
    db.executemany(
        "INSERT OR IGNORE INTO categories (name) VALUES (?)",
        (("Soft drinks",), ("Water",)),
    )
    db.commit()


def _seed_account(login_name, password, role, login_variable, password_variable):
    login_name = _validated_login(login_name, login_variable)
    password = _validated_password(password, password_variable)
    db = get_db()
    user = db.execute(
        "SELECT id, role FROM users WHERE login_name = ?",
        (login_name,),
    ).fetchone()
    if user is None:
        result = db.execute(
            "INSERT INTO users (login_name, password_hash, role) VALUES (?, ?, ?)",
            (login_name, generate_password_hash(password), role),
        )
        db.commit()
        return result.lastrowid
    if user["role"] != role:
        raise RuntimeError(
            f"The demo login {login_name!r} belongs to a {user['role']} account, "
            f"not a {role} account. Choose another {login_variable}."
        )
    return user["id"]


def seed_admin():
    """Create the local demo admin once without resetting an existing password."""
    return _seed_account(
        DEMO_ADMIN_LOGIN,
        DEMO_ADMIN_PASSWORD,
        "admin",
        "KOMRERK_DEMO_ADMIN_LOGIN",
        "KOMRERK_DEMO_ADMIN_PASSWORD",
    )


def seed_customer_accounts():
    """Create retail and business demo buyers without changing saved passwords."""
    retail_id = _seed_account(
        DEMO_RETAIL_LOGIN,
        DEMO_RETAIL_PASSWORD,
        "customer",
        "KOMRERK_DEMO_RETAIL_LOGIN",
        "KOMRERK_DEMO_RETAIL_PASSWORD",
    )
    business_id = _seed_account(
        DEMO_BUSINESS_LOGIN,
        DEMO_BUSINESS_PASSWORD,
        "customer",
        "KOMRERK_DEMO_BUSINESS_LOGIN",
        "KOMRERK_DEMO_BUSINESS_PASSWORD",
    )
    return retail_id, business_id


def seed_delivery_areas():
    """Add two Phnom Penh demo areas without changing saved fee settings."""
    db = get_db()
    db.executemany(
        "INSERT OR IGNORE INTO delivery_areas (name, fee) VALUES (?, ?)",
        (("BKK 1", 5000), ("Tuol Kork", 7000)),
    )
    db.commit()


def seed_products():
    """Add demo beverages and packages, returning the carton option ID."""
    db = get_db()
    category_ids = {
        row["name"]: row["id"]
        for row in db.execute(
            "SELECT id, name FROM categories WHERE name IN ('Soft drinks', 'Water')"
        ).fetchall()
    }
    product_specs = (
        ("Soft drinks", "Mekong Cola", "Rich cola with a crisp finish.", 2400),
        ("Water", "Phnom Penh Spring Water", "Still spring water for everyday use.", 1200),
    )
    for category_name, product_name, description, stock_units in product_specs:
        db.execute(
            "INSERT OR IGNORE INTO products "
            "(category_id, name, description, stock_units) VALUES (?, ?, ?, ?)",
            (category_ids[category_name], product_name, description, stock_units),
        )

    product_ids = {
        row["name"]: row["id"]
        for row in db.execute(
            "SELECT id, name FROM products "
            "WHERE name IN ('Mekong Cola', 'Phnom Penh Spring Water')"
        ).fetchall()
    }
    option_specs = (
        ("Mekong Cola", "Carton of 24", 24, 30000),
        ("Mekong Cola", "Pack of 6", 6, 8500),
        ("Phnom Penh Spring Water", "Pack of 12", 12, 9000),
    )
    for product_name, option_name, package_size, price in option_specs:
        db.execute(
            "INSERT OR IGNORE INTO product_options "
            "(product_id, name, package_size, price) VALUES (?, ?, ?, ?)",
            (product_ids[product_name], option_name, package_size, price),
        )

    carton = db.execute(
        "SELECT id FROM product_options "
        "WHERE product_id = ? AND name = 'Carton of 24'",
        (product_ids["Mekong Cola"],),
    ).fetchone()
    db.commit()
    return carton["id"]


def seed_discount_tiers(carton_option_id):
    """Add the two demo B2B carton price breaks without replacing saved tiers."""
    db = get_db()
    db.executemany(
        "INSERT OR IGNORE INTO discount_tiers "
        "(option_id, min_quantity, discount_percent) VALUES (?, ?, ?)",
        (
            (carton_option_id, 10, 5),
            (carton_option_id, 20, 10),
        ),
    )
    db.commit()


def seed_approved_business_application(customer_id, admin_id):
    """Give the demo business buyer an approved application on a fresh database."""
    db = get_db()
    latest = db.execute(
        "SELECT id, status FROM business_applications "
        "WHERE customer_id = ? ORDER BY id DESC LIMIT 1",
        (customer_id,),
    ).fetchone()
    if latest is not None:
        return latest["status"]

    db.execute(
        """
        INSERT INTO business_applications (
            customer_id, company_name, contact_person, phone,
            business_address, status, reviewed_by, reviewed_at, review_note
        ) VALUES (?, 'Mekong Market', 'Dara Sok', '+855 12 345 678',
                  '12 Street 240, Phnom Penh', 'Approved', ?, CURRENT_TIMESTAMP, NULL)
        """,
        (customer_id, admin_id),
    )
    db.commit()
    return "Approved"


if __name__ == "__main__":
    app = create_app()
    with app.app_context():
        seed_categories()
        admin_id = seed_admin()
        seed_delivery_areas()
        retail_id, business_id = seed_customer_accounts()
        carton_option_id = seed_products()
        seed_discount_tiers(carton_option_id)
        business_status = seed_approved_business_application(business_id, admin_id)
        print(f"Demo data ready in {app.config['DATABASE']}")
        print(f"Admin: {DEMO_ADMIN_LOGIN}")
        print(f"Retail customer: {DEMO_RETAIL_LOGIN} (user {retail_id})")
        print(
            f"Business customer: {DEMO_BUSINESS_LOGIN} (user {business_id}, "
            f"application {business_status})"
        )
