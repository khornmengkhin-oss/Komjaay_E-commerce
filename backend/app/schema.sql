-- Add the application tables here as the data model is defined.
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    login_name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'customer'
        CHECK (role IN ('customer', 'admin')),
    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    family_name TEXT,
    flavor_name TEXT,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT,
    image_position_x INTEGER NOT NULL DEFAULT 50
        CHECK (image_position_x BETWEEN 0 AND 100),
    image_position_y INTEGER NOT NULL DEFAULT 50
        CHECK (image_position_y BETWEEN 0 AND 100),
    image_zoom INTEGER NOT NULL DEFAULT 100
        CHECK (image_zoom BETWEEN 100 AND 200),
    stock_units INTEGER NOT NULL DEFAULT 0
        CHECK (stock_units >= 0),
    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),
    is_catalog_hidden INTEGER NOT NULL DEFAULT 0
        CHECK (is_catalog_hidden IN (0, 1)),
    CHECK (flavor_name IS NULL OR family_name IS NOT NULL),
    FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE IF NOT EXISTS product_options (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    package_size INTEGER NOT NULL
        CHECK (package_size > 0),
    price INTEGER NOT NULL
        CHECK (price >= 0),
    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),
    UNIQUE (product_id, name),
    FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS discount_tiers (
    id INTEGER PRIMARY KEY,
    option_id INTEGER NOT NULL,
    min_quantity INTEGER NOT NULL
        CHECK (min_quantity > 0),
    discount_percent REAL NOT NULL
        CHECK (discount_percent > 0 AND discount_percent <= 100),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (option_id, min_quantity),
    FOREIGN KEY (option_id) REFERENCES product_options(id)
        ON DELETE CASCADE
);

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
    FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_flavors_product_name
ON product_flavors(product_id, name COLLATE NOCASE);

CREATE INDEX IF NOT EXISTS idx_product_flavors_product_order
ON product_flavors(product_id, sort_order, id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_category_name
ON products(category_id, name);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_family_flavor
ON products(family_name COLLATE NOCASE, flavor_name COLLATE NOCASE)
WHERE family_name IS NOT NULL AND flavor_name IS NOT NULL;

CREATE TABLE IF NOT EXISTS carts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL UNIQUE,
    FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cart_items (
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
    quantity INTEGER NOT NULL
        CHECK (quantity > 0),
    FOREIGN KEY (cart_id) REFERENCES carts(id)
        ON DELETE CASCADE,
    FOREIGN KEY (option_id) REFERENCES product_options(id)
        ON DELETE RESTRICT
);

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
);

CREATE TABLE IF NOT EXISTS delivery_areas (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    fee INTEGER NOT NULL
        CHECK (fee >= 0),
    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1))
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    checkout_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending',
    fulfillment_method TEXT NOT NULL
        CHECK (fulfillment_method IN ('delivery', 'pickup')),
    delivery_area_id INTEGER,
    delivery_area_name TEXT,
    delivery_address TEXT,
    subtotal INTEGER NOT NULL
        CHECK (subtotal >= 0),
    discount_total INTEGER NOT NULL DEFAULT 0
        CHECK (discount_total >= 0),
    delivery_fee INTEGER NOT NULL DEFAULT 0
        CHECK (delivery_fee >= 0),
    total INTEGER NOT NULL
        CHECK (total >= 0),
    cancellation_reason TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, checkout_key),
    FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE RESTRICT,
    FOREIGN KEY (delivery_area_id) REFERENCES delivery_areas(id)
        ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created
ON orders(user_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY,
    recipient_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0
        CHECK (is_read IN (0, 1)),
    read_at TEXT,
    order_id INTEGER,
    business_application_id INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        (order_id IS NOT NULL AND business_application_id IS NULL)
        OR (order_id IS NULL AND business_application_id IS NOT NULL)
    ),
    FOREIGN KEY (recipient_id) REFERENCES users(id)
        ON DELETE CASCADE,
    FOREIGN KEY (order_id) REFERENCES orders(id)
        ON DELETE CASCADE,
    FOREIGN KEY (business_application_id) REFERENCES business_applications(id)
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
ON notifications(recipient_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
ON notifications(recipient_id, is_read, created_at DESC, id DESC);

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
);

CREATE INDEX IF NOT EXISTS idx_business_applications_customer_created
ON business_applications(customer_id, created_at DESC, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_business_applications_one_pending_per_customer
ON business_applications(customer_id)
WHERE status = 'Pending';

CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    option_id INTEGER NOT NULL,
    option_name TEXT NOT NULL,
    flavor_id INTEGER,
    flavor_name TEXT,
    flavor_image_url TEXT,
    package_size INTEGER NOT NULL
        CHECK (package_size > 0),
    unit_price INTEGER NOT NULL
        CHECK (unit_price >= 0),
    quantity INTEGER NOT NULL
        CHECK (quantity > 0),
    line_subtotal INTEGER NOT NULL
        CHECK (line_subtotal >= 0),
    discount_percent REAL NOT NULL DEFAULT 0
        CHECK (discount_percent >= 0 AND discount_percent <= 100),
    discount_amount INTEGER NOT NULL DEFAULT 0
        CHECK (discount_amount >= 0),
    FOREIGN KEY (order_id) REFERENCES orders(id)
        ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE RESTRICT,
    FOREIGN KEY (option_id) REFERENCES product_options(id)
        ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_order_items_order_option_flavor
ON order_items(
    order_id,
    option_id,
    COALESCE(flavor_id, 0),
    COALESCE(flavor_name, ''),
    COALESCE(flavor_image_url, '')
);
