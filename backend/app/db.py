"""SQLite connection helpers."""

import os
import sqlite3
from flask import current_app, g


def get_db():
    if "db" not in g:
        database_path = current_app.config["DATABASE"]
        os.makedirs(os.path.dirname(database_path), exist_ok=True)

        g.db = sqlite3.connect(database_path)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
        _ensure_product_image_column(g.db)
        _ensure_product_image_position_columns(g.db)
        _ensure_product_flavor_columns(g.db)
        _ensure_product_flavors_table(g.db)
        _ensure_order_cancellation_column(g.db)
        _ensure_business_applications_table(g.db)

    return g.db


def _ensure_product_image_column(connection):
    """Add product image storage to databases created before image uploads."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(products)").fetchall()
    }
    if "image_url" in columns:
        return

    connection.execute("ALTER TABLE products ADD COLUMN image_url TEXT")
    connection.commit()


def _ensure_product_image_position_columns(connection):
    """Add saved product-card image framing to older product tables."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(products)").fetchall()
    }
    new_columns = {
        "image_position_x": (
            "INTEGER NOT NULL DEFAULT 50 "
            "CHECK (image_position_x BETWEEN 0 AND 100)"
        ),
        "image_position_y": (
            "INTEGER NOT NULL DEFAULT 50 "
            "CHECK (image_position_y BETWEEN 0 AND 100)"
        ),
        "image_zoom": (
            "INTEGER NOT NULL DEFAULT 100 "
            "CHECK (image_zoom BETWEEN 100 AND 200)"
        ),
    }

    for column_name, column_definition in new_columns.items():
        if column_name not in columns:
            connection.execute(
                f"ALTER TABLE products ADD COLUMN {column_name} {column_definition}"
            )

    connection.commit()


def _ensure_product_flavor_columns(connection):
    """Add optional family and flavor labels to earlier product tables."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(products)").fetchall()
    }
    if "family_name" not in columns:
        connection.execute("ALTER TABLE products ADD COLUMN family_name TEXT")
    if "flavor_name" not in columns:
        connection.execute(
            "ALTER TABLE products ADD COLUMN flavor_name TEXT "
            "CHECK (flavor_name IS NULL OR family_name IS NOT NULL)"
        )

    connection.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_products_family_flavor
        ON products(family_name COLLATE NOCASE, flavor_name COLLATE NOCASE)
        WHERE family_name IS NOT NULL AND flavor_name IS NOT NULL
        """
    )
    connection.commit()


def _ensure_product_flavors_table(connection):
    """Create the independently imaged flavor options for a product."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'"
    ).fetchone()
    if table is None:
        return

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS product_flavors (
            id INTEGER PRIMARY KEY,
            product_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            image_url TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
            FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
        )
        """
    )
    connection.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_product_flavors_product_name
        ON product_flavors(product_id, name COLLATE NOCASE)
        """
    )
    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_product_flavors_product_order
        ON product_flavors(product_id, sort_order, id)
        """
    )
    connection.commit()


def _ensure_order_cancellation_column(connection):
    """Add the cancellation reason field to databases created by older versions."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'orders'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(orders)").fetchall()
    }
    if "cancellation_reason" in columns:
        return

    connection.execute("BEGIN IMMEDIATE")
    try:
        columns = {
            row["name"]
            for row in connection.execute("PRAGMA table_info(orders)").fetchall()
        }
        if "cancellation_reason" not in columns:
            connection.execute("ALTER TABLE orders ADD COLUMN cancellation_reason TEXT")
        connection.commit()
    except Exception:
        connection.rollback()
        raise


def _ensure_business_applications_table(connection):
    """Create business application storage for databases initialized earlier."""
    users_table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'"
    ).fetchone()
    if users_table is None:
        return

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS business_applications (
            id INTEGER PRIMARY KEY,
            customer_id INTEGER NOT NULL,
            company_name TEXT NOT NULL,
            contact_person TEXT NOT NULL,
            phone TEXT NOT NULL,
            business_address TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending'
                CHECK (status IN ('Pending', 'Approved', 'Rejected')),
            reviewed_by INTEGER,
            reviewed_at TEXT,
            review_note TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (customer_id) REFERENCES users(id)
                ON DELETE RESTRICT,
            FOREIGN KEY (reviewed_by) REFERENCES users(id)
                ON DELETE SET NULL
        )
        """
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_business_applications_customer_created "
        "ON business_applications(customer_id, created_at DESC, id DESC)"
    )
    connection.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS "
        "idx_business_applications_one_pending_per_customer "
        "ON business_applications(customer_id) WHERE status = 'Pending'"
    )
    connection.commit()


def close_db(_error=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_app(app):
    app.teardown_appcontext(close_db)
    @app.cli.command("init-db")
    def init_db_command():
        init_db()
        print("Initialized the database.")


def init_db():
    with current_app.open_resource("schema.sql") as file:
        get_db().executescript(file.read().decode("utf-8"))
