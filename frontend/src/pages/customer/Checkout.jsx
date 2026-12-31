import { useEffect, useState } from "react";
import {
  getCheckoutQuote,
  getDeliveryAreas,
  submitOrder,
} from "../../api/client.js";
import DropdownSelect from "../../components/DropdownSelect.jsx";

const PENDING_CHECKOUT_KEY = "komjaay.pending-checkout.v1";
const priceFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatPrice(price) {
  const amount = Number(price);
  return Number.isFinite(amount) ? `${priceFormatter.format(amount)} ៛` : "—";
}

function getFormSignature(form) {
  return JSON.stringify({
    fulfillmentMethod: form.fulfillmentMethod,
    deliveryAreaId:
      form.fulfillmentMethod === "delivery" ? form.deliveryAreaId : "",
    deliveryAddress:
      form.fulfillmentMethod === "delivery" ? form.deliveryAddress.trim() : "",
  });
}

function readPendingCheckout(userId) {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(PENDING_CHECKOUT_KEY));
    if (
      saved?.userId === userId &&
      typeof saved.signature === "string" &&
      typeof saved.checkoutKey === "string" &&
      saved.form &&
      saved.quote
    ) {
      return saved;
    }
  } catch {
    // A missing or unreadable browser draft should not block checkout.
  }

  return null;
}

function writePendingCheckout(pending) {
  try {
    window.sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(pending));
  } catch {
    // The in-memory key still protects retries for the current page session.
  }
}

