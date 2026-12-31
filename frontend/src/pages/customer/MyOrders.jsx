import { useEffect, useState } from "react";
import { cancelMyOrder, getMyOrders } from "../../api/client.js";

const priceFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

function formatPrice(price) {
  const amount = Number(price);
  return Number.isFinite(amount) ? `${priceFormatter.format(amount)} ៛` : "—";
}

function formatOrderDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export default function MyOrders({ isAuthenticated }) {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(isAuthenticated);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [savingOrderId, setSavingOrderId] = useState(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return undefined;
    }

    let ignoreResult = false;
    setIsLoading(true);
    setError("");

    getMyOrders()
      .then((savedOrders) => {
        if (!ignoreResult) setOrders(savedOrders);
      })
      .catch((requestError) => {
        if (!ignoreResult) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "We could not load your orders.",
          );
        }
      })
      .finally(() => {
        if (!ignoreResult) setIsLoading(false);
      });

    return () => {
      ignoreResult = true;
    };
  }, [isAuthenticated, loadAttempt]);

  useEffect(() => {
    if (isLoading || !window.location.hash) return;
    const targetId = decodeURIComponent(window.location.hash.slice(1));
    document.getElementById(targetId)?.scrollIntoView({ block: "start" });
  }, [isLoading, orders]);

  async function cancelOrder(order) {
    setSavingOrderId(order.id);
    setActionError("");
    setNotice("");
    try {
      const result = await cancelMyOrder(order.id);
      setOrders((current) =>
        current.map((savedOrder) =>
          savedOrder.id === result.order.id ? result.order : savedOrder,
        ),
      );
      setNotice(`${result.order.order_number} was cancelled and reserved stock was returned.`);
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
          ? requestError.message
          : "We could not cancel this order.",
      );
    } finally {
      setSavingOrderId(null);
    }
  }

  if (!isAuthenticated) {
    return (
      <main className="orders-page">
        <section className="cart-access-state">
          <p className="eyebrow">Your purchase history</p>
          <h1>Sign in to see your orders</h1>
          <p>Completed and pending orders are saved with your account.</p>
          <a className="hero-button" href="/signin?next=%2Forders">
            Sign in <span aria-hidden="true">↗</span>
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="orders-page">
      <header className="cart-page__heading">
        <div>
          <p className="eyebrow">Your Komjaay account</p>
          <h1>My Orders</h1>
          <p>Check the status, fulfillment choice, and saved total for each order.</p>
        </div>
        <a className="cart-continue-link" href="/#product-catalog">
          <span aria-hidden="true">←</span> Continue shopping
        </a>
      </header>

      {isLoading && (
        <div className="cart-message" role="status">
          <span className="loading-dot" aria-hidden="true" />
          Loading your orders…
        </div>
      )}

      {!isLoading && error && (
        <div className="cart-message cart-message--error" role="alert">
          <p>We couldn’t load your orders: {error}</p>
          <button
            className="cart-retry-button"
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !error && orders.length === 0 && (
        <section className="cart-empty-state">
          <span className="cart-empty-state__icon" aria-hidden="true">◎</span>
          <h2>Your first order will show up here.</h2>
          <p>Once you place an order, you can follow its status and saved total here.</p>
          <a className="hero-button" href="/#product-catalog">
            Explore the catalog <span aria-hidden="true">↗</span>
          </a>
        </section>
      )}

      {!isLoading && !error && notice && (
        <p className="cart-message order-action-notice" role="status">{notice}</p>
      )}
      {!isLoading && !error && actionError && (
        <p className="cart-message cart-message--error order-action-notice" role="alert">
          {actionError}
        </p>
      )}

      {!isLoading && !error && orders.length > 0 && (
        <section className="orders-list" aria-label="Your saved orders">
          {orders.map((order) => (
            <article className="order-card" id={`order-${order.id}`} key={order.id}>
              <header className="order-card__header">
                <div>
                  <p className="order-card__eyebrow">Placed {formatOrderDate(order.created_at)}</p>
                  <h2>{order.order_number}</h2>
                </div>
                <div className="order-card__actions">
                  <span className={`order-status${order.status === "Cancelled" ? " order-status--cancelled" : ""}`}>
                    {order.status}
                  </span>
                  {order.status === "Pending" && (
                    <button
                      className="order-cancel-button"
                      type="button"
                      onClick={() => cancelOrder(order)}
                      disabled={savingOrderId !== null}
                    >
                      {savingOrderId === order.id ? "Cancelling…" : "Cancel order"}
                    </button>
                  )}
                </div>
              </header>

              <div className="order-card__details">
                <div>
                  <span>Fulfillment</span>
                  <strong>
                    {order.fulfillment_method === "delivery"
                      ? `Delivery${order.delivery_area?.name ? ` · ${order.delivery_area.name}` : ""}`
                      : "Pickup"}
                  </strong>
                </div>
                <div>
                  <span>Saved total</span>
                  <strong>{formatPrice(order.total)}</strong>
                </div>
                {order.discount_total > 0 && (
                  <div>
                    <span>Business discount</span>
                    <strong>−{formatPrice(order.discount_total)}</strong>
                  </div>
                )}
              </div>

              {order.fulfillment_method === "delivery" && order.delivery_address && (
                <div className="order-card__address">
                  <span>Delivery address</span>
                  <p>{order.delivery_address}</p>
                </div>
              )}

              <div className="order-card__items">
                <span className="field-label">Items</span>
                <ul>
                  {order.items.map((item, index) => (
                    <li
                      key={`${order.id}-${item.option_id}-${item.flavor_id ?? "default"}-${index}`}
                    >
                      <span>
                        {item.product_name}
                        {item.flavor_name ? ` · ${item.flavor_name}` : ""}
                        {` · ${item.option_name}`}
                      </span>
                      <span>{item.quantity} × {formatPrice(item.unit_price)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
