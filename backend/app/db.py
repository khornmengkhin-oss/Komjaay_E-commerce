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
        _ensure_catalog_hidden_column(g.db)
        _ensure_product_flavor_columns(g.db)
        _ensure_product_flavors_table(g.db)
        _ensure_cart_item_flavor_columns(g.db)
        _ensure_order_item_flavor_columns(g.db)
        _ensure_order_cancellation_column(g.db)
        _ensure_business_applications_table(g.db)
        _ensure_discount_tiers_table(g.db)
        _ensure_order_discount_columns(g.db)
        _ensure_notifications_table(g.db)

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


def _ensure_catalog_hidden_column(connection):
    """Hide legacy catalog entries while preserving historical order records."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(products)").fetchall()
    }
    if "is_catalog_hidden" not in columns and "is_seed_demo" in columns:
        connection.execute(
            "ALTER TABLE products RENAME COLUMN is_seed_demo TO is_catalog_hidden"
        )
        connection.commit()
    elif "is_catalog_hidden" not in columns:
        connection.execute(
            "ALTER TABLE products ADD COLUMN is_catalog_hidden INTEGER NOT NULL "
            "DEFAULT 0 CHECK (is_catalog_hidden IN (0, 1))"
        )
        connection.execute(
            """
            UPDATE products
            SET is_catalog_hidden = 1
            WHERE (name = 'Cola' AND category_id = (
                       SELECT id FROM categories WHERE name = 'Soft drinks'
                   ))
               OR (name = 'Water' AND category_id = (
                       SELECT id FROM categories WHERE name = 'Water'
                   ))
            """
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
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            image_url TEXT NOT NULL,
            stock_units INTEGER NOT NULL DEFAULT 0 CHECK (stock_units >= 0),
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
            image_position_x INTEGER NOT NULL DEFAULT 50 CHECK (image_position_x BETWEEN 0 AND 100),
            image_position_y INTEGER NOT NULL DEFAULT 50 CHECK (image_position_y BETWEEN 0 AND 100),
            image_zoom INTEGER NOT NULL DEFAULT 100 CHECK (image_zoom BETWEEN 100 AND 200),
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

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(product_flavors)").fetchall()
    }
    if "stock_units" not in columns:
        connection.execute(
            "ALTER TABLE product_flavors ADD COLUMN stock_units INTEGER NOT NULL "
            "DEFAULT 0 CHECK (stock_units >= 0)"
        )
        products = connection.execute(
            """
            SELECT p.id, p.stock_units
            FROM products AS p
            WHERE EXISTS (
                SELECT 1 FROM product_flavors AS f WHERE f.product_id = p.id
            )
            """
        ).fetchall()
        for product in products:
            flavors = connection.execute(
                "SELECT id FROM product_flavors WHERE product_id = ? "
                "ORDER BY sort_order, id",
                (product["id"],),
            ).fetchall()
            base_stock, remainder = divmod(product["stock_units"], len(flavors))
            for index, flavor in enumerate(flavors):
                connection.execute(
                    "UPDATE product_flavors SET stock_units = ? WHERE id = ?",
                    (base_stock + (index < remainder), flavor["id"]),
                )

    framing_columns = (
        ("image_position_x", "INTEGER NOT NULL DEFAULT 50 CHECK (image_position_x BETWEEN 0 AND 100)"),
        ("image_position_y", "INTEGER NOT NULL DEFAULT 50 CHECK (image_position_y BETWEEN 0 AND 100)"),
        ("image_zoom", "INTEGER NOT NULL DEFAULT 100 CHECK (image_zoom BETWEEN 100 AND 200)"),
    )
    for column_name, definition in framing_columns:
        if column_name not in columns:
            connection.execute(
                f"ALTER TABLE product_flavors ADD COLUMN {column_name} {definition}"
            )

    flavor_table = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' "
        "AND name = 'product_flavors'"
    ).fetchone()
    if flavor_table and "AUTOINCREMENT" not in flavor_table["sql"].upper():
        max_referenced_id = connection.execute(
            "SELECT COALESCE(MAX(id), 0) FROM product_flavors"
        ).fetchone()[0]
        for table_name in ("cart_items", "order_items"):
            existing_table = connection.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
                (table_name,),
            ).fetchone()
            if existing_table is None:
                continue
            table_columns = {
                row["name"]
                for row in connection.execute(
                    f"PRAGMA table_info({table_name})"
                ).fetchall()
            }
            if "flavor_id" not in table_columns:
                continue
            referenced_id = connection.execute(
                f"SELECT COALESCE(MAX(flavor_id), 0) FROM {table_name}"
            ).fetchone()[0]
            max_referenced_id = max(max_referenced_id, referenced_id)

        connection.execute(
            """
            CREATE TABLE product_flavors_with_sequence (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                image_url TEXT NOT NULL,
                stock_units INTEGER NOT NULL DEFAULT 0 CHECK (stock_units >= 0),
                sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
                image_position_x INTEGER NOT NULL DEFAULT 50 CHECK (image_position_x BETWEEN 0 AND 100),
                image_position_y INTEGER NOT NULL DEFAULT 50 CHECK (image_position_y BETWEEN 0 AND 100),
                image_zoom INTEGER NOT NULL DEFAULT 100 CHECK (image_zoom BETWEEN 100 AND 200),
                FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
            )
            """
        )
        connection.execute(
            """
            INSERT INTO product_flavors_with_sequence
                (id, product_id, name, image_url, stock_units, sort_order,
                 image_position_x, image_position_y, image_zoom)
            SELECT id, product_id, name, image_url, stock_units, sort_order,
                   image_position_x, image_position_y, image_zoom
            FROM product_flavors
            """
        )
        connection.execute("DROP TABLE product_flavors")
        connection.execute(
            "ALTER TABLE product_flavors_with_sequence RENAME TO product_flavors"
        )
        connection.execute(
            "DELETE FROM sqlite_sequence WHERE name = 'product_flavors'"
        )
        connection.execute(
            "INSERT INTO sqlite_sequence (name, seq) VALUES ('product_flavors', ?)",
            (max_referenced_id,),
        )

        connection.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_product_flavors_product_name "
            "ON product_flavors(product_id, name COLLATE NOCASE)"
        )
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_product_flavors_product_order "
            "ON product_flavors(product_id, sort_order, id)"
        )
    connection.commit()


def _ensure_cart_item_flavor_columns(connection):
    """Keep saved cart lines distinct by selected flavor and image snapshot."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'cart_items'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(cart_items)").fetchall()
    }
    required_columns = {
        "flavor_id",
        "flavor_name",
        "flavor_image_url",
        "flavor_image_position_x",
        "flavor_image_position_y",
        "flavor_image_zoom",
    }
    if not required_columns.issubset(columns):
        flavor_id = "flavor_id" if "flavor_id" in columns else "NULL"
        flavor_name = "flavor_name" if "flavor_name" in columns else "NULL"
        flavor_image_url = (
            "flavor_image_url" if "flavor_image_url" in columns else "NULL"
        )
        flavor_image_position_x = "50"
        flavor_image_position_y = "50"
        flavor_image_zoom = "100"
        if "flavor_id" in columns:
            snapshot_match = (
                "WHERE product_flavors.id = cart_items.flavor_id "
                "AND product_flavors.image_url = cart_items.flavor_image_url"
            )
            flavor_image_position_x = (
                f"COALESCE((SELECT image_position_x FROM product_flavors "
                f"{snapshot_match}), 50)"
            )
            flavor_image_position_y = (
                f"COALESCE((SELECT image_position_y FROM product_flavors "
                f"{snapshot_match}), 50)"
            )
            flavor_image_zoom = (
                f"COALESCE((SELECT image_zoom FROM product_flavors "
                f"{snapshot_match}), 100)"
            )
        if "flavor_image_position_x" in columns:
            flavor_image_position_x = "flavor_image_position_x"
        if "flavor_image_position_y" in columns:
            flavor_image_position_y = "flavor_image_position_y"
        if "flavor_image_zoom" in columns:
            flavor_image_zoom = "flavor_image_zoom"
        connection.execute("BEGIN IMMEDIATE")
        try:
            connection.execute(
                """
                CREATE TABLE cart_items_with_flavors (
                    id INTEGER PRIMARY KEY,
                    cart_id INTEGER NOT NULL,
                    option_id INTEGER NOT NULL,
                    flavor_id INTEGER,
                    flavor_name TEXT,
                    flavor_image_url TEXT,
                    flavor_image_position_x INTEGER NOT NULL DEFAULT 50
                        CHECK (flavor_image_position_x BETWEEN 0 AND 100),
                    flavor_image_position_y INTEGER NOT NULL DEFAULT 50
                        CHECK (flavor_image_position_y BETWEEN 0 AND 100),
                    flavor_image_zoom INTEGER NOT NULL DEFAULT 100
                        CHECK (flavor_image_zoom BETWEEN 100 AND 200),
                    quantity INTEGER NOT NULL CHECK (quantity > 0),
                    FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
                    FOREIGN KEY (option_id) REFERENCES product_options(id) ON DELETE RESTRICT
                )
                """
            )
            connection.execute(
                f"""
                INSERT INTO cart_items_with_flavors
                    (id, cart_id, option_id, flavor_id, flavor_name,
                     flavor_image_url, flavor_image_position_x,
                     flavor_image_position_y, flavor_image_zoom, quantity)
                SELECT id, cart_id, option_id, {flavor_id}, {flavor_name},
                       {flavor_image_url}, {flavor_image_position_x},
                       {flavor_image_position_y}, {flavor_image_zoom}, quantity
                FROM cart_items
                """
            )
            connection.execute("DROP TABLE cart_items")
            connection.execute(
                "ALTER TABLE cart_items_with_flavors RENAME TO cart_items"
            )
            connection.commit()
        except Exception:
            connection.rollback()
            raise

    existing_index = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'index' "
        "AND name = 'idx_cart_items_cart_option_flavor'"
    ).fetchone()
    if existing_index and not all(
        column in existing_index["sql"]
        for column in (
            "flavor_name",
            "flavor_image_position_x",
            "flavor_image_position_y",
            "flavor_image_zoom",
        )
    ):
        connection.execute("DROP INDEX idx_cart_items_cart_option_flavor")

    connection.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_cart_items_cart_option_flavor
        ON cart_items(
            cart_id,
            option_id,
            COALESCE(flavor_id, 0),
            COALESCE(flavor_name, ''),
            COALESCE(flavor_image_url, ''),
            flavor_image_position_x,
            flavor_image_position_y,
            flavor_image_zoom
        )
        """
    )
    connection.commit()


def _ensure_order_item_flavor_columns(connection):
    """Add durable flavor labels and image snapshots to placed orders."""
    table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'order_items'"
    ).fetchone()
    if table is None:
        return

    columns = {
        row["name"]
        for row in connection.execute("PRAGMA table_info(order_items)").fetchall()
    }
    required_columns = {"flavor_id", "flavor_name", "flavor_image_url"}
    if not required_columns.issubset(columns):
        flavor_id = "flavor_id" if "flavor_id" in columns else "NULL"
        flavor_name = "flavor_name" if "flavor_name" in columns else "NULL"
        flavor_image_url = (
            "flavor_image_url" if "flavor_image_url" in columns else "NULL"
        )
        connection.execute("BEGIN IMMEDIATE")
        try:
            connection.execute(
                """
                CREATE TABLE order_items_with_flavors (
                    id INTEGER PRIMARY KEY,
                    order_id INTEGER NOT NULL,
                    product_id INTEGER NOT NULL,
                    product_name TEXT NOT NULL,
                    option_id INTEGER NOT NULL,
                    option_name TEXT NOT NULL,
                    flavor_id INTEGER,
                    flavor_name TEXT,
                    flavor_image_url TEXT,
                    package_size INTEGER NOT NULL CHECK (package_size > 0),
                    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
                    quantity INTEGER NOT NULL CHECK (quantity > 0),
                    line_subtotal INTEGER NOT NULL CHECK (line_subtotal >= 0),
                    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
                    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
                    FOREIGN KEY (option_id) REFERENCES product_options(id) ON DELETE RESTRICT
                )
                """
            )
            connection.execute(
                f"""
                INSERT INTO order_items_with_flavors
                    (id, order_id, product_id, product_name, option_id, option_name,
                     flavor_id, flavor_name, flavor_image_url, package_size,
                     unit_price, quantity, line_subtotal)
                SELECT id, order_id, product_id, product_name, option_id, option_name,
                       {flavor_id}, {flavor_name}, {flavor_image_url}, package_size,
                       unit_price, quantity, line_subtotal
                FROM order_items
                """
            )
            connection.execute("DROP TABLE order_items")
            connection.execute(
                "ALTER TABLE order_items_with_flavors RENAME TO order_items"
            )
            connection.commit()
        except Exception:
            connection.rollback()
            raise

    existing_index = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'index' "
        "AND name = 'idx_order_items_order_option_flavor'"
    ).fetchone()
    if existing_index and "flavor_name" not in existing_index["sql"]:
        connection.execute("DROP INDEX idx_order_items_order_option_flavor")

    connection.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_order_items_order_option_flavor
        ON order_items(
            order_id,
            option_id,
            COALESCE(flavor_id, 0),
            COALESCE(flavor_name, ''),
            COALESCE(flavor_image_url, '')
        )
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


def _ensure_discount_tiers_table(connection):
    """Create package-specific quantity discounts for existing databases."""
    options_table = connection.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' "
        "AND name = 'product_options'"
    ).fetchone()
    if options_table is None:
        return

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS discount_tiers (
            id INTEGER PRIMARY KEY,
            option_id INTEGER NOT NULL,
            min_quantity INTEGER NOT NULL CHECK (min_quantity > 0),
            discount_percent REAL NOT NULL
                CHECK (discount_percent > 0 AND discount_percent <= 100),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (option_id, min_quantity),
            FOREIGN KEY (option_id) REFERENCES product_options(id)
                ON DELETE CASCADE
        )
        """
    )
    connection.commit()