function newCheckoutKey() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `checkout-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function Checkout({ isAuthenticated, userId }) {
  const [form, setForm] = useState({
    fulfillmentMethod: "pickup",
    deliveryAreaId: "",
    deliveryAddress: "",
  });
  const [deliveryAreas, setDeliveryAreas] = useState([]);
  const [areasError, setAreasError] = useState("");
  const [quote, setQuote] = useState(null);
  const [quoteInputSignature, setQuoteInputSignature] = useState("");
  const [quoteError, setQuoteError] = useState("");
  const [quoteChanged, setQuoteChanged] = useState(false);
  const [isLoading, setIsLoading] = useState(isAuthenticated);
  const [isQuoting, setIsQuoting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [order, setOrder] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return undefined;
    }

    let ignoreResult = false;
    setIsLoading(true);
    const pending = readPendingCheckout(userId);

    async function loadCheckout() {
      const areasRequest = getDeliveryAreas()
        .then((areas) => {
          if (ignoreResult) return;
          setDeliveryAreas(areas);
          if (!pending && areas.length > 0) {
            setForm((current) => ({
              ...current,
              deliveryAreaId: String(areas[0].id),
            }));
          }
        })
        .catch((error) => {
          if (!ignoreResult) {
            setAreasError(
              error instanceof Error
                ? error.message
                : "We could not load delivery areas.",
            );
          }
        });

      if (pending) {
        const restoredForm = {
          fulfillmentMethod: pending.form.fulfillmentMethod,
          deliveryAreaId: pending.form.deliveryAreaId ?? "",
          deliveryAddress: pending.form.deliveryAddress ?? "",
        };
        setForm(restoredForm);
        setQuote(pending.quote);
        setQuoteInputSignature(getFormSignature(restoredForm));
      } else {
        try {
          const initialQuote = await getCheckoutQuote({
            fulfillmentMethod: "pickup",
          });
          if (!ignoreResult) {
            setQuote(initialQuote);
            setQuoteInputSignature(
              getFormSignature({
                fulfillmentMethod: "pickup",
                deliveryAreaId: "",
                deliveryAddress: "",
              }),
            );
          }
        } catch (error) {
          if (!ignoreResult) {
            setQuoteError(
              error instanceof Error
                ? error.message
                : "We could not prepare your quote.",
            );
          }
        }
      }

      await areasRequest;
      if (!ignoreResult) setIsLoading(false);
    }

    loadCheckout();
    return () => {
      ignoreResult = true;
    };
  }, [isAuthenticated, userId]);

  const currentFormSignature = getFormSignature(form);
  const quoteMatchesForm = Boolean(
    quote && quoteInputSignature === currentFormSignature,
  );

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setQuote(null);
    setQuoteInputSignature("");
    setQuoteError("");
    setQuoteChanged(false);
    setSubmitError("");
  }

  async function refreshQuote(event) {
    event.preventDefault();
    setQuoteError("");
    setSubmitError("");
    setQuoteChanged(false);
    setIsQuoting(true);

    const requestedForm = {
      ...form,
      deliveryAddress: form.deliveryAddress.trim(),
    };

    try {
      const freshQuote = await getCheckoutQuote({
        fulfillmentMethod: requestedForm.fulfillmentMethod,
        deliveryAreaId:
          requestedForm.fulfillmentMethod === "delivery"
            ? Number(requestedForm.deliveryAreaId)
            : null,
        deliveryAddress:
          requestedForm.fulfillmentMethod === "delivery"
            ? requestedForm.deliveryAddress
            : null,
      });
      setForm(requestedForm);
      setQuote(freshQuote);
      setQuoteInputSignature(getFormSignature(requestedForm));
    } catch (error) {
      setQuote(null);
      setQuoteInputSignature("");
      setQuoteError(
        error instanceof Error
          ? error.message
          : "We could not refresh your quote.",
      );
    } finally {
      setIsQuoting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!quoteMatchesForm || !quote) return;

    setSubmitError("");
    setIsSubmitting(true);
    const submissionSignature = currentFormSignature;
    const savedPending = readPendingCheckout(userId);
    const checkoutKey =
      savedPending?.signature === submissionSignature
        ? savedPending.checkoutKey
        : newCheckoutKey();
    const pending = {
      userId,
      signature: submissionSignature,
      checkoutKey,
      form,
      quote,
    };
    writePendingCheckout(pending);

    try {
      const result = await submitOrder(checkoutKey, quote);
      setOrder(result.order);
      try {
        window.sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      } catch {
        // A stale local draft is harmless after the order confirmation is shown.
      }
    } catch (error) {
      if (error?.status === 409 && error?.body?.quote) {
        const updatedQuote = error.body.quote;
        setQuote(updatedQuote);
        setQuoteInputSignature(currentFormSignature);
        setQuoteChanged(true);
        writePendingCheckout({ ...pending, quote: updatedQuote });
      } else {
        setSubmitError(
          error instanceof Error
            ? error.message
            : "We could not submit your order. Please try again.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!isAuthenticated) {
    return (
      <main className="checkout-page">
        <section className="cart-access-state">
          <p className="eyebrow">Ready when you are</p>
          <h1>Sign in to checkout</h1>
          <p>Your cart and order history are saved to your Komjaay account.</p>
          <a className="hero-button" href="/signin?next=%2Fcheckout">
            Sign in <span aria-hidden="true">↗</span>
          </a>
        </section>
      </main>
    );
  }

  if (order) {
    return (
      <main className="checkout-page">
        <section className="checkout-confirmation" aria-labelledby="checkout-success-title">
          <span className="checkout-confirmation__icon" aria-hidden="true">✓</span>
          <p className="eyebrow">Order received</p>
          <h1 id="checkout-success-title">Thank you for your order.</h1>
          <p className="checkout-confirmation__copy">
            Your order is <strong>Pending</strong> while Komjaay prepares it.
            Keep this number for your records.
          </p>
          <div className="checkout-order-number">
            <span>Order number</span>
            <strong>{order.order_number}</strong>
          </div>
          <div className="checkout-confirmation__actions">
            <a className="hero-button" href="/orders">
              View My Orders <span aria-hidden="true">↗</span>
            </a>
            <a className="cart-continue-link" href="/#product-catalog">
              Continue shopping
            </a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="checkout-page">
      <header className="cart-page__heading">
        <div>
          <p className="eyebrow">One last step</p>
          <h1>Checkout</h1>
          <p>Choose how you’ll receive your order, then review the quote.</p>
        </div>
        <a className="cart-continue-link" href="/cart">
          <span aria-hidden="true">←</span> Back to cart
        </a>
      </header>

      {isLoading ? (
        <div className="cart-message" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Preparing your quote…
        </div>
      ) : quoteError && !quote ? (
        <div className="cart-message cart-message--error" role="alert">
          <p>{quoteError}</p>
          <a className="cart-retry-button" href="/cart">Return to cart</a>
        </div>
      ) : (
        <div className="checkout-layout">
          <form className="checkout-form" onSubmit={refreshQuote}>
            <section className="checkout-card" aria-labelledby="fulfillment-heading">
              <div className="checkout-card__heading">
                <span className="checkout-step">01</span>
                <div>
                  <h2 id="fulfillment-heading">How would you like your order?</h2>
                  <p>Choose pickup or delivery for this order.</p>
                </div>
              </div>

              <div className="fulfillment-options">
                <label className={`fulfillment-option${form.fulfillmentMethod === "pickup" ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="fulfillment-method"
                    value="pickup"
                    checked={form.fulfillmentMethod === "pickup"}
                    disabled={isQuoting || isSubmitting}
                    onChange={() => updateForm("fulfillmentMethod", "pickup")}
                  />
                  <span className="fulfillment-option__icon" aria-hidden="true">⌂</span>
                  <span>
                    <strong>Pickup</strong>
                    <small>Collect your order from Komjaay.</small>
                  </span>
                </label>
                <label className={`fulfillment-option${form.fulfillmentMethod === "delivery" ? " is-selected" : ""}`}>
                  <input
                    type="radio"
                    name="fulfillment-method"
                    value="delivery"
                    checked={form.fulfillmentMethod === "delivery"}
                    disabled={isQuoting || isSubmitting || deliveryAreas.length === 0}
                    onChange={() => updateForm("fulfillmentMethod", "delivery")}
                  />
                  <span className="fulfillment-option__icon" aria-hidden="true">↗</span>
                  <span>
                    <strong>Delivery</strong>
                    <small>Bring your order to a supported area.</small>
                  </span>
                </label>
              </div>

              {areasError && (
                <p className="checkout-inline-error" role="status">
                  Delivery areas are unavailable right now. Pickup is still available.
                </p>
              )}
              {!areasError && deliveryAreas.length === 0 && (
                <p className="checkout-area-note">
                  Delivery is not available yet. Choose pickup to continue.
                </p>
              )}

              {form.fulfillmentMethod === "delivery" && (
                <div className="checkout-delivery-fields">
                  <label className="checkout-field" htmlFor="delivery-area">
                    <span>Delivery area</span>
                    <DropdownSelect
                      id="delivery-area"
                      required
                      value={form.deliveryAreaId}
                      disabled={isQuoting || isSubmitting}
                      onChange={(value) => updateForm("deliveryAreaId", value)}
                      options={[
                        { value: "", label: "Choose an area", disabled: true },
                        ...deliveryAreas.map((area) => ({
                          value: String(area.id),
                          label: area.name,
                          description: `${formatPrice(area.fee)} delivery`,
                        })),
                      ]}
                    />
                  </label>
                  <label className="checkout-field" htmlFor="delivery-address">
                    <span>Delivery address</span>
                    <textarea
                      id="delivery-address"
                      name="delivery_address"
                      required
                      maxLength={500}
                      rows={3}
                      value={form.deliveryAddress}
                      disabled={isQuoting || isSubmitting}
                      onChange={(event) => updateForm("deliveryAddress", event.target.value)}
                      placeholder="Street, building, and any helpful directions"
                    />
                    <small>Include enough detail for the driver to find you.</small>
                  </label>
                </div>
              )}
            </section>

            <section className="checkout-card checkout-review-card" aria-labelledby="review-heading">
              <div className="checkout-card__heading">
                <span className="checkout-step">02</span>
                <div>
                  <h2 id="review-heading">Review your quote</h2>
                  <p>Prices and available stock are checked again when you submit.</p>
                </div>
              </div>

              {quoteMatchesForm && quote ? (
                <div className="checkout-quote">
                  <div className="checkout-quote__items">
                    {quote.items.map((item, index) => (
                      <div
                        className="checkout-quote__item"
                        key={`${item.option_id}-${item.flavor_id ?? "default"}-${index}`}
                      >
                        <div>
                          <strong>{item.product_name}</strong>
                          <span>
                            {item.flavor_name ? `${item.flavor_name} · ` : ""}
                            {item.option_name} · {item.quantity} {item.quantity === 1 ? "package" : "packages"}
                          </span>
                          {item.discount_amount > 0 && (
                            <small className="checkout-quote__discount-note">
                              Subtotal {formatPrice(item.line_subtotal)} · {item.discount_percent}% quantity discount · save {formatPrice(item.discount_amount)}
                            </small>
                          )}
                        </div>
                        <strong>{formatPrice(item.line_total ?? item.line_subtotal)}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="checkout-quote__row">
                    <span>Subtotal</span>
                    <strong>{formatPrice(quote.subtotal)}</strong>
                  </div>
                  {quote.discount_total > 0 && (
                    <div className="checkout-quote__row checkout-quote__row--discount">
                      <span>Quantity discounts</span>
                      <strong>−{formatPrice(quote.discount_total)}</strong>
                    </div>
                  )}
                  <div className="checkout-quote__row">
                    <span>Delivery</span>
                    <strong>{quote.fulfillment_method === "pickup" ? "Pickup" : formatPrice(quote.delivery_fee)}</strong>
                  </div>
                  {quote.delivery_area && (
                    <div className="checkout-quote__destination">
                      <strong>{quote.delivery_area.name}</strong>
                      <span>{quote.delivery_address}</span>
                    </div>
                  )}
                  <div className="checkout-quote__total">
                    <span>Total</span>
                    <strong>{formatPrice(quote.total)}</strong>
                  </div>
                </div>
              ) : (
                <p className="checkout-quote-placeholder">
                  Refresh the quote after choosing pickup or entering your delivery details.
                </p>
              )}

              {quoteChanged && (
                <p className="checkout-quote-changed" role="status">
                  The quote changed before submission. Review this new total, then submit again to accept it.
                </p>
              )}
              {quoteError && <p className="checkout-inline-error" role="alert">{quoteError}</p>}
              {submitError && <p className="checkout-inline-error" role="alert">{submitError}</p>}

              <div className="checkout-actions">
                <button className="checkout-refresh-button" type="submit" disabled={isQuoting || isSubmitting}>
                  {isQuoting ? "Refreshing quote…" : quoteMatchesForm ? "Refresh quote" : "Get quote"}
                </button>
                <button
                  className="hero-button checkout-submit-button"
                  type="button"
                  onClick={handleSubmit}
                  disabled={!quoteMatchesForm || isSubmitting || isQuoting}
                >
                  {isSubmitting ? "Submitting order…" : quoteChanged ? "Submit updated quote" : "Place order"}
                  {!isSubmitting && <span aria-hidden="true">↗</span>}
                </button>
              </div>
              <p className="checkout-submit-note">Your order will be saved as Pending.</p>
            </section>
          </form>

          <aside className="checkout-aside">
            <p className="cart-summary__eyebrow">Checkout help</p>
            <h2>Here’s what happens next</h2>
            <ol>
              <li>Choose pickup or enter your delivery details.</li>
              <li>Review the latest item prices and delivery fee.</li>
              <li>Place your order and find it in My Orders.</li>
            </ol>
            <a href="/orders">View your order history <span aria-hidden="true">↗</span></a>
          </aside>
        </div>
      )}
    </main>
  );
}
