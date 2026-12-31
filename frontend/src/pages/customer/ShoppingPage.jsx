import { useEffect, useMemo, useState } from "react";
import {
  addCartItem,
  getCart,
  getProducts,
  removeCartItem,
  updateCartItemQuantity,
} from "../../api/client.js";
import { formatPrice, getProductImageSource } from "../../utils/productPresentation.js";
import { getProductImageFramingStyle } from "../../utils/productImageFraming.js";
import ProductImage from "../../components/ProductImage.jsx";

export default function ShoppingPage({ isAuthenticated, productId }) {
  const [products, setProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState(
    productId ? Number(productId) : null,
  );
  const [cart, setCart] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [cartError, setCartError] = useState("");
  const [cartActionError, setCartActionError] = useState("");
  const [addActionError, setAddActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [pendingOptionId, setPendingOptionId] = useState(null);
  const [pendingCartItemId, setPendingCartItemId] = useState(null);
  const [selectedFlavorId, setSelectedFlavorId] = useState(null);
  const [pendingAction, setPendingAction] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (productId) setSelectedProductId(Number(productId));
  }, [productId]);

  useEffect(() => {
    let ignoreResult = false;
    setIsLoading(true);
    setLoadError("");
    setCartError("");

    async function loadShoppingData() {
      try {
        const loadedProducts = await getProducts();
        let loadedCart = null;

        if (isAuthenticated) {
          try {
            loadedCart = await getCart();
          } catch (error) {
            if (!ignoreResult) {
              setCartError(
                error instanceof Error
                  ? error.message
                  : "We couldn’t load your saved cart.",
              );
            }
          }
        }

        if (ignoreResult) return;
        setProducts(loadedProducts);
        setCart(loadedCart);

        if (!productId) {
          const firstCartProduct = loadedCart?.items?.[0]?.product_id;
          setSelectedProductId((currentId) =>
            currentId && loadedProducts.some((item) => Number(item.id) === currentId)
              ? currentId
              : firstCartProduct && loadedProducts.some(
                    (item) => Number(item.id) === Number(firstCartProduct),
                  )
                ? Number(firstCartProduct)
                : loadedProducts[0]?.id ?? null,
          );
        }
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We couldn’t load the shop. Please try again.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadShoppingData();
    return () => {
      ignoreResult = true;
    };
  }, [isAuthenticated, loadAttempt, productId]);

  const product = useMemo(
    () => products.find((item) => Number(item.id) === Number(selectedProductId)),
    [products, selectedProductId],
  );
  const flavors = product?.flavors ?? [];
  const selectedFlavor = flavors.find(
    (flavor) => Number(flavor.id) === Number(selectedFlavorId),
  );

  useEffect(() => {
    setSelectedFlavorId(null);
    setAddActionError("");
  }, [selectedProductId]);

  async function handleAddToCart(option) {
    if (flavors.length > 0 && selectedFlavorId === null) {
      setAddActionError("Choose a flavor before adding this package to your cart.");
      return;
    }
    const selectedFlavor = flavors.find(
      (flavor) => Number(flavor.id) === Number(selectedFlavorId),
    );
    setPendingOptionId(option.id);
    setActionMessage("");
    setAddActionError("");

    try {
      const updatedCart = await addCartItem(option.id, 1, selectedFlavorId);
      setCart(updatedCart);
      setCartError("");
      setActionMessage(
        `${selectedFlavor ? `${selectedFlavor.name} · ` : ""}${option.name} added to your cart.`,
      );
    } catch (error) {
      if (error?.status === 401) {
        setActionMessage("Sign in to add a package to your saved cart.");
      } else {
        setAddActionError(
          error instanceof Error
            ? error.message
            : "We couldn’t add this package. Please try again.",
        );
      }
    } finally {
      setPendingOptionId(null);
    }
  }

  async function runCartAction(item, action, actionType) {
    setPendingCartItemId(item.cart_item_id);
    setPendingAction(actionType);
    setCartActionError("");

    try {
      setCart(await action());
    } catch (error) {
      setCartActionError(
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
      item,
      () => updateCartItemQuantity(item.cart_item_id, quantity),
      "quantity",
    );
  }

  if (isLoading) {
    return (
      <main className="shopping-page">
        <div className="shopping-loading" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Preparing your shopping space…
        </div>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="shopping-page">
        <section className="shopping-error" role="alert">
          <p className="eyebrow">Shop unavailable</p>
          <h1>We couldn’t load the drinks.</h1>
          <p>{loadError}</p>
          <button
            className="add-to-cart-button"
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Try again
          </button>
        </section>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="shopping-page">
        <section className="shopping-error" role="alert">
          <p className="eyebrow">Drink unavailable</p>
          <h1>This drink is no longer available.</h1>
          <p>Choose another drink from the shop to keep browsing.</p>
          <a className="hero-button" href="/#product-catalog">
            Return to shop <span aria-hidden="true">↗</span>
          </a>
        </section>
      </main>
    );
  }

  const cartItems = cart?.items ?? [];
  const isCartUpdating = pendingOptionId !== null || pendingCartItemId !== null;

  return (
    <main className="shopping-page">
      <header className="shopping-heading">
        <div>
          <p className="eyebrow">Good drinks, easy choices</p>
          <h1>Shop drinks</h1>
          <p>Choose a package and keep your order close while you browse.</p>
        </div>
      </header>

      <div className="shopping-layout">
        <section className="shopping-main" aria-label={`${product.name} details`}>
          <article className="shopping-product-card">
            <div className="shopping-product-intro">
              <ProductImage
                product={product}
                className="shopping-product-image"
              />
              <div className="shopping-product-copy">
                <p className="shopping-product-category">{product.category}</p>
                <h2>{product.name}</h2>
                <p>
                  {product.description ||
                    "Choose a package to see its price and availability."}
                </p>
                <span className="shopping-product-note">
                  Shop favorites, sized for every occasion
                </span>
              </div>
            </div>

            {flavors.length > 0 && (
              <section
                className="shopping-flavors"
                aria-labelledby="shopping-flavors-title"
              >
                <div className="shopping-flavors-heading">
                  <div>
                    <p className="eyebrow">Find your favorite</p>
                    <h2 id="shopping-flavors-title">Available flavors</h2>
                  </div>
                  <span>
                    {flavors.length} flavor{flavors.length === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="shopping-flavor-list">
                  {flavors.map((flavor) => (
                    <article
                      className={
                        [
                          "shopping-flavor-card",
                          Number(selectedFlavorId) === Number(flavor.id)
                            ? "shopping-flavor-card--selected"
                            : "",
                          Number(flavor.stock_units) === 0
                            ? "shopping-flavor-card--unavailable"
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")
                      }
                      key={flavor.id}
                    >
                      <button
                        type="button"
                        className="shopping-flavor-select"
                        aria-pressed={Number(selectedFlavorId) === Number(flavor.id)}
                        disabled={Number(flavor.stock_units) === 0}
                        onClick={() => {
                          setSelectedFlavorId(flavor.id);
                          setAddActionError("");
                          setActionMessage("");
                        }}
                      >
                        <span className="shopping-flavor-image">
                          <img
                            src={
                              flavor.image_url
                                ? getProductImageSource({
                                    name: flavor.name,
                                    category: product.category,
                                    image_url: flavor.image_url,
                                    image_position_x: flavor.image_position_x,
                                    image_position_y: flavor.image_position_y,
                                    image_zoom: flavor.image_zoom,
                                  })
                                : getProductImageSource(product)
                            }
                            alt=""
                            width="120"
                            height="180"
                            loading="lazy"
                            style={getProductImageFramingStyle(
                              {
                                ...flavor,
                                image_url: flavor.image_url || product.image_url,
                              },
                              "contain",
                            )}
                          />
                        </span>
                        <span className="shopping-flavor-copy">
                          <strong>{flavor.name}</strong>
                          <small
                            className={
                              Number(flavor.stock_units) === 0
                                ? "shopping-flavor-status shopping-flavor-status--unavailable"
                                : "shopping-flavor-status"
                            }
                          >
                            {Number(flavor.stock_units) === 0 ? "Out of stock" : "In stock"}
                          </small>
                        </span>
                        {Number(selectedFlavorId) === Number(flavor.id) && (
                          <span className="shopping-flavor-selected-mark" aria-hidden="true">
                            ✓
                          </span>
                        )}
                      </button>
                    </article>
                  ))}
                </div>
                <p className="shopping-flavor-hint" aria-live="polite">
                  {selectedFlavorId === null
                    ? "Select a flavor before adding a package."
                    : `Selected: ${flavors.find((flavor) => Number(flavor.id) === Number(selectedFlavorId))?.name ?? "Flavor"}`}
                </p>
              </section>
            )}

            <section className="shopping-options" aria-labelledby="shopping-options-title">
              <div className="shopping-options-heading">
                <div>
                  <p className="eyebrow">Ready when you are</p>
                  <h2 id="shopping-options-title">Choose a package</h2>
                </div>
                <span>Prices set by the shop</span>
              </div>

              {product.options.length > 0 ? (
                <ul className="shopping-option-list">
                  {product.options.map((option) => {
                    const flavorAvailablePackages = selectedFlavor
                      ? Math.floor(
                          Number(selectedFlavor.stock_units) /
                            Number(option.package_size),
                        )
                      : option.available_packages;
                    const optionIsAvailable = flavors.length > 0
                      ? Boolean(selectedFlavor) && flavorAvailablePackages > 0
                      : option.available;

                    return (
                      <li className="shopping-option" key={option.id}>
                        <div>
                          <h3>{option.name}</h3>
                          <p>
                            {option.package_size} unit
                            {option.package_size === 1 ? "" : "s"} per package
                          </p>
                          <p
                            className={`availability ${
                              flavors.length > 0 && !selectedFlavor
                                ? ""
                                : optionIsAvailable
                                  ? "availability--in-stock"
                                  : "availability--out-of-stock"
                            }`}
                          >
                            {flavors.length > 0 && !selectedFlavor
                              ? "Select a flavor to check availability"
                              : optionIsAvailable
                                ? `${flavorAvailablePackages} package${flavorAvailablePackages === 1 ? "" : "s"} available`
                                : "Out of stock for this flavor"}
                          </p>
                        </div>
                        <div className="shopping-option-purchase">
                          <strong>{formatPrice(option.price)}</strong>
                          <button
                            className="add-to-cart-button"
                            type="button"
                            onClick={() => handleAddToCart(option)}
                            disabled={
                              !optionIsAvailable ||
                              pendingOptionId !== null ||
                              pendingCartItemId !== null
                            }
                          >
                            {flavors.length > 0 && !selectedFlavor
                              ? "Choose a flavor"
                              : !optionIsAvailable
                                ? "Unavailable"
                                : pendingOptionId === option.id
                                  ? "Adding…"
                                  : "Add to cart"}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="shopping-empty-options">
                  No package options are available right now.
                </p>
              )}
              {actionMessage && (
                <p className="shopping-feedback" role="status">
                  {actionMessage}
                  {actionMessage.startsWith("Sign in") && (
                    <a
                      href={`/signin?next=${encodeURIComponent(`/products/${product.id}`)}`}
                    >
                      {" "}Sign in
                    </a>
                  )}
                </p>
              )}
              {addActionError && (
                <p className="shopping-feedback shopping-feedback--error" role="alert">
                  {addActionError}
                </p>
              )}
            </section>
          </article>
        </section>

        <aside className="shopping-cart" aria-labelledby="shopping-cart-title">
          <div className="shopping-cart-heading">
            <div>
              <p className="eyebrow">Your order</p>
              <h2 id="shopping-cart-title">Cart</h2>
            </div>
            <span className="shopping-cart-count" aria-label={`${cart?.item_count ?? 0} packages`}>
              {cart?.item_count ?? 0}
            </span>
          </div>

          {!isAuthenticated ? (
            <div className="shopping-cart-empty">
              <p>Sign in to save your packages and keep them here when you return.</p>
              <a
                className="hero-button"
                href={`/signin?next=${encodeURIComponent(`/products/${product.id}`)}`}
              >
                Sign in <span aria-hidden="true">↗</span>
              </a>
            </div>
          ) : cartError ? (
            <div className="shopping-cart-empty" role="alert">
              <p>We couldn’t load your cart: {cartError}</p>
              <button
                className="cart-retry-button"
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                Try again
              </button>
            </div>
          ) : cartItems.length === 0 ? (
            <div className="shopping-cart-empty">
              <span aria-hidden="true">✦</span>
              <p>Your cart is ready for a favorite.</p>
              <small>Add a package to see your order here.</small>
            </div>
          ) : (
            <>
              {cartActionError && (
                <p className="cart-action-error" role="alert">
                  {cartActionError}
                </p>
              )}
              <ul className="shopping-cart-items">
                {cartItems.map((item) => {
                  const isPending = pendingCartItemId === item.cart_item_id;
                  const itemProduct = products.find(
                    (candidate) => Number(candidate.id) === Number(item.product_id),
                  );
                  return (
                    <li className="shopping-cart-item" key={item.cart_item_id}>
                      <div className="shopping-cart-item-image">
                        {item.flavor_image_url || item.product_image_url || itemProduct ? (
                          <img
                            src={getProductImageSource({
                              name: item.product_name,
                              category: itemProduct?.category,
                              image_url:
                                item.flavor_image_url ||
                                item.product_image_url ||
                                itemProduct?.image_url,
                            })}
                            alt={item.flavor_name ? `${item.flavor_name} flavor` : ""}
                            width="64"
                            height="96"
                            style={getProductImageFramingStyle(
                              {
                                image_url:
                                  item.flavor_image_url ||
                                  item.product_image_url ||
                                  itemProduct?.image_url,
                                image_position_x: item.flavor_image_position_x,
                                image_position_y: item.flavor_image_position_y,
                                image_zoom: item.flavor_image_zoom,
                              },
                              item.flavor_image_url ? "contain" : undefined,
                            )}
                          />
                        ) : (
                          <span aria-hidden="true">{item.product_name?.[0] ?? "D"}</span>
                        )}
                      </div>
                      <div className="shopping-cart-item-copy">
                        <strong>{item.product_name}</strong>
                        {item.flavor_name && <span>{item.flavor_name} flavor</span>}
                        <span>{item.option_name}</span>
                        <span>{formatPrice(item.line_subtotal)}</span>
                        <div
                          className="shopping-quantity"
                          role="group"
                          aria-label={`${item.product_name} ${item.option_name} quantity`}
                        >
                          <button
                            type="button"
                            aria-label={`Decrease ${item.product_name} quantity`}
                            disabled={isCartUpdating || item.quantity <= 1}
                            onClick={() => changeQuantity(item, item.quantity - 1)}
                          >
                            −
                          </button>
                          <output aria-live="polite">{item.quantity}</output>
                          <button
                            type="button"
                            aria-label={`Increase ${item.product_name} quantity`}
                            disabled={isCartUpdating}
                            onClick={() => changeQuantity(item, item.quantity + 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <button
                        className="shopping-remove-button"
                        type="button"
                        aria-label={`Remove ${item.product_name} ${item.option_name} from cart`}
                        disabled={isCartUpdating}
                        onClick={() =>
                          runCartAction(
                            item,
                            () => removeCartItem(item.cart_item_id),
                            "remove",
                          )
                        }
                      >
                        {isPending && pendingAction === "remove" ? "…" : "×"}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="shopping-cart-total">
                <span>Subtotal</span>
                <strong>{formatPrice(cart.subtotal)}</strong>
              </div>
              <p className="shopping-cart-note">
                Your cart is saved to your account.
              </p>
              <a className="hero-button shopping-checkout-button" href="/checkout">
                Continue to checkout <span aria-hidden="true">↗</span>
              </a>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
