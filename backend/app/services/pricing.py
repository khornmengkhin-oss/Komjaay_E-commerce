"""Checkout quote calculation using current cart, catalog, stock, and area data."""

from decimal import Decimal, ROUND_HALF_UP

from ..db import get_db

MAX_SQLITE_INTEGER = 2**63 - 1
MAX_DELIVERY_ADDRESS_LENGTH = 500


class QuoteError(ValueError):
    """A checkout quote cannot be created from the supplied choice or cart."""

    def __init__(self, message, status_code=400):
        super().__init__(message)
        self.status_code = status_code


def get_quantity_discount_percentages(user_id, option_quantities):
    """Return the highest eligible tier per option for an approved business."""
    if not option_quantities:
        return {}

    approved_application = get_db().execute(
        "SELECT 1 FROM business_applications AS application "
        "JOIN users AS customer ON customer.id = application.customer_id "
        "WHERE application.customer_id = ? AND application.status = 'Approved' "
        "AND customer.role = 'customer' AND customer.is_active = 1 LIMIT 1",
        (user_id,),
    ).fetchone()
    if approved_application is None:
        return {}

    option_ids = list(option_quantities)
    placeholders = ", ".join("?" for _ in option_ids)
    tiers = get_db().execute(
        "SELECT option_id, min_quantity, discount_percent "
        f"FROM discount_tiers WHERE option_id IN ({placeholders}) "
        "ORDER BY min_quantity DESC, id DESC",
        option_ids,
    ).fetchall()

    eligible_discounts = {}
    for tier in tiers:
        option_id = tier["option_id"]
        if (
            option_id not in eligible_discounts
            and option_quantities[option_id] >= tier["min_quantity"]
        ):
            eligible_discounts[option_id] = tier["discount_percent"]
    return eligible_discounts


def calculate_line_discount(line_subtotal, discount_percent):
    """Round a line's percentage discount half up to the currency unit."""
    return int(
        (
            Decimal(line_subtotal)
            * Decimal(str(discount_percent))
            / Decimal(100)
        ).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    )


