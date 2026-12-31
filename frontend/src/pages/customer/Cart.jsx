import { useEffect, useState } from "react";
import {
  getCart,
  removeCartItem,
  updateCartItemQuantity,
} from "../../api/client.js";
import { getProductImageSource } from "../../utils/productPresentation.js";
import { getProductImageFramingStyle } from "../../utils/productImageFraming.js";

const priceFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatPrice(price) {
  const amount = Number(price);

  if (!Number.isFinite(amount)) {
    return "Price unavailable";
  }

  return `${priceFormatter.format(amount)} ៛`;
}

export default function Cart({ isAuthenticated }) {
  const [cart, setCart] = useState(null);
  const [isLoading, setIsLoading] = useState(isAuthenticated);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingCartItemId, setPendingCartItemId] = useState(null);
  const [pendingAction, setPendingAction] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return undefined;
    }

    let ignoreResult = false;
    setIsLoading(true);
    setLoadError("");

    async function loadSavedCart() {
      try {
        const savedCart = await getCart();
        if (!ignoreResult) setCart(savedCart);
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We couldn’t load your saved cart.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadSavedCart();

    return () => {
      ignoreResult = true;
    };
  }, [isAuthenticated, loadAttempt]);

  async function runCartAction(cartItemId, action, actionType) {
    setPendingCartItemId(cartItemId);
    setPendingAction(actionType);
    setActionError("");

    try {
      const updatedCart = await action();
      setCart(updatedCart);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "We couldn’t update your cart. Please try again.",
      );
    } finally {
      setPendingCartItemId(null);
      setPendingAction("");
    }
  }

  function changeQuantity(item, quantity) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) return;

    runCartAction(
      item.cart_item_id,
      () => updateCartItemQuantity(item.cart_item_id, quantity),
      "quantity",
    );
  }

  function removeItem(item) {
    runCartAction(
      item.cart_item_id,
      () => removeCartItem(item.cart_item_id),
      "remove",
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="cart-page">
        <section className="cart-access-state">
          <p className="eyebrow">Your saved selection</p>
          <h1>Sign in to view your cart</h1>
          <p>
            Your cart is saved to your account, so sign in to see your packages
            and quantities.
          </p>
          <a className="hero-button" href="/signin">
            Sign in <span aria-hidden="true">↗</span>
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="cart-page">
      <header className="cart-page__heading">
        <div>
          <p className="eyebrow">Your saved selection</p>
          <h1>Your cart</h1>
          <p>Review your packages and adjust how many you need.</p>
        </div>
        <a className="cart-continue-link" href="/#product-catalog">
          <span aria-hidden="true">←</span> Continue shopping
        </a>
      </header>

      {isLoading && (
        <div className="cart-message" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Loading your saved cart…
        </div>
      )}

      {!isLoading && loadError && (
        <div className="cart-message cart-message--error" role="alert">
          <p>We couldn’t load your cart: {loadError}</p>
          <button
            className="cart-retry-button"
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !loadError && cart?.items?.length === 0 && (
        <section className="cart-empty-state">
          <span className="cart-empty-state__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M3 4h2l2.1 10.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L21 8H6" />
              <circle cx="10" cy="20" r="1" />
              <circle cx="18" cy="20" r="1" />
            </svg>
          </span>
          <h2>Your cart is waiting for a favorite.</h2>
          <p>Choose a bottle or carton from the catalog to get started.</p>
          <a className="hero-button" href="/#product-catalog">
            Explore the catalog <span aria-hidden="true">↗</span>
          </a>
        </section>
      )}

      {!isLoading && !loadError && cart?.items?.length > 0 && (
        <div className="cart-layout">
          <section className="cart-items" aria-label="Cart items">
            {actionError && (
              <p className="cart-action-error" role="alert">
                {actionError}
              </p>
            )}

            {cart.items.map((item) => {
              const isPending = pendingCartItemId === item.cart_item_id;
              const isUpdating = pendingCartItemId !== null;

              return (
                <article className="cart-item" key={item.cart_item_id}>
                  <div className="cart-item__product">
                    <div className="cart-item__image">
                      <img
                        src={getProductImageSource({
                          name: item.product_name,
                          image_url:
                            item.flavor_image_url || item.product_image_url,
                        })}
                        alt={
                          item.flavor_name
                            ? `${item.flavor_name} flavor of ${item.product_name}`
                            : `${item.product_name} product`
                        }
                        width="64"
                        height="96"
                        style={getProductImageFramingStyle(
                          {
                            image_url:
                              item.flavor_image_url || item.product_image_url,
                            image_position_x: item.flavor_image_position_x,
                            image_position_y: item.flavor_image_position_y,
                            image_zoom: item.flavor_image_zoom,
                          },
                          item.flavor_image_url ? "contain" : undefined,
                        )}
                      />
                    </div>
                    <div className="cart-item__details">
                      <p className="cart-item__eyebrow">{item.option_name}</p>
                      <h2>{item.product_name}</h2>
                      {item.flavor_name && (
                        <p className="cart-item__flavor">{item.flavor_name} flavor</p>
                      )}
                      <p className="cart-item__package-size">
                        {item.package_size}{" "}
                        {item.package_size === 1 ? "unit" : "units"} per package
                      </p>
                      <p className="cart-item__unit-price">
                        {formatPrice(item.unit_price)} per package
                      </p>
                    </div>
                  </div>

                  <div
                    className="cart-item__quantity"
                    role="group"
                    aria-label={`${item.product_name} ${item.option_name} quantity controls`}
                  >
                    <span className="field-label">Quantity</span>
                    <div className="quantity-stepper">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.product_name} ${item.option_name} quantity`}
                        onClick={() => changeQuantity(item, item.quantity - 1)}
                        disabled={isUpdating || item.quantity <= 1}
                      >
                        −
                      </button>
                      <output aria-live="polite">{item.quantity}</output>
                      <button
                        type="button"
                        aria-label={`Increase ${item.product_name} ${item.option_name} quantity`}
                        onClick={() => changeQuantity(item, item.quantity + 1)}
                        disabled={isUpdating}
                      >
                        +
                      </button>
                    </div>
                    <button
                      className="cart-remove-button"
                      type="button"
                      onClick={() => removeItem(item)}
                      disabled={isUpdating}
                    >
                      Remove
                    </button>
                    {isPending && (
                      <span className="cart-item__pending" role="status">
                        {pendingAction === "remove"
                          ? "Removing…"
                          : "Updating…"}
                      </span>
                    )}
                  </div>

                  <div className="cart-item__subtotal">
                    <span>{item.discount_amount > 0 ? "After discount" : "Item subtotal"}</span>
                    <strong>{formatPrice(item.line_total ?? item.line_subtotal)}</strong>
                    {item.discount_amount > 0 && (
                      <small className="cart-item__discount">
                        Subtotal {formatPrice(item.line_subtotal)} · {item.discount_percent}% discount · save {formatPrice(item.discount_amount)}
                      </small>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          <aside className="cart-summary" aria-labelledby="cart-summary-title">
            <p className="cart-summary__eyebrow">Order summary</p>
            <h2 id="cart-summary-title">Cart subtotal</h2>
            <div className="cart-summary__row">
              <span>
                {cart.item_count} {cart.item_count === 1 ? "package" : "packages"}
              </span>
              <strong>{formatPrice(cart.subtotal)}</strong>
            </div>
            {cart.discount_total > 0 && (
              <div className="cart-summary__row cart-summary__row--discount">
                <span>Business discount</span>
                <strong>−{formatPrice(cart.discount_total)}</strong>
              </div>
            )}
            <div className="cart-summary__total">
              <span>{cart.discount_total > 0 ? "After discounts" : "Subtotal"}</span>
              <strong>{formatPrice(cart.discounted_subtotal ?? cart.subtotal)}</strong>
            </div>
            <p className="cart-summary__note">
              Your cart is saved to your account. Delivery fees are shown at checkout.
            </p>
            <a className="hero-button cart-checkout-button" href="/checkout">
              Continue to checkout <span aria-hidden="true">↗</span>
            </a>
          </aside>
        </div>
      )}
    </main>
  );
}
