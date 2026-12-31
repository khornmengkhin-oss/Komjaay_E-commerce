import { useEffect, useState } from "react";
import { addCartItem, getProducts } from "../../api/client.js";
import {
  formatPrice,
  getProductImageSource,
} from "../../utils/productPresentation.js";

export default function ProductDetail({ productId }) {
  const [product, setProduct] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionMessage, setActionMessage] = useState(null);
  const [pendingOptionId, setPendingOptionId] = useState(null);
  const productPath = `/products/${productId}`;

  useEffect(() => {
    let ignoreResult = false;

    async function loadProduct() {
      setIsLoading(true);
      setLoadError("");

      try {
        const products = await getProducts();
        const selectedProduct = products.find(
          (item) => Number(item.id) === Number(productId),
        );

        if (!ignoreResult) {
          if (selectedProduct) {
            setProduct(selectedProduct);
          } else {
            setProduct(null);
            setLoadError("This drink is no longer available.");
          }
        }
      } catch (error) {
        if (!ignoreResult) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "We couldn’t load this drink. Please try again.",
          );
        }
      } finally {
        if (!ignoreResult) setIsLoading(false);
      }
    }

    loadProduct();

    return () => {
      ignoreResult = true;
    };
  }, [productId]);

  async function handleAddToCart(option) {
    setPendingOptionId(option.id);
    setActionMessage(null);

    try {
      await addCartItem(option.id);
      window.location.assign("/cart");
    } catch (error) {
      if (error?.status === 401) {
        setActionMessage({ type: "auth" });
      } else {
        setActionMessage({
          type: "error",
          text:
            error instanceof Error
              ? error.message
              : "We couldn’t add this package. Please try again.",
        });
      }
    } finally {
      setPendingOptionId(null);
    }
  }

  return (
    <main className="product-detail-page">
      <a className="product-detail-back" href="/#product-catalog">
        <span aria-hidden="true">←</span> Back to drinks
      </a>

      {isLoading ? (
        <div className="catalog-message" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Loading drink details…
        </div>
      ) : loadError ? (
        <div className="product-detail-state" role="alert">
          <h1>Drink unavailable</h1>
          <p>{loadError}</p>
          <a className="hero-button" href="/#product-catalog">
            Return to the catalog
          </a>
        </div>
      ) : product ? (
        <article className="product-detail">
          <div className="product-detail__visual">
            <img
              src={getProductImageSource(product)}
              alt={`${product.name} product image`}
              width="512"
              height="768"
            />
          </div>

          <div className="product-detail__content">
            <p className="product-detail__category">{product.category}</p>
            <h1>{product.name}</h1>
            <p className="product-detail__description">
              {product.description || "Choose a package to see its price and availability."}
            </p>

            <section
              className="product-options"
              aria-labelledby="product-options-title"
            >
              <div className="product-options__heading">
                <h2 id="product-options-title">Choose a package</h2>
                <p>Package sizes and prices are set by the shop.</p>
              </div>

              {product.options.length > 0 ? (
                <ul className="product-option-list">
                  {product.options.map((option) => (
                    <li className="product-option" key={option.id}>
                      <div className="product-option__details">
                        <h3>{option.name}</h3>
                        <p>
                          {option.package_size} unit
                          {option.package_size === 1 ? "" : "s"} per package
                        </p>
                        <p
                          className={
                            option.available
                              ? "availability availability--in-stock"
                              : "availability availability--out-of-stock"
                          }
                        >
                          {option.available
                            ? `${option.available_packages} package${option.available_packages === 1 ? "" : "s"} available`
                            : "Out of stock"}
                        </p>
                      </div>

                      <div className="product-option__purchase">
                        <strong>{formatPrice(option.price)}</strong>
                        <button
                          className="add-to-cart-button"
                          type="button"
                          onClick={() => handleAddToCart(option)}
                          disabled={!option.available || pendingOptionId !== null}
                          aria-label={`Add ${option.name} of ${product.name} to cart`}
                        >
                          {!option.available
                            ? "Unavailable"
                            : pendingOptionId === option.id
                              ? "Adding…"
                              : "Add to cart"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="product-detail__empty">
                  No package options are available right now.
                </p>
              )}

              {actionMessage?.type === "auth" ? (
                <p className="cart-feedback" role="status">
                  Sign in to add this package.{" "}
                  <a href={`/signin?next=${encodeURIComponent(productPath)}`}>
                    Sign in
                  </a>
                </p>
              ) : actionMessage ? (
                <p className="cart-feedback" role="alert">
                  {actionMessage.text}
                </p>
              ) : null}
            </section>
          </div>
        </article>
      ) : null}
    </main>
  );
}