def calculate_checkout_quote(
    user_id,
    fulfillment_method,
    delivery_area_id=None,
    delivery_address=None,
):
    """Return a current quote for a customer's saved cart.

    Stock is measured in each product's base units, so demand is summed across
    all package options for a product before checking availability. Quoting
    reads stock but does not reserve it; order creation must check stock again.
    """
    if fulfillment_method not in ("delivery", "pickup"):
        raise QuoteError("fulfillment_method must be 'delivery' or 'pickup'.")

    delivery_area = None
    normalized_address = None
    delivery_fee = 0
    if fulfillment_method == "delivery":
        if (
            type(delivery_area_id) is not int
            or not 1 <= delivery_area_id <= MAX_SQLITE_INTEGER
        ):
            raise QuoteError("Choose an active delivery_area_id.")
        if not isinstance(delivery_address, str):
            raise QuoteError("delivery_address is required for delivery.")
        normalized_address = delivery_address.strip()
        if not normalized_address:
            raise QuoteError("delivery_address is required for delivery.")
        if len(normalized_address) > MAX_DELIVERY_ADDRESS_LENGTH:
            raise QuoteError(
                f"delivery_address must be {MAX_DELIVERY_ADDRESS_LENGTH} characters or fewer."
            )

        delivery_area = get_db().execute(
            "SELECT id, name, fee FROM delivery_areas "
            "WHERE id = ? AND is_active = 1",
            (delivery_area_id,),
        ).fetchone()
        if delivery_area is None:
            raise QuoteError(
                "The selected delivery area is not active or does not exist."
            )
        delivery_fee = delivery_area["fee"]

    rows = get_db().execute(
        """
        SELECT
            ci.option_id,
            ci.quantity,
            ci.flavor_id,
            ci.flavor_name,
            ci.flavor_image_url,
            o.name AS option_name,
            o.package_size,
            o.price AS unit_price,
            o.is_active AS option_is_active,
            p.id AS product_id,
            p.name AS product_name,
            p.stock_units,
            p.is_active AS product_is_active,
            c.is_active AS category_is_active,
            f.stock_units AS flavor_stock_units,
            CASE WHEN EXISTS (
                SELECT 1 FROM product_flavors AS available_flavor
                WHERE available_flavor.product_id = p.id
            ) THEN 1 ELSE 0 END AS product_has_flavors
        FROM carts AS ca
        JOIN cart_items AS ci ON ci.cart_id = ca.id
        JOIN product_options AS o ON o.id = ci.option_id
        JOIN products AS p ON p.id = o.product_id
        JOIN categories AS c ON c.id = p.category_id
        LEFT JOIN product_flavors AS f
          ON f.id = ci.flavor_id AND f.product_id = p.id
        WHERE ca.user_id = ?
        ORDER BY p.name COLLATE NOCASE, o.package_size, o.id
        """,
        (user_id,),
    ).fetchall()

    if not rows:
        raise QuoteError("Your cart is empty.", 409)

    option_quantities = {}
    for row in rows:
        option_quantities[row["option_id"]] = (
            option_quantities.get(row["option_id"], 0) + row["quantity"]
        )

    eligible_discounts = get_quantity_discount_percentages(user_id, option_quantities)

    items = []
    product_demand = {}
    flavor_demand = {}
    subtotal = 0
    discount_total = 0
    for row in rows:
        if not (
            row["option_is_active"]
            and row["product_is_active"]
            and row["category_is_active"]
        ):
            raise QuoteError(
                f"{row['product_name']} ({row['option_name']}) is no longer available. "
                "Remove it from your cart before checkout.",
                409,
            )

        units_required = row["package_size"] * row["quantity"]
        if row["flavor_id"] is None and row["product_has_flavors"]:
            raise QuoteError(
                f"Choose a current flavor for {row['product_name']}, or remove its old cart item.",
                409,
            )
        if row["flavor_id"] is not None:
            if row["flavor_stock_units"] is None:
                raise QuoteError(
                    f"The selected flavor for {row['product_name']} is no longer available. "
                    "Remove it from your cart.",
                    409,
                )
            flavor = flavor_demand.setdefault(
                row["flavor_id"],
                {
                    "product_name": row["product_name"],
                    "flavor_name": row["flavor_name"],
                    "units_required": 0,
                    "stock_units": row["flavor_stock_units"],
                },
            )
            flavor["units_required"] += units_required

        demand = product_demand.setdefault(
            row["product_id"],
            {
                "product_name": row["product_name"],
                "units_required": 0,
                "stock_units": row["stock_units"],
            },
        )
        demand["units_required"] += units_required

        line_subtotal = row["unit_price"] * row["quantity"]
        subtotal += line_subtotal
        if line_subtotal > MAX_SQLITE_INTEGER or subtotal > MAX_SQLITE_INTEGER:
            raise QuoteError("The cart total is too large to quote.", 409)

        discount_percent = eligible_discounts.get(row["option_id"], 0)
        line_discount_amount = calculate_line_discount(
            line_subtotal, discount_percent
        )
        discount_total += line_discount_amount
        if discount_total > MAX_SQLITE_INTEGER:
            raise QuoteError("The cart discount is too large to quote.", 409)

        items.append(
            {
                "option_id": row["option_id"],
                "product_id": row["product_id"],
                "product_name": row["product_name"],
                "option_name": row["option_name"],
                "flavor_id": row["flavor_id"],
                "flavor_name": row["flavor_name"],
                "flavor_image_url": row["flavor_image_url"],
                "package_size": row["package_size"],
                "unit_price": row["unit_price"],
                "quantity": row["quantity"],
                "units_required": units_required,
                "line_subtotal": line_subtotal,
                "discount_percent": discount_percent,
                "discount_amount": line_discount_amount,
                "line_total": line_subtotal - line_discount_amount,
            }
        )

    for demand in flavor_demand.values():
        if demand["units_required"] > demand["stock_units"]:
            raise QuoteError(
                f"Not enough stock for {demand['product_name']} — {demand['flavor_name']}: "
                f"the cart needs {demand['units_required']} units, but only "
                f"{demand['stock_units']} are available.",
                409,
            )

    for demand in product_demand.values():
        if demand["units_required"] > demand["stock_units"]:
            raise QuoteError(
                f"Not enough stock for {demand['product_name']}: "
                f"the cart needs {demand['units_required']} units, "
                f"but only {demand['stock_units']} are available.",
                409,
            )

    total = subtotal - discount_total + delivery_fee
    if total > MAX_SQLITE_INTEGER:
        raise QuoteError("The cart total is too large to quote.", 409)

    return {
        "fulfillment_method": fulfillment_method,
        "items": items,
        "subtotal": subtotal,
        "discount_total": discount_total,
        "delivery_fee": delivery_fee,
        "total": total,
        "delivery_area": (
            {"id": delivery_area["id"], "name": delivery_area["name"]}
            if delivery_area is not None
            else None
        ),
        "delivery_address": normalized_address,
    }