def _ensure_order_discount_columns(connection):
    """Add saved discount amounts to orders created before quantity pricing."""
    additions = {
        "orders": {
            "discount_total": (
                "INTEGER NOT NULL DEFAULT 0 CHECK (discount_total >= 0)"
            ),
        },
        "order_items": {
            "discount_percent": (
                "REAL NOT NULL DEFAULT 0 "
                "CHECK (discount_percent >= 0 AND discount_percent <= 100)"
            ),
            "discount_amount": (
                "INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0)"
            ),
        },
    }

    for table_name, table_additions in additions.items():
        table = connection.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
            (table_name,),
        ).fetchone()
        if table is None:
            continue

        columns = {
            row["name"]
            for row in connection.execute(f"PRAGMA table_info({table_name})").fetchall()
        }
        for column_name, column_definition in table_additions.items():
            if column_name not in columns:
                connection.execute(
                    f"ALTER TABLE {table_name} ADD COLUMN "
                    f"{column_name} {column_definition}"
                )

    connection.commit()


def _ensure_notifications_table(connection):
    """Create account notifications for databases initialized before notices."""
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY,
            recipient_id INTEGER NOT NULL,
            message TEXT NOT NULL,
            is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
            read_at TEXT,
            order_id INTEGER,
            business_application_id INTEGER,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CHECK (
                (order_id IS NOT NULL AND business_application_id IS NULL)
                OR (order_id IS NULL AND business_application_id IS NOT NULL)
            ),
            FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
            FOREIGN KEY (business_application_id)
                REFERENCES business_applications(id) ON DELETE CASCADE
        )
        """
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created "
        "ON notifications(recipient_id, created_at DESC, id DESC)"
    )
    connection.execute(
        "CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread "
        "ON notifications(recipient_id, is_read, created_at DESC, id DESC)"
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
